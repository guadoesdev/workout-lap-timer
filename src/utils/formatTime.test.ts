import { describe, expect, it } from 'vitest';
import { formatCountdown, formatElapsed, formatPresetLabel } from './formatTime';

describe('formatTime', () => {
  it('formats elapsed durations using floor seconds', () => {
    expect(formatElapsed(0)).toBe('00:00:00');
    expect(formatElapsed(999)).toBe('00:00:00');
    expect(formatElapsed(62_900)).toBe('00:01:02');
    expect(formatElapsed(3_661_000)).toBe('01:01:01');
  });

  it('formats countdown durations using ceil seconds', () => {
    expect(formatCountdown(90_000)).toBe('00:01:30');
    expect(formatCountdown(89_100)).toBe('00:01:30');
    expect(formatCountdown(89_000)).toBe('00:01:29');
    expect(formatCountdown(1)).toBe('00:00:01');
    expect(formatCountdown(0)).toBe('00:00:00');
  });

  it('formats preset labels concisely', () => {
    expect(formatPresetLabel(0)).toBe('Off');
    expect(formatPresetLabel(45)).toBe('45s');
    expect(formatPresetLabel(90)).toBe('1m 30s');
    expect(formatPresetLabel(120)).toBe('2m');
  });
});
