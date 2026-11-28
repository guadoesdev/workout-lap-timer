export type ThemeMode = 'light' | 'dark' | 'system';

export type ActivePhase = 'WARMUP' | 'WORKING' | 'REST' | 'COOLDOWN';

export type SessionStatus = 'IDLE' | ActivePhase | 'PAUSED' | 'SUMMARY';

export type DurationTarget = 'rest' | 'warmup' | 'cooldown';

export interface CustomDurationPreset {
  id: string;
  label: string;
  target: DurationTarget;
  seconds: number;
}

export interface NotificationSettings {
  sound: boolean;
  vibration: boolean;
  screenFlash: boolean;
}

export interface WorkoutConfig {
  restDurationSec: number;
  warmupDurationSec: number;
  cooldownDurationSec: number;
  extendDurationSec: number;
  customDurations: CustomDurationPreset[];
  notifications: NotificationSettings;
  theme: ThemeMode;
}

export interface SessionEntry {
  id: string;
  kind: 'warmup' | 'set' | 'rest' | 'cooldown';
  setNumber?: number;
  durationMs: number;
  plannedDurationMs?: number;
  skipped?: boolean;
  completedAt: number;
}

export interface WorkoutSummaryData {
  totalDurationMs: number;
  completedSets: number;
  averageSetMs: number;
  longestSetMs: number;
  shortestSetMs: number;
  totalRestMs: number;
  warmupDurationMs: number;
  cooldownDurationMs: number;
  configuredRestSec: number;
  entries: SessionEntry[];
  unloggedFinalSetMs: number | null;
}

export interface SavedWorkoutRecord {
  id: string;
  finishedAt: number;
  totalDurationMs: number;
  completedSets: number;
  averageSetMs: number;
  totalRestMs: number;
  configuredRestSec: number;
}

export interface TimerState {
  status: SessionStatus;
  pausedFrom: ActivePhase | null;
  config: WorkoutConfig;
  totalStartedAt: number | null;
  totalAccumulatedMs: number;
  phaseStartedAt: number | null;
  phaseAccumulatedMs: number;
  phaseTargetMs: number;
  completedSets: number;
  entries: SessionEntry[];
  pendingUnloggedSetMs: number | null;
  summary: WorkoutSummaryData | null;
}

export type TimerEvent =
  | { type: 'WARMUP_COMPLETE' }
  | { type: 'REST_COMPLETE' }
  | { type: 'COOLDOWN_COMPLETE' }
  | { type: 'LAP_RECORDED'; setNumber: number; durationMs: number }
  | { type: 'EXTENDED'; addedSec: number };
