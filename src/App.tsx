import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CountdownRing } from './components/CountdownRing';
import { DurationPhaseConfig } from './components/DurationPhaseConfig';
import { HistorySheet } from './components/HistorySheet';
import {
  ExtendIcon,
  FlagIcon,
  HistoryIcon,
  PauseIcon,
  PlayIcon,
  SettingsIcon,
  SkipIcon,
  StopIcon,
} from './components/Icons';
import { SettingsModal } from './components/SettingsModal';
import { SummaryScreen } from './components/SummaryScreen';
import {
  createIdleState,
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
} from './engine/timerEngine';
import type {
  DurationTarget,
  SavedWorkoutRecord,
  TimerState,
  WorkoutConfig,
} from './types/workout';
import {
  firePhaseCompletionAlerts,
  playExtendWindowCue,
  playLapFeedbackSound,
  triggerVibration,
  unlockAudio,
} from './utils/alerts';
import {
  formatCountdown,
  formatElapsed,
  formatElapsedForSpeech,
  formatLapDuration,
  formatPresetLabel,
} from './utils/formatTime';
import {
  clearWorkoutHistory,
  loadConfig,
  loadWorkoutHistory,
  resolveTheme,
  saveConfig,
  saveWorkoutRecord,
} from './utils/storage';
import { acquireWakeLock, releaseWakeLock } from './utils/wakeLock';

