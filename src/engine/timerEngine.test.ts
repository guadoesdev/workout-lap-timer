import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  endSession,
  extendRest,
  getPhaseElapsedMs,
  getPhaseRemainingMs,
  getTotalElapsedMs,
  includeUnloggedFinalSet,
  isInExtendWindow,
  lapSet,
  pauseSession,
  resumeSession,
  skipRest,
  skipWarmup,
  startSession,
  syncTick,
} from './timerEngine';

describe('timerEngine', () => {
  it('starts directly in WORKING when warmup is disabled', () => {
    const t0 = 1_000_000;
    const state = startSession({ ...DEFAULT_CONFIG, warmupDurationSec: 0 }, t0);

    expect(state.status).toBe('WORKING');
    expect(getTotalElapsedMs(state, t0 + 12_500)).toBe(12_500);
    expect(getPhaseElapsedMs(state, t0 + 12_500)).toBe(12_500);
    expect(isInExtendWindow(state, t0 + 12_500)).toBe(false);
  });

  it('runs optional WARMUP without Extend window and auto-transitions to WORKING at zero', () => {
    const t0 = 1_000_000;
    const state = startSession({ ...DEFAULT_CONFIG, warmupDurationSec: 300 }, t0);

    expect(state.status).toBe('WARMUP');
    expect(getPhaseRemainingMs(state, t0 + 100_000)).toBe(200_000);
    expect(isInExtendWindow(state, t0 + 290_000)).toBe(false);

    const { state: next, events } = syncTick(state, t0 + 302_000);
    expect(next.status).toBe('WORKING');
    expect(events).toEqual([{ type: 'WARMUP_COMPLETE' }]);
    expect(next.entries).toHaveLength(1);
    expect(next.entries[0].kind).toBe('warmup');
    expect(next.entries[0].durationMs).toBe(300_000);
    expect(getPhaseElapsedMs(next, t0 + 302_000)).toBe(2_000);
  });

  it('allows skipping warmup immediately into WORKING', () => {
    const t0 = 1_000_000;
    const s1 = startSession({ ...DEFAULT_CONFIG, warmupDurationSec: 300 }, t0);
    const s2 = skipWarmup(s1, t0 + 45_000);

    expect(s2.status).toBe('WORKING');
    expect(s2.entries[0]).toMatchObject({
      kind: 'warmup',
      durationMs: 45_000,
      skipped: true,
    });
  });

  it('activates the 5% Extend window only in REST and proceeds to WORKING if not extended', () => {
    const t0 = 2_000_000;
    const s1 = startSession({ ...DEFAULT_CONFIG, restDurationSec: 100 }, t0);
    const { state: s2, events: lapEvents } = lapSet(s1, t0 + 62_000);

    expect(s2.status).toBe('REST');
    expect(s2.completedSets).toBe(1);
    expect(lapEvents).toEqual([
      { type: 'LAP_RECORDED', setNumber: 1, durationMs: 62_000 },
    ]);

    const restStart = t0 + 62_000;
    expect(isInExtendWindow(s2, restStart + 94_000)).toBe(false);
    expect(isInExtendWindow(s2, restStart + 95_000)).toBe(true);

    const { state: s3, events: restEvents } = syncTick(s2, restStart + 100_000);
    expect(s3.status).toBe('WORKING');
    expect(restEvents).toEqual([{ type: 'REST_COMPLETE' }]);
    expect(s3.entries[1]).toMatchObject({
      kind: 'rest',
      setNumber: 1,
      durationMs: 100_000,
      skipped: false,
    });
  });

  it('allows Extend during REST and ignores Extend outside REST', () => {
    const t0 = 2_500_000;
    const s1 = startSession(
      { ...DEFAULT_CONFIG, restDurationSec: 100, extendDurationSec: 30 },
      t0
    );

    // Extend is disabled during WORKING
    const noOpWorking = extendRest(s1, t0 + 10_000);
    expect(noOpWorking.state).toBe(s1);
    expect(noOpWorking.events).toEqual([]);

    const s2 = lapSet(s1, t0 + 20_000).state;
    const restStart = t0 + 20_000;
    const clickAt = restStart + 97_000;
    expect(isInExtendWindow(s2, clickAt)).toBe(true);

    const { state: extended, events } = extendRest(s2, clickAt);
    expect(events).toEqual([{ type: 'EXTENDED', addedSec: 30 }]);
    expect(extended.status).toBe('REST');
    expect(extended.phaseTargetMs).toBe(130_000);
    expect(getPhaseRemainingMs(extended, clickAt)).toBe(33_000);
    expect(isInExtendWindow(extended, clickAt)).toBe(false);

    const { state: nextWork } = syncTick(extended, restStart + 130_000);
    expect(nextWork.status).toBe('WORKING');
    expect(nextWork.entries[1].durationMs).toBe(130_000);
  });

  it('pauses and resumes cleanly across phases without losing elapsed time', () => {
    const t0 = 4_000_000;
    const s1 = startSession({ ...DEFAULT_CONFIG, restDurationSec: 90 }, t0);
    const s2 = pauseSession(s1, t0 + 30_000);

    expect(s2.status).toBe('PAUSED');
    expect(s2.pausedFrom).toBe('WORKING');
    expect(getTotalElapsedMs(s2, t0 + 120_000)).toBe(30_000);
    expect(getPhaseElapsedMs(s2, t0 + 120_000)).toBe(30_000);

    const s3 = resumeSession(s2, t0 + 120_000);
    expect(s3.status).toBe('WORKING');
    expect(getTotalElapsedMs(s3, t0 + 135_000)).toBe(45_000);
    expect(getPhaseElapsedMs(s3, t0 + 135_000)).toBe(45_000);

    // Pause during REST preserves remaining countdown
    const s4 = lapSet(s3, t0 + 135_000).state;
    const s5 = pauseSession(s4, t0 + 155_000);
    expect(s5.status).toBe('PAUSED');
    expect(s5.pausedFrom).toBe('REST');
    expect(getPhaseRemainingMs(s5, t0 + 300_000)).toBe(70_000);
    expect(isInExtendWindow(s5, t0 + 300_000)).toBe(false);

    const s6 = resumeSession(s5, t0 + 300_000);
    expect(s6.status).toBe('REST');
    expect(getPhaseRemainingMs(s6, t0 + 310_000)).toBe(60_000);
  });

  it('supports SKIP REST and records actual elapsed rest', () => {
    const t0 = 3_500_000;
    const s1 = startSession({ ...DEFAULT_CONFIG, restDurationSec: 90 }, t0);
    const s2 = lapSet(s1, t0 + 40_000).state;
    const s3 = skipRest(s2, t0 + 40_000 + 25_000);

    expect(s3.status).toBe('WORKING');
    expect(s3.entries[1]).toMatchObject({
      kind: 'rest',
      durationMs: 25_000,
      skipped: true,
    });
  });

  it('computes accurate summary metrics and optional unlogged final set', () => {
    const t0 = 5_000_000;
    let s = startSession({ ...DEFAULT_CONFIG, restDurationSec: 60 }, t0);
    s = lapSet(s, t0 + 40_000).state;
    s = syncTick(s, t0 + 100_000).state;
    s = lapSet(s, t0 + 180_000).state;
    s = skipRest(s, t0 + 210_000);
    const ended = endSession(s, t0 + 260_000);

    expect(ended.status).toBe('SUMMARY');
    expect(ended.summary).not.toBeNull();
    expect(ended.summary?.totalDurationMs).toBe(260_000);
    expect(ended.summary?.completedSets).toBe(2);
    expect(ended.summary?.averageSetMs).toBe(60_000);
    expect(ended.summary?.longestSetMs).toBe(80_000);
    expect(ended.summary?.shortestSetMs).toBe(40_000);
    expect(ended.summary?.totalRestMs).toBe(90_000);
    expect(ended.summary?.unloggedFinalSetMs).toBe(50_000);

    const withFinal = includeUnloggedFinalSet(ended);
    expect(withFinal.summary?.completedSets).toBe(3);
    expect(withFinal.summary?.unloggedFinalSetMs).toBeNull();
    expect(withFinal.summary?.averageSetMs).toBe(Math.round((40_000 + 80_000 + 50_000) / 3));
  });

  it('runs optional COOLDOWN on END and auto-completes into SUMMARY', () => {
    const t0 = 6_000_000;
    let s = startSession(
      { ...DEFAULT_CONFIG, restDurationSec: 60, cooldownDurationSec: 180 },
      t0
    );
    s = lapSet(s, t0 + 50_000).state;
    s = skipRest(s, t0 + 70_000);
    const inCooldown = endSession(s, t0 + 100_000);

    expect(inCooldown.status).toBe('COOLDOWN');
    expect(getPhaseRemainingMs(inCooldown, t0 + 160_000)).toBe(120_000);
    expect(isInExtendWindow(inCooldown, t0 + 275_000)).toBe(false);

    const { state: done, events } = syncTick(inCooldown, t0 + 280_000);
    expect(done.status).toBe('SUMMARY');
    expect(events).toEqual([{ type: 'COOLDOWN_COMPLETE' }]);
    expect(done.summary?.cooldownDurationMs).toBe(180_000);
    expect(done.summary?.unloggedFinalSetMs).toBe(30_000);

    const withFinal = includeUnloggedFinalSet(done);
    expect(withFinal.summary?.completedSets).toBe(2);
    expect(withFinal.entries[withFinal.entries.length - 1].kind).toBe('cooldown');
  });
});
