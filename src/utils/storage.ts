import { DEFAULT_CONFIG } from '../engine/timerEngine';
import type {
  CustomDurationPreset,
  SavedWorkoutRecord,
  ThemeMode,
  WorkoutConfig,
} from '../types/workout';

const CONFIG_STORAGE_KEY = 'wlt:config:v1';
const HISTORY_STORAGE_KEY = 'wlt:history:v1';
const MAX_SAVED_SESSIONS = 30;

function sanitizeCustomDurations(raw: unknown): CustomDurationPreset[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is CustomDurationPreset => {
      if (!item || typeof item !== 'object') return false;
      const obj = item as Partial<CustomDurationPreset>;
      return (
        typeof obj.id === 'string' &&
        typeof obj.label === 'string' &&
        (obj.target === 'rest' || obj.target === 'warmup' || obj.target === 'cooldown') &&
        typeof obj.seconds === 'number' &&
        obj.seconds >= 5 &&
        obj.seconds <= 3600
      );
    })
    .slice(0, 24);
}

export function loadConfig(): WorkoutConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<WorkoutConfig>;
    return {
      restDurationSec:
        typeof parsed.restDurationSec === 'number' && parsed.restDurationSec >= 5
          ? Math.min(3600, Math.round(parsed.restDurationSec))
          : DEFAULT_CONFIG.restDurationSec,
      warmupDurationSec:
        typeof parsed.warmupDurationSec === 'number' && parsed.warmupDurationSec >= 0
          ? Math.min(3600, Math.round(parsed.warmupDurationSec))
          : DEFAULT_CONFIG.warmupDurationSec,
      cooldownDurationSec:
        typeof parsed.cooldownDurationSec === 'number' && parsed.cooldownDurationSec >= 0
          ? Math.min(3600, Math.round(parsed.cooldownDurationSec))
          : DEFAULT_CONFIG.cooldownDurationSec,
      extendDurationSec:
        typeof parsed.extendDurationSec === 'number' && parsed.extendDurationSec >= 5
          ? Math.min(300, Math.round(parsed.extendDurationSec))
          : DEFAULT_CONFIG.extendDurationSec,
      customDurations: sanitizeCustomDurations(parsed.customDurations),
      notifications: {
        sound: parsed.notifications?.sound ?? DEFAULT_CONFIG.notifications.sound,
        vibration: parsed.notifications?.vibration ?? DEFAULT_CONFIG.notifications.vibration,
        screenFlash:
          parsed.notifications?.screenFlash ?? DEFAULT_CONFIG.notifications.screenFlash,
      },
      theme:
        parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
          ? parsed.theme
          : DEFAULT_CONFIG.theme,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveConfig(config: WorkoutConfig): void {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWorkoutHistory(): SavedWorkoutRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedWorkoutRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveWorkoutRecord(record: SavedWorkoutRecord): SavedWorkoutRecord[] {
  const current = loadWorkoutHistory();
  const next = [record, ...current].slice(0, MAX_SAVED_SESSIONS);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function clearWorkoutHistory(): SavedWorkoutRecord[] {
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Ignore
  }
  return [];
}

export function resolveTheme(theme: ThemeMode): 'light' | 'dark' {
  if (theme === 'light' || theme === 'dark') return theme;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}