export function App() {
  const [config, setConfig] = useState<WorkoutConfig>(() => loadConfig());
  const [timerState, setTimerState] = useState<TimerState>(() =>
    createIdleState(loadConfig())
  );
  const [now, setNow] = useState<number>(() => Date.now());
  const [setupTab, setSetupTab] = useState<DurationTarget>('rest');
  const [pastWorkouts, setPastWorkouts] = useState<SavedWorkoutRecord[]>(() =>
    loadWorkoutHistory()
  );
  const [showSettings, setShowSettings] = useState(false);
  const [historySheetMode, setHistorySheetMode] = useState<'live' | 'past' | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [lastLapToast, setLastLapToast] = useState<{
    setNumber: number;
    durationMs: number;
  } | null>(null);
  const [minuteAnnouncement, setMinuteAnnouncement] = useState('');

  const stateRef = useRef(timerState);
  const configRef = useRef(config);
  const lastExtendCueKeyRef = useRef<string | null>(null);
  const totalElapsedRef = useRef(0);

  useEffect(() => {
    stateRef.current = timerState;
  }, [timerState]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  const triggerScreenFlash = useCallback(() => {
    setFlashKey((k) => k + 1);
  }, []);

  // Apply theme (light / dark / system)
  useEffect(() => {
    const apply = () => {
      const resolved = resolveTheme(config.theme);
      document.documentElement.setAttribute('data-theme', resolved);
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', resolved === 'dark' ? '#0b0f14' : '#f6f8fb');
      }
    };
    apply();

    if (config.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [config.theme]);

  const handleConfigChange = useCallback((nextConfig: WorkoutConfig) => {
    configRef.current = nextConfig;
    setConfig(nextConfig);
    saveConfig(nextConfig);
    setTimerState((prev) => ({ ...prev, config: nextConfig }));
  }, []);

  const persistSummaryRecord = useCallback((endedState: TimerState) => {
    if (!endedState.summary) return;
    if (endedState.summary.completedSets === 0 && endedState.summary.totalDurationMs < 3000) {
      return;
    }
    const updated = saveWorkoutRecord({
      id: `workout-${Date.now()}`,
      finishedAt: Date.now(),
      totalDurationMs: endedState.summary.totalDurationMs,
      completedSets: endedState.summary.completedSets,
      averageSetMs: endedState.summary.averageSetMs,
      totalRestMs: endedState.summary.totalRestMs,
      configuredRestSec: endedState.summary.configuredRestSec,
    });
    setPastWorkouts(updated);
  }, []);

  // Wake Lock during active workout
  useEffect(() => {
    const isRunning =
      timerState.status === 'WARMUP' ||
      timerState.status === 'WORKING' ||
      timerState.status === 'REST' ||
      timerState.status === 'COOLDOWN';

    if (isRunning) {
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && isRunning) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timerState.status]);

  useEffect(() => {
    return () => {
      void releaseWakeLock();
    };
  }, []);

  // High-precision wall-clock tick, 5% Rest Extend cue, and auto phase transition
  useEffect(() => {
    const isActive =
      timerState.status === 'WARMUP' ||
      timerState.status === 'WORKING' ||
      timerState.status === 'REST' ||
      timerState.status === 'COOLDOWN';

    if (!isActive) return;

    const runSync = () => {
      const currentNow = Date.now();
      setNow(currentNow);

      const prev = stateRef.current;
      if (
        prev.status === 'WARMUP' ||
        prev.status === 'REST' ||
        prev.status === 'COOLDOWN'
      ) {
        const { state: nextState, events } = syncTick(prev, currentNow);
        if (nextState !== prev) {
          lastExtendCueKeyRef.current = null;
          setTimerState(nextState);
          for (const ev of events) {
            if (ev.type === 'REST_COMPLETE') {
              firePhaseCompletionAlerts(
                'rest',
                configRef.current.notifications,
                triggerScreenFlash
              );
            } else if (ev.type === 'WARMUP_COMPLETE') {
              firePhaseCompletionAlerts(
                'warmup',
                configRef.current.notifications,
                triggerScreenFlash
              );
            } else if (ev.type === 'COOLDOWN_COMPLETE') {
              firePhaseCompletionAlerts(
                'cooldown',
                configRef.current.notifications,
                triggerScreenFlash
              );
              persistSummaryRecord(nextState);
            }
          }
          return;
        }

        // Subtle cue once when REST enters its remaining 5% Extend window
        if (isInExtendWindow(prev, currentNow)) {
          const cueKey = `${prev.phaseStartedAt}-${prev.phaseTargetMs}`;
          if (lastExtendCueKeyRef.current !== cueKey) {
            lastExtendCueKeyRef.current = cueKey;
            if (configRef.current.notifications.sound) {
              playExtendWindowCue();
            }
            if (configRef.current.notifications.vibration) {
              triggerVibration([45, 45, 45]);
            }
          }
        }
      }
    };

    const intervalId = window.setInterval(runSync, 100);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runSync();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [timerState.status, triggerScreenFlash, persistSummaryRecord]);

  const handleStart = useCallback(() => {
    unlockAudio();
    const ts = Date.now();
    lastExtendCueKeyRef.current = null;
    setNow(ts);
    setLastLapToast(null);
    setTimerState(startSession(configRef.current, ts));
  }, []);

  const handleLap = useCallback(() => {
    unlockAudio();
    const ts = Date.now();
    lastExtendCueKeyRef.current = null;
    setNow(ts);
    const { state: nextState, events } = lapSet(stateRef.current, ts);
    setTimerState(nextState);
    for (const ev of events) {
      if (ev.type === 'LAP_RECORDED') {
        setLastLapToast({ setNumber: ev.setNumber, durationMs: ev.durationMs });
        if (configRef.current.notifications.sound) {
          playLapFeedbackSound();
        }
        if (configRef.current.notifications.vibration) {
          triggerVibration([45]);
        }
      }
    }
  }, []);

  const handleExtendRest = useCallback(() => {
    unlockAudio();
    const ts = Date.now();
    setNow(ts);
    const { state: nextState, events } = extendRest(stateRef.current, ts);
    if (nextState !== stateRef.current) {
      lastExtendCueKeyRef.current = null;
      setTimerState(nextState);
      for (const ev of events) {
        if (ev.type === 'EXTENDED') {
          if (configRef.current.notifications.sound) {
            playLapFeedbackSound();
          }
          if (configRef.current.notifications.vibration) {
            triggerVibration([40]);
          }
        } else if (ev.type === 'REST_COMPLETE') {
          firePhaseCompletionAlerts(
            'rest',
            configRef.current.notifications,
            triggerScreenFlash
          );
        }
      }
    }
  }, [triggerScreenFlash]);

  const handleSkipRest = useCallback(() => {
    unlockAudio();
    const ts = Date.now();
    lastExtendCueKeyRef.current = null;
    setNow(ts);
    setTimerState((prev) => skipRest(prev, ts));
  }, []);

  const handleSkipWarmup = useCallback(() => {
    unlockAudio();
    const ts = Date.now();
    lastExtendCueKeyRef.current = null;
    setNow(ts);
    setTimerState((prev) => skipWarmup(prev, ts));
  }, []);

  const handlePause = useCallback(() => {
    const ts = Date.now();
    setNow(ts);
    setTimerState((prev) => pauseSession(prev, ts));
  }, []);

  const handleResume = useCallback(() => {
    unlockAudio();
    const ts = Date.now();
    setNow(ts);
    setTimerState((prev) => resumeSession(prev, ts));
  }, []);

  const handleEnd = useCallback(() => {
    const ts = Date.now();
    lastExtendCueKeyRef.current = null;
    setNow(ts);
    const ended = endSession(stateRef.current, ts);
    setTimerState(ended);
    setHistorySheetMode(null);
    if (ended.status === 'SUMMARY') {
      persistSummaryRecord(ended);
    }
  }, [persistSummaryRecord]);

  const handleIncludeFinalSet = useCallback(() => {
    setTimerState((prev) => includeUnloggedFinalSet(prev));
  }, []);

  const handleDoneToIdle = useCallback(() => {
    setLastLapToast(null);
    lastExtendCueKeyRef.current = null;
    setTimerState(createIdleState(configRef.current));
  }, []);

  const handleTestAlert = useCallback(() => {
    unlockAudio();
    firePhaseCompletionAlerts('rest', configRef.current.notifications, triggerScreenFlash);
  }, [triggerScreenFlash]);

  useEffect(() => {
    if (showSettings || historySheetMode !== null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        const status = stateRef.current.status;
        if (status === 'IDLE') handleStart();
        else if (status === 'WORKING') handleLap();
        else if (status === 'REST') handleSkipRest();
        else if (status === 'WARMUP') handleSkipWarmup();
        else if (status === 'COOLDOWN') handleEnd();
        else if (status === 'PAUSED') handleResume();
      } else if (e.key.toLowerCase() === 'p') {
        const status = stateRef.current.status;
        if (
          status === 'WORKING' ||
          status === 'REST' ||
          status === 'WARMUP' ||
          status === 'COOLDOWN'
        ) {
          handlePause();
        } else if (status === 'PAUSED') {
          handleResume();
        }
      } else if (e.key.toLowerCase() === 'e' && stateRef.current.status === 'REST') {
        handleExtendRest();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showSettings,
    historySheetMode,
    handleStart,
    handleLap,
    handleExtendRest,
    handleSkipRest,
    handleSkipWarmup,
    handlePause,
    handleResume,
    handleEnd,
  ]);

  const totalElapsedMs = getTotalElapsedMs(timerState, now);
  const totalElapsedMinute = Math.floor(totalElapsedMs / 60_000);
  const phaseElapsedMs = getPhaseElapsedMs(timerState, now);
  const phaseRemainingMs = getPhaseRemainingMs(timerState, now);
  const inExtendWindow = isInExtendWindow(timerState, now);

  const effectivePhase =
    timerState.status === 'PAUSED' ? timerState.pausedFrom : timerState.status;

  const ringProgress = useMemo(() => {
    if (
      effectivePhase === 'REST' ||
      effectivePhase === 'WARMUP' ||
      effectivePhase === 'COOLDOWN'
    ) {
      if (timerState.phaseTargetMs <= 0) return 0;
      return phaseRemainingMs / timerState.phaseTargetMs;
    }
    return 1;
  }, [effectivePhase, phaseRemainingMs, timerState.phaseTargetMs]);

  const phaseTone: 'working' | 'rest' | 'warmup' | 'cooldown' | 'paused' =
    timerState.status === 'PAUSED'
      ? 'paused'
      : timerState.status === 'REST'
        ? 'rest'
        : timerState.status === 'WARMUP'
          ? 'warmup'
          : timerState.status === 'COOLDOWN'
            ? 'cooldown'
            : 'working';

  const primaryClockText =
    effectivePhase === 'REST' ||
    effectivePhase === 'WARMUP' ||
    effectivePhase === 'COOLDOWN'
      ? formatCountdown(phaseRemainingMs)
      : formatElapsed(phaseElapsedMs);
  const isElapsedClock = effectivePhase === 'WORKING';
  const [clockMainText, clockSubseconds] = primaryClockText.split('.');
  const clockCharacterCount = isElapsedClock
    ? Math.max(10, clockMainText.length + 3)
    : clockMainText.length;

  const activeSetNumber = timerState.completedSets + 1;
  const extendLabel = `+${formatPresetLabel(config.extendDurationSec)}`;

  useEffect(() => {
    totalElapsedRef.current = totalElapsedMs;
  }, [totalElapsedMs]);

  useEffect(() => {
    if (totalElapsedMinute > 0) {
      setMinuteAnnouncement(formatElapsedForSpeech(totalElapsedRef.current));
    }
  }, [totalElapsedMinute]);

  return (
    <div className={`app-shell status-${timerState.status.toLowerCase()}`}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {timerState.status === 'IDLE' || totalElapsedMinute === 0
          ? ''
          : minuteAnnouncement}
      </div>
      {flashKey > 0 && (
        <div key={flashKey} className="screen-flash-overlay" aria-hidden="true" />
      )}

      {timerState.status === 'IDLE' && (
        <>
          <header className="top-bar">
            <div className="brand">
              <span className="brand-dot" aria-hidden="true" />
              <h1>Workout Lap Timer</h1>
            </div>
            <div className="top-bar-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setHistorySheetMode('past')}
                aria-label="Recent workouts"
                title="Recent workouts"
              >
                <HistoryIcon />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowSettings(true)}
                aria-label="Settings"
                title="Settings"
              >
                <SettingsIcon />
              </button>
            </div>
          </header>

          <main className="idle-main">
            <div className="idle-hero">
              <span className="idle-kicker">One-Tap Interval Flow</span>
              <h2 className="idle-headline">
                Train at your pace.
                <br />
                Rest on autopilot.
              </h2>
              <p className="idle-sub">
                Work sets count up with no limit. Tap <strong>LAP</strong> when you finish a
                set to launch your rest countdown automatically.
              </p>
            </div>

            <div className="quick-config-card">
              <div className="setup-tabs" role="tablist" aria-label="Duration configurations">
                {(
                  [
                    {
                      id: 'rest' as const,
                      label: 'Rest',
                      value: formatPresetLabel(config.restDurationSec),
                    },
                    {
                      id: 'warmup' as const,
                      label: 'Warmup',
                      value: formatPresetLabel(config.warmupDurationSec),
                    },
                    {
                      id: 'cooldown' as const,
                      label: 'Cooldown',
                      value: formatPresetLabel(config.cooldownDurationSec),
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={setupTab === tab.id}
                    className={`setup-tab ${setupTab === tab.id ? 'is-active' : ''}`}
                    onClick={() => setSetupTab(tab.id)}
                  >
                    <span className="setup-tab-name">{tab.label}</span>
                    <span className="setup-tab-val">{tab.value}</span>
                  </button>
                ))}
              </div>

              <DurationPhaseConfig
                key={setupTab}
                target={setupTab}
                config={config}
                onChange={handleConfigChange}
                compact
              />
            </div>

            <div className="bottom-action-zone">
              <button
                type="button"
                className="btn btn-primary btn-start"
                onClick={handleStart}
              >
                <PlayIcon size={26} />
                <span>START</span>
              </button>
            </div>
          </main>
        </>
      )}

      {(timerState.status === 'WARMUP' ||
        timerState.status === 'WORKING' ||
        timerState.status === 'REST' ||
        timerState.status === 'COOLDOWN' ||
        timerState.status === 'PAUSED') && (
        <>
          <header className="workout-top-bar">
            <div className="total-time-block">
              <span className="total-time-label">TOTAL TIME</span>
              <span className="total-time-value tabular-nums">
                {formatElapsed(totalElapsedMs)}
              </span>
            </div>

            <div className="workout-top-right">
              <button
                type="button"
                className="set-pill"
                onClick={() => setHistorySheetMode('live')}
                title="View session log"
              >
                {timerState.completedSets === 1
                  ? '1 Set'
                  : `${timerState.completedSets} Sets`}
              </button>
              <button type="button" className="end-pill-btn" onClick={handleEnd}>
                <StopIcon size={14} />
                <span>END</span>
              </button>
            </div>
          </header>

          <main className="workout-main">
            <div className="timer-stage">
              <div className="timer-ring-wrap">
                <CountdownRing
                  progress={ringProgress}
                  tone={phaseTone}
                  inExtendWindow={inExtendWindow}
                />
                <div className="timer-center-readout">
                  <span
                    className={`phase-badge is-${phaseTone} ${inExtendWindow ? 'is-extend-window' : ''}`}
                  >
                    {timerState.status === 'PAUSED'
                      ? 'PAUSED'
                      : inExtendWindow
                        ? 'FINAL 5%'
                        : timerState.status}
                  </span>
                  <div
                    className="main-clock tabular-nums"
                    aria-live="off"
                    style={{
                      width: `${clockCharacterCount}ch`,
                      fontSize: `min(4.9rem, ${150 / clockCharacterCount}cqw)`,
                    }}
                  >
                    <span>{clockMainText}</span>
                    {isElapsedClock && (
                      <span
                        className={`main-clock-subseconds${clockSubseconds ? '' : ' is-faded'}`}
                        aria-hidden="true"
                      >
                        {clockSubseconds ? `.${clockSubseconds}` : '.00'}
                      </span>
                    )}
                  </div>
                  <div className="phase-subtext">
                    {timerState.status === 'PAUSED' ? (
                      <span>
                        Paused during{' '}
                        {timerState.pausedFrom === 'WORKING'
                          ? `Set #${activeSetNumber}`
                          : timerState.pausedFrom}
                      </span>
                    ) : inExtendWindow ? (
                      <span className="extend-prompt-text">
                        Tap EXTEND ({extendLabel}) or next lap starts
                      </span>
                    ) : timerState.status === 'WORKING' ? (
                      <span>Set #{activeSetNumber}</span>
                    ) : timerState.status === 'REST' ? (
                      lastLapToast ? (
                        <span>
                          Set #{lastLapToast.setNumber} logged (
                          {formatLapDuration(lastLapToast.durationMs)})
                        </span>
                      ) : (
                        <span>Recover before Set #{activeSetNumber}</span>
                      )
                    ) : timerState.status === 'COOLDOWN' ? (
                      <span>Cool down before summary</span>
                    ) : (
                      <span>Get ready — working starts next</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="bottom-action-zone">
              {timerState.status === 'WORKING' && (
                <>
                  <button type="button" className="btn btn-lap" onClick={handleLap}>
                    <FlagIcon size={28} />
                    <div className="btn-lap-copy">
                      <span className="btn-lap-title">LAP</span>
                      <span className="btn-lap-sub">
                        Complete Set #{activeSetNumber} • Rest{' '}
                        {formatPresetLabel(config.restDurationSec)}
                      </span>
                    </div>
                  </button>
                  <div className="secondary-actions">
                    <button type="button" className="btn btn-secondary" onClick={handlePause}>
                      <PauseIcon size={18} />
                      <span>PAUSE</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-danger-subtle"
                      onClick={handleEnd}
                    >
                      <StopIcon size={16} />
                      <span>END</span>
                    </button>
                  </div>
                </>
              )}

              {timerState.status === 'REST' && (
                <>
                  <button type="button" className="btn btn-rest-skip" onClick={handleSkipRest}>
                    <SkipIcon size={26} />
                    <div className="btn-lap-copy">
                      <span className="btn-lap-title">SKIP REST</span>
                      <span className="btn-lap-sub">Begin Set #{activeSetNumber} now</span>
                    </div>
                  </button>
                  <div className="secondary-actions three">
                    <button
                      type="button"
                      className={`btn btn-secondary btn-extend ${inExtendWindow ? 'is-extend-window' : ''}`}
                      onClick={handleExtendRest}
                    >
                      <ExtendIcon size={17} />
                      <span>EXTEND {extendLabel}</span>
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={handlePause}>
                      <PauseIcon size={17} />
                      <span>PAUSE</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-danger-subtle"
                      onClick={handleEnd}
                    >
                      <StopIcon size={15} />
                      <span>END</span>
                    </button>
                  </div>
                </>
              )}

              {timerState.status === 'WARMUP' && (
                <>
                  <button
                    type="button"
                    className="btn btn-warmup-skip"
                    onClick={handleSkipWarmup}
                  >
                    <SkipIcon size={26} />
                    <div className="btn-lap-copy">
                      <span className="btn-lap-title">SKIP WARMUP</span>
                      <span className="btn-lap-sub">Start Set #1 immediately</span>
                    </div>
                  </button>
                  <div className="secondary-actions">
                    <button type="button" className="btn btn-secondary" onClick={handlePause}>
                      <PauseIcon size={18} />
                      <span>PAUSE</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-danger-subtle"
                      onClick={handleEnd}
                    >
                      <StopIcon size={16} />
                      <span>END</span>
                    </button>
                  </div>
                </>
              )}

              {timerState.status === 'COOLDOWN' && (
                <>
                  <button
                    type="button"
                    className="btn btn-cooldown-skip"
                    onClick={handleEnd}
                  >
                    <SkipIcon size={26} />
                    <div className="btn-lap-copy">
                      <span className="btn-lap-title">SKIP COOLDOWN</span>
                      <span className="btn-lap-sub">Go to workout summary</span>
                    </div>
                  </button>
                  <div className="secondary-actions single">
                    <button type="button" className="btn btn-secondary" onClick={handlePause}>
                      <PauseIcon size={18} />
                      <span>PAUSE</span>
                    </button>
                  </div>
                </>
              )}

              {timerState.status === 'PAUSED' && (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-start"
                    onClick={handleResume}
                  >
                    <PlayIcon size={26} />
                    <span>RESUME</span>
                  </button>
                  <div className="secondary-actions single">
                    <button
                      type="button"
                      className="btn btn-secondary btn-danger-subtle"
                      onClick={handleEnd}
                    >
                      <StopIcon size={16} />
                      <span>END WORKOUT</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </main>
        </>
      )}

      {timerState.status === 'SUMMARY' && timerState.summary && (
        <SummaryScreen
          summary={timerState.summary}
          onIncludeFinalSet={handleIncludeFinalSet}
          onStartNew={handleStart}
          onDone={handleDoneToIdle}
        />
      )}

      {showSettings && (
        <SettingsModal
          config={config}
          onChange={handleConfigChange}
          onTestAlert={handleTestAlert}
          onClose={() => setShowSettings(false)}
        />
      )}

      {historySheetMode !== null && (
        <HistorySheet
          mode={historySheetMode}
          liveEntries={timerState.entries}
          pastWorkouts={pastWorkouts}
          onClearPast={() => setPastWorkouts(clearWorkoutHistory())}
          onClose={() => setHistorySheetMode(null)}
        />
      )}
    </div>
  );
}

export default App;
