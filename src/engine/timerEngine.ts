import type {
  SessionEntry,
  TimerEvent,
  TimerState,
  WorkoutConfig,
  WorkoutSummaryData,
} from '../types/workout';

export const REST_PRESETS_SEC = [30, 45, 60, 90, 120, 180] as const;
export const WARMUP_PRESETS_SEC = [0, 300, 600, 900] as const;
export const COOLDOWN_PRESETS_SEC = [0, 180, 300, 600] as const;
export const EXTEND_PRESETS_SEC = [15, 30, 45, 60] as const;
export const EXTEND_WINDOW_RATIO = 0.05;

export const DEFAULT_CONFIG: WorkoutConfig = {
  restDurationSec: 90,
  warmupDurationSec: 0,
  cooldownDurationSec: 0,
  extendDurationSec: 30,
  customDurations: [],
  notifications: {
    sound: true,
    vibration: true,
    screenFlash: true,
  },
  theme: 'system',
};

let entryCounter = 0;
function nextEntryId(kind: SessionEntry['kind']): string {
  entryCounter += 1;
  return `${kind}-${entryCounter}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createIdleState(config: WorkoutConfig): TimerState {
  return {
    status: 'IDLE',
    pausedFrom: null,
    config,
    totalStartedAt: null,
    totalAccumulatedMs: 0,
    phaseStartedAt: null,
    phaseAccumulatedMs: 0,
    phaseTargetMs: 0,
    completedSets: 0,
    entries: [],
    pendingUnloggedSetMs: null,
    summary: null,
  };
}

export function getTotalElapsedMs(state: TimerState, now: number): number {
  if (state.status === 'IDLE') return 0;
  if (state.status === 'SUMMARY') return state.summary?.totalDurationMs ?? state.totalAccumulatedMs;
  if (state.totalStartedAt === null) return state.totalAccumulatedMs;
  return state.totalAccumulatedMs + Math.max(0, now - state.totalStartedAt);
}

export function getPhaseElapsedMs(state: TimerState, now: number): number {
  if (state.status === 'IDLE' || state.status === 'SUMMARY') return 0;
  if (state.phaseStartedAt === null) return state.phaseAccumulatedMs;
  return state.phaseAccumulatedMs + Math.max(0, now - state.phaseStartedAt);
}

export function getPhaseRemainingMs(state: TimerState, now: number): number {
  const effectivePhase = state.status === 'PAUSED' ? state.pausedFrom : state.status;
  if (
    effectivePhase !== 'WARMUP' &&
    effectivePhase !== 'REST' &&
    effectivePhase !== 'COOLDOWN'
  ) {
    return 0;
  }
  return Math.max(0, state.phaseTargetMs - getPhaseElapsedMs(state, now));
}

/**
 * Returns true only during a REST lap when remaining time is within the final 5%
 * of the rest duration, waiting to see if the user taps Extend.
 */
export function isInExtendWindow(state: TimerState, now: number): boolean {
  if (state.status !== 'REST' || state.phaseTargetMs <= 0) {
    return false;
  }
  const remainingMs = getPhaseRemainingMs(state, now);
  return remainingMs > 0 && remainingMs <= state.phaseTargetMs * EXTEND_WINDOW_RATIO;
}

export function startSession(config: WorkoutConfig, now: number): TimerState {
  const hasWarmup = config.warmupDurationSec > 0;
  return {
    status: hasWarmup ? 'WARMUP' : 'WORKING',
    pausedFrom: null,
    config,
    totalStartedAt: now,
    totalAccumulatedMs: 0,
    phaseStartedAt: now,
    phaseAccumulatedMs: 0,
    phaseTargetMs: hasWarmup ? config.warmupDurationSec * 1000 : 0,
    completedSets: 0,
    entries: [],
    pendingUnloggedSetMs: null,
    summary: null,
  };
}

/**
 * Advance wall-clock-anchored timers and auto-transition countdown phases
 * (WARMUP / REST / COOLDOWN) when their target duration elapses.
 */
export function syncTick(
  state: TimerState,
  now: number
): { state: TimerState; events: TimerEvent[] } {
  if (state.status !== 'WARMUP' && state.status !== 'REST' && state.status !== 'COOLDOWN') {
    return { state, events: [] };
  }

  let current = state;
  const events: TimerEvent[] = [];

  while (
    current.status === 'WARMUP' ||
    current.status === 'REST' ||
    current.status === 'COOLDOWN'
  ) {
    const elapsed = getPhaseElapsedMs(current, now);
    if (elapsed < current.phaseTargetMs) {
      break;
    }

    const overflowMs = elapsed - current.phaseTargetMs;
    const completedAt = now - overflowMs;

    if (current.status === 'WARMUP') {
      const warmupEntry: SessionEntry = {
        id: nextEntryId('warmup'),
        kind: 'warmup',
        durationMs: current.phaseTargetMs,
        plannedDurationMs: current.phaseTargetMs,
        skipped: false,
        completedAt,
      };
      events.push({ type: 'WARMUP_COMPLETE' });
      current = {
        ...current,
        status: 'WORKING',
        phaseStartedAt: completedAt,
        phaseAccumulatedMs: 0,
        phaseTargetMs: 0,
        entries: [...current.entries, warmupEntry],
      };
      break;
    }

    if (current.status === 'REST') {
      const restEntry: SessionEntry = {
        id: nextEntryId('rest'),
        kind: 'rest',
        setNumber: current.completedSets,
        durationMs: current.phaseTargetMs,
        plannedDurationMs: current.phaseTargetMs,
        skipped: false,
        completedAt,
      };
      events.push({ type: 'REST_COMPLETE' });
      current = {
        ...current,
        status: 'WORKING',
        phaseStartedAt: completedAt,
        phaseAccumulatedMs: 0,
        phaseTargetMs: 0,
        entries: [...current.entries, restEntry],
      };
      break;
    }

    // status === 'COOLDOWN'
    const cooldownEntry: SessionEntry = {
      id: nextEntryId('cooldown'),
      kind: 'cooldown',
      durationMs: current.phaseTargetMs,
      plannedDurationMs: current.phaseTargetMs,
      skipped: false,
      completedAt,
    };
    const finalEntries = [...current.entries, cooldownEntry];
    const totalDurationMs =
      current.totalAccumulatedMs +
      Math.max(0, completedAt - (current.totalStartedAt ?? completedAt));

    events.push({ type: 'COOLDOWN_COMPLETE' });
    current = {
      ...current,
      status: 'SUMMARY',
      pausedFrom: null,
      totalStartedAt: null,
      totalAccumulatedMs: totalDurationMs,
      phaseStartedAt: null,
      phaseAccumulatedMs: 0,
      phaseTargetMs: 0,
      entries: finalEntries,
      summary: computeSummary(
        finalEntries,
        totalDurationMs,
        current.config.restDurationSec,
        current.pendingUnloggedSetMs
      ),
      pendingUnloggedSetMs: null,
    };
    break;
  }

  return { state: current, events };
}

/**
 * Extend the active REST lap by the configured extend increment.
 * Only enabled during REST.
 */
export function extendRest(
  state: TimerState,
  now: number
): { state: TimerState; events: TimerEvent[] } {
  if (state.status !== 'REST') {
    return { state, events: [] };
  }

  const { state: synced, events: syncEvents } = syncTick(state, now);
  if (synced.status !== 'REST') {
    return { state: synced, events: syncEvents };
  }

  const addedSec = Math.max(5, synced.config.extendDurationSec);
  return {
    state: {
      ...synced,
      phaseTargetMs: synced.phaseTargetMs + addedSec * 1000,
    },
    events: [{ type: 'EXTENDED', addedSec }],
  };
}

export function lapSet(
  state: TimerState,
  now: number
): { state: TimerState; events: TimerEvent[] } {
  if (state.status !== 'WORKING') {
    return { state, events: [] };
  }

  const workDurationMs = getPhaseElapsedMs(state, now);
  const nextSetNumber = state.completedSets + 1;
  const setEntry: SessionEntry = {
    id: nextEntryId('set'),
    kind: 'set',
    setNumber: nextSetNumber,
    durationMs: workDurationMs,
    completedAt: now,
  };

  const restTargetMs = Math.max(1000, state.config.restDurationSec * 1000);
  const events: TimerEvent[] = [
    { type: 'LAP_RECORDED', setNumber: nextSetNumber, durationMs: workDurationMs },
  ];

  return {
    state: {
      ...state,
      status: 'REST',
      phaseStartedAt: now,
      phaseAccumulatedMs: 0,
      phaseTargetMs: restTargetMs,
      completedSets: nextSetNumber,
      entries: [...state.entries, setEntry],
    },
    events,
  };
}

export function skipRest(state: TimerState, now: number): TimerState {
  if (state.status !== 'REST') return state;

  const elapsedMs = Math.min(state.phaseTargetMs, getPhaseElapsedMs(state, now));
  const restEntry: SessionEntry = {
    id: nextEntryId('rest'),
    kind: 'rest',
    setNumber: state.completedSets,
    durationMs: elapsedMs,
    plannedDurationMs: state.phaseTargetMs,
    skipped: true,
    completedAt: now,
  };

  return {
    ...state,
    status: 'WORKING',
    phaseStartedAt: now,
    phaseAccumulatedMs: 0,
    phaseTargetMs: 0,
    entries: [...state.entries, restEntry],
  };
}

export function skipWarmup(state: TimerState, now: number): TimerState {
  if (state.status !== 'WARMUP') return state;

  const elapsedMs = Math.min(state.phaseTargetMs, getPhaseElapsedMs(state, now));
  const warmupEntry: SessionEntry = {
    id: nextEntryId('warmup'),
    kind: 'warmup',
    durationMs: elapsedMs,
    plannedDurationMs: state.phaseTargetMs,
    skipped: true,
    completedAt: now,
  };

  return {
    ...state,
    status: 'WORKING',
    phaseStartedAt: now,
    phaseAccumulatedMs: 0,
    phaseTargetMs: 0,
    entries: [...state.entries, warmupEntry],
  };
}

export function pauseSession(state: TimerState, now: number): TimerState {
  if (
    state.status !== 'WARMUP' &&
    state.status !== 'WORKING' &&
    state.status !== 'REST' &&
    state.status !== 'COOLDOWN'
  ) {
    return state;
  }

  return {
    ...state,
    status: 'PAUSED',
    pausedFrom: state.status,
    totalAccumulatedMs: getTotalElapsedMs(state, now),
    totalStartedAt: null,
    phaseAccumulatedMs: getPhaseElapsedMs(state, now),
    phaseStartedAt: null,
  };
}

export function resumeSession(state: TimerState, now: number): TimerState {
  if (state.status !== 'PAUSED' || !state.pausedFrom) {
    return state;
  }

  return {
    ...state,
    status: state.pausedFrom,
    pausedFrom: null,
    totalStartedAt: now,
    phaseStartedAt: now,
  };
}

export function computeSummary(
  entries: SessionEntry[],
  totalDurationMs: number,
  configuredRestSec: number,
  unloggedFinalSetMs: number | null
): WorkoutSummaryData {
  const setEntries = entries.filter((e) => e.kind === 'set');
  const restEntries = entries.filter((e) => e.kind === 'rest');
  const warmupEntries = entries.filter((e) => e.kind === 'warmup');
  const cooldownEntries = entries.filter((e) => e.kind === 'cooldown');

  const completedSets = setEntries.length;
  const totalSetMs = setEntries.reduce((sum, e) => sum + e.durationMs, 0);
  const averageSetMs = completedSets > 0 ? Math.round(totalSetMs / completedSets) : 0;
  const longestSetMs =
    completedSets > 0 ? Math.max(...setEntries.map((e) => e.durationMs)) : 0;
  const shortestSetMs =
    completedSets > 0 ? Math.min(...setEntries.map((e) => e.durationMs)) : 0;
  const totalRestMs = restEntries.reduce((sum, e) => sum + e.durationMs, 0);
  const warmupDurationMs = warmupEntries.reduce((sum, e) => sum + e.durationMs, 0);
  const cooldownDurationMs = cooldownEntries.reduce((sum, e) => sum + e.durationMs, 0);

  return {
    totalDurationMs,
    completedSets,
    averageSetMs,
    longestSetMs,
    shortestSetMs,
    totalRestMs,
    warmupDurationMs,
    cooldownDurationMs,
    configuredRestSec,
    entries,
    unloggedFinalSetMs,
  };
}

export function endSession(state: TimerState, now: number): TimerState {
  if (state.status === 'IDLE' || state.status === 'SUMMARY') {
    return state;
  }

  const { state: synced } = syncTick(state, now);
  if (synced.status === 'SUMMARY') {
    return synced;
  }

  const totalDurationMs = getTotalElapsedMs(synced, now);
  const activePhase = synced.status === 'PAUSED' ? synced.pausedFrom : synced.status;
  const phaseElapsedMs = getPhaseElapsedMs(synced, now);

  let finalEntries = synced.entries;
  let unloggedFinalSetMs: number | null = synced.pendingUnloggedSetMs;

  if (activePhase === 'REST' && phaseElapsedMs >= 1000) {
    finalEntries = [
      ...finalEntries,
      {
        id: nextEntryId('rest'),
        kind: 'rest',
        setNumber: synced.completedSets,
        durationMs: Math.min(synced.phaseTargetMs, phaseElapsedMs),
        plannedDurationMs: synced.phaseTargetMs,
        skipped: true,
        completedAt: now,
      },
    ];
  } else if (activePhase === 'WARMUP' && phaseElapsedMs >= 1000) {
    finalEntries = [
      ...finalEntries,
      {
        id: nextEntryId('warmup'),
        kind: 'warmup',
        durationMs: Math.min(synced.phaseTargetMs, phaseElapsedMs),
        plannedDurationMs: synced.phaseTargetMs,
        skipped: true,
        completedAt: now,
      },
    ];
  } else if (activePhase === 'COOLDOWN' && phaseElapsedMs >= 1000) {
    finalEntries = [
      ...finalEntries,
      {
        id: nextEntryId('cooldown'),
        kind: 'cooldown',
        durationMs: Math.min(synced.phaseTargetMs, phaseElapsedMs),
        plannedDurationMs: synced.phaseTargetMs,
        skipped: true,
        completedAt: now,
      },
    ];
  } else if (activePhase === 'WORKING' && phaseElapsedMs >= 5000) {
    unloggedFinalSetMs = phaseElapsedMs;
  }

  if (activePhase !== 'COOLDOWN' && synced.config.cooldownDurationSec > 0) {
    return {
      ...synced,
      status: 'COOLDOWN',
      pausedFrom: null,
      totalStartedAt: now,
      totalAccumulatedMs: totalDurationMs,
      phaseStartedAt: now,
      phaseAccumulatedMs: 0,
      phaseTargetMs: synced.config.cooldownDurationSec * 1000,
      entries: finalEntries,
      pendingUnloggedSetMs: unloggedFinalSetMs,
    };
  }

  const summary = computeSummary(
    finalEntries,
    totalDurationMs,
    synced.config.restDurationSec,
    unloggedFinalSetMs
  );

  return {
    ...synced,
    status: 'SUMMARY',
    pausedFrom: null,
    totalStartedAt: null,
    totalAccumulatedMs: totalDurationMs,
    phaseStartedAt: null,
    phaseAccumulatedMs: 0,
    phaseTargetMs: 0,
    entries: finalEntries,
    pendingUnloggedSetMs: null,
    summary,
  };
}

export function includeUnloggedFinalSet(state: TimerState): TimerState {
  if (state.status !== 'SUMMARY' || !state.summary?.unloggedFinalSetMs) {
    return state;
  }

  const setNumber = state.summary.completedSets + 1;
  const newEntry: SessionEntry = {
    id: nextEntryId('set'),
    kind: 'set',
    setNumber,
    durationMs: state.summary.unloggedFinalSetMs,
    completedAt: Date.now(),
  };

  const cooldownIdx = state.entries.findIndex((e) => e.kind === 'cooldown');
  const updatedEntries =
    cooldownIdx === -1
      ? [...state.entries, newEntry]
      : [
          ...state.entries.slice(0, cooldownIdx),
          newEntry,
          ...state.entries.slice(cooldownIdx),
        ];

  return {
    ...state,
    completedSets: setNumber,
    entries: updatedEntries,
    summary: computeSummary(
      updatedEntries,
      state.summary.totalDurationMs,
      state.summary.configuredRestSec,
      null
    ),
  };
}
