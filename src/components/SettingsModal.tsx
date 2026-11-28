import { EXTEND_PRESETS_SEC } from '../engine/timerEngine';
import type { ThemeMode, WorkoutConfig } from '../types/workout';
import { formatPresetLabel } from '../utils/formatTime';
import { DurationPhaseConfig } from './DurationPhaseConfig';
import { CloseIcon } from './Icons';

interface SettingsModalProps {
  config: WorkoutConfig;
  onChange: (next: WorkoutConfig) => void;
  onTestAlert: () => void;
  onClose: () => void;
}

export function SettingsModal({
  config,
  onChange,
  onTestAlert,
  onClose,
}: SettingsModalProps) {
  const setTheme = (theme: ThemeMode) => {
    onChange({ ...config, theme });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="modal-sheet">
        <div className="modal-header">
          <h2>Settings</h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close settings"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="modal-body">
          <section className="settings-group">
            <DurationPhaseConfig target="rest" config={config} onChange={onChange} />
          </section>

          <section className="settings-group">
            <DurationPhaseConfig target="warmup" config={config} onChange={onChange} />
          </section>

          <section className="settings-group">
            <DurationPhaseConfig target="cooldown" config={config} onChange={onChange} />
          </section>

          <section className="settings-group">
            <div className="settings-label-row">
              <h3>Rest Extend Increment</h3>
              <span className="settings-value">
                +{formatPresetLabel(config.extendDurationSec)}
              </span>
            </div>
            <div className="extend-chip-row">
              {EXTEND_PRESETS_SEC.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={`preset-chip ${config.extendDurationSec === sec ? 'is-active' : ''}`}
                  onClick={() => onChange({ ...config, extendDurationSec: sec })}
                >
                  +{formatPresetLabel(sec)}
                </button>
              ))}
            </div>
          </section>

          <section className="settings-group">
            <div className="settings-label-row">
              <h3>Phase End Alerts</h3>
              <button type="button" className="text-btn" onClick={onTestAlert}>
                Test Alert
              </button>
            </div>
            <div className="toggle-list">
              <label className="toggle-row">
                <span>Sound</span>
                <input
                  type="checkbox"
                  checked={config.notifications.sound}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      notifications: {
                        ...config.notifications,
                        sound: e.target.checked,
                      },
                    })
                  }
                />
              </label>
              <label className="toggle-row">
                <span>Vibration (mobile)</span>
                <input
                  type="checkbox"
                  checked={config.notifications.vibration}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      notifications: {
                        ...config.notifications,
                        vibration: e.target.checked,
                      },
                    })
                  }
                />
              </label>
              <label className="toggle-row">
                <span>Screen Flash</span>
                <input
                  type="checkbox"
                  checked={config.notifications.screenFlash}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      notifications: {
                        ...config.notifications,
                        screenFlash: e.target.checked,
                      },
                    })
                  }
                />
              </label>
            </div>
          </section>

          <section className="settings-group">
            <h3>Appearance</h3>
            <div className="segmented-control">
              {(['light', 'dark', 'system'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`segment-btn ${config.theme === mode ? 'is-active' : ''}`}
                  onClick={() => setTheme(mode)}
                >
                  {mode[0].toUpperCase() + mode.slice(1)}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
