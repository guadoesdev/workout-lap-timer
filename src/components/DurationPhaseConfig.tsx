import { useState } from 'react';
import {
  COOLDOWN_PRESETS_SEC,
  REST_PRESETS_SEC,
  WARMUP_PRESETS_SEC,
} from '../engine/timerEngine';
import type {
  CustomDurationPreset,
  DurationTarget,
  WorkoutConfig,
} from '../types/workout';
import { formatPresetLabel } from '../utils/formatTime';
import { CloseIcon } from './Icons';

interface DurationPhaseConfigProps {
  target: DurationTarget;
  config: WorkoutConfig;
  onChange: (next: WorkoutConfig) => void;
  compact?: boolean;
}

const TARGET_META: Record<
  DurationTarget,
  { title: string; placeholder: string; presets: readonly number[]; minSeconds: number }
> = {
  rest: {
    title: 'Rest Duration',
    placeholder: 'e.g. Heavy Compound Rest',
    presets: REST_PRESETS_SEC,
    minSeconds: 5,
  },
  warmup: {
    title: 'Warmup Duration',
    placeholder: 'e.g. Mobility & Band Work',
    presets: WARMUP_PRESETS_SEC,
    minSeconds: 5,
  },
  cooldown: {
    title: 'Cooldown Duration',
    placeholder: 'e.g. Static Stretching',
    presets: COOLDOWN_PRESETS_SEC,
    minSeconds: 5,
  },
};

function getCurrentSeconds(config: WorkoutConfig, target: DurationTarget): number {
  if (target === 'rest') return config.restDurationSec;
  if (target === 'warmup') return config.warmupDurationSec;
  return config.cooldownDurationSec;
}

function withUpdatedSeconds(
  config: WorkoutConfig,
  target: DurationTarget,
  seconds: number
): WorkoutConfig {
  if (target === 'rest') return { ...config, restDurationSec: seconds };
  if (target === 'warmup') return { ...config, warmupDurationSec: seconds };
  return { ...config, cooldownDurationSec: seconds };
}

export function DurationPhaseConfig({
  target,
  config,
  onChange,
  compact = false,
}: DurationPhaseConfigProps) {
  const meta = TARGET_META[target];
  const currentSec = getCurrentSeconds(config, target);
  const customForTarget = config.customDurations.filter((item) => item.target === target);

  const [builderOpen, setBuilderOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [minutes, setMinutes] = useState(() =>
    String(Math.floor((currentSec || 60) / 60))
  );
  const [seconds, setSeconds] = useState(() => String((currentSec || 60) % 60));

  const openBuilder = () => {
    const seed = currentSec > 0 ? currentSec : target === 'rest' ? 75 : 180;
    setMinutes(String(Math.floor(seed / 60)));
    setSeconds(String(seed % 60));
    setLabel('');
    setBuilderOpen(true);
  };

  const computeBuilderSeconds = (): number => {
    const mins = Math.max(0, Math.min(59, Number.parseInt(minutes || '0', 10) || 0));
    const secs = Math.max(0, Math.min(59, Number.parseInt(seconds || '0', 10) || 0));
    return Math.max(meta.minSeconds, Math.min(3600, mins * 60 + secs));
  };

  const handleSaveCustom = () => {
    const totalSec = computeBuilderSeconds();
    const trimmed = label.trim();
    const newPreset: CustomDurationPreset = {
      id: `custom-${target}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: trimmed || formatPresetLabel(totalSec),
      target,
      seconds: totalSec,
    };
    const nextConfig = withUpdatedSeconds(
      {
        ...config,
        customDurations: [...config.customDurations, newPreset],
      },
      target,
      totalSec
    );
    onChange(nextConfig);
    setBuilderOpen(false);
  };

  const handleApplyOnly = () => {
    const totalSec = computeBuilderSeconds();
    onChange(withUpdatedSeconds(config, target, totalSec));
    setBuilderOpen(false);
  };

  const handleDeleteCustom = (presetId: string) => {
    const removed = config.customDurations.find((p) => p.id === presetId);
    const remaining = config.customDurations.filter((p) => p.id !== presetId);
    let next = { ...config, customDurations: remaining };
    if (removed && currentSec === removed.seconds) {
      const fallback = target === 'rest' ? 90 : 0;
      next = withUpdatedSeconds(next, target, fallback);
    }
    onChange(next);
  };

  return (
    <div className={`phase-config ${compact ? 'is-compact' : ''}`}>
      <div className="settings-label-row">
        <h3>{meta.title}</h3>
        <span className="settings-value">
          {currentSec === 0 ? 'Disabled' : formatPresetLabel(currentSec)}
        </span>
      </div>

      <div className="chip-grid" role="group" aria-label={meta.title}>
        {meta.presets.map((sec) => {
          const active = currentSec === sec;
          return (
            <button
              key={sec}
              type="button"
              className={`preset-chip ${active ? 'is-active' : ''}`}
              onClick={() => onChange(withUpdatedSeconds(config, target, sec))}
            >
              {sec === 0 ? 'Off' : formatPresetLabel(sec)}
            </button>
          );
        })}

        <button
          type="button"
          className={`preset-chip preset-chip-add ${builderOpen ? 'is-active' : ''}`}
          onClick={() => (builderOpen ? setBuilderOpen(false) : openBuilder())}
        >
          {builderOpen ? 'Close' : '+ Custom'}
        </button>
      </div>

      {customForTarget.length > 0 && (
        <div className="custom-presets-wrap" aria-label={`Saved custom ${target} durations`}>
          {customForTarget.map((preset) => {
            const active = currentSec === preset.seconds;
            const showDurationSuffix =
              preset.label.toLowerCase() !== formatPresetLabel(preset.seconds).toLowerCase();
            return (
              <div
                key={preset.id}
                className={`custom-preset-pill ${active ? 'is-active' : ''}`}
              >
                <button
                  type="button"
                  className="custom-preset-select"
                  onClick={() =>
                    onChange(withUpdatedSeconds(config, target, preset.seconds))
                  }
                >
                  <span>{preset.label}</span>
                  {showDurationSuffix && (
                    <span className="custom-preset-time">
                      {formatPresetLabel(preset.seconds)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  className="custom-preset-remove"
                  aria-label={`Remove ${preset.label}`}
                  onClick={() => handleDeleteCustom(preset.id)}
                >
                  <CloseIcon size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {builderOpen && (
        <div className="custom-builder-card">
          <label className="custom-field">
            <span>Name (optional)</span>
            <input
              type="text"
              maxLength={28}
              placeholder={meta.placeholder}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <div className="custom-duration-row">
            <label className="custom-field">
              <span>Min</span>
              <input
                type="number"
                min={0}
                max={59}
                inputMode="numeric"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </label>
            <span className="custom-colon">:</span>
            <label className="custom-field">
              <span>Sec</span>
              <input
                type="number"
                min={0}
                max={59}
                inputMode="numeric"
                value={seconds}
                onChange={(e) => setSeconds(e.target.value)}
              />
            </label>
          </div>
          <div className="custom-builder-actions">
            <button
              type="button"
              className="btn-builder-secondary"
              onClick={handleApplyOnly}
            >
              Use Once
            </button>
            <button
              type="button"
              className="btn-builder-primary"
              onClick={handleSaveCustom}
            >
              Save &amp; Use
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
