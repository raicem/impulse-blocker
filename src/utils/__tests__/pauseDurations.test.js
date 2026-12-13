import SettingTypes from '../../enums/settings';
import {
  DEFAULT_PAUSE_DURATIONS,
  MAX_PAUSE_DURATION_COUNT,
  formatPauseDuration,
  getPauseDurationsFromSettings,
  getPauseOptionsFromSettings,
  isDefaultPauseDurations,
  normalizePauseDurations,
} from '../pauseDurations';

test('formatPauseDuration formats minutes, hours, and mixed durations', () => {
  expect(formatPauseDuration(1)).toBe('1 Minute');
  expect(formatPauseDuration(5)).toBe('5 Minutes');
  expect(formatPauseDuration(45)).toBe('45 Minutes');
  expect(formatPauseDuration(60)).toBe('1 Hour');
  expect(formatPauseDuration(90)).toBe('1h 30m');
  expect(formatPauseDuration(180)).toBe('3 Hours');
  expect(formatPauseDuration(1440)).toBe('24 Hours');
});

test('normalizePauseDurations deduplicates, sorts, filters invalid entries, and caps count', () => {
  expect(normalizePauseDurations([30, 5, 30, 15])).toEqual([5, 15, 30]);
  expect(normalizePauseDurations([0, -5, 1.5, '10', 1441, 20])).toEqual([20]);
  expect(normalizePauseDurations([])).toEqual([...DEFAULT_PAUSE_DURATIONS]);
  expect(normalizePauseDurations(null)).toEqual([...DEFAULT_PAUSE_DURATIONS]);

  const tooMany = Array.from({ length: MAX_PAUSE_DURATION_COUNT + 5 }, (_, i) => i + 1);
  expect(normalizePauseDurations(tooMany).length).toBe(MAX_PAUSE_DURATION_COUNT);
});

test('getPauseDurationsFromSettings falls back to defaults when missing', () => {
  expect(getPauseDurationsFromSettings([])).toEqual([...DEFAULT_PAUSE_DURATIONS]);
  expect(getPauseDurationsFromSettings([
    { key: SettingTypes.PAUSE_DURATIONS, value: [7] },
  ])).toEqual([7]);
});

test('getPauseOptionsFromSettings returns seconds and formatted labels', () => {
  expect(getPauseOptionsFromSettings([
    { key: SettingTypes.PAUSE_DURATIONS, value: [1, 90] },
  ])).toEqual([
    { minutes: 1, duration: 60, label: '1 Minute' },
    { minutes: 90, duration: 5400, label: '1h 30m' },
  ]);
});

test('isDefaultPauseDurations identifies default list accurately', () => {
  expect(isDefaultPauseDurations([5, 10, 15, 30, 60, 180])).toBe(true);
  expect(isDefaultPauseDurations([5, 10, 15])).toBe(false);
  expect(isDefaultPauseDurations([5, 10, 15, 30, 60, 120])).toBe(false);
});
