import SettingTypes from '../enums/settings';

export const DEFAULT_PAUSE_DURATIONS = Object.freeze([5, 10, 15, 30, 60, 180]);
export const MIN_PAUSE_DURATION_MINUTES = 1;
export const MAX_PAUSE_DURATION_MINUTES = 24 * 60;
export const MAX_PAUSE_DURATION_COUNT = 12;

export function formatPauseDuration(minutes) {
  const totalMinutes = Math.round(minutes);
  const hours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;

  if (hours === 0) {
    return `${remainingMinutes} ${remainingMinutes === 1 ? 'Minute' : 'Minutes'}`;
  }

  if (remainingMinutes === 0) {
    return `${hours} ${hours === 1 ? 'Hour' : 'Hours'}`;
  }

  return `${hours}h ${remainingMinutes}m`;
}

export function normalizePauseDurations(rawDurations) {
  if (!Array.isArray(rawDurations)) {
    return [...DEFAULT_PAUSE_DURATIONS];
  }

  const uniqueValid = new Set();

  rawDurations.forEach((value) => {
    if (
      typeof value === 'number'
      && Number.isInteger(value)
      && value >= MIN_PAUSE_DURATION_MINUTES
      && value <= MAX_PAUSE_DURATION_MINUTES
    ) {
      uniqueValid.add(value);
    }
  });

  if (uniqueValid.size === 0) {
    return [...DEFAULT_PAUSE_DURATIONS];
  }

  return Array.from(uniqueValid)
    .sort((a, b) => a - b)
    .slice(0, MAX_PAUSE_DURATION_COUNT);
}

export function getPauseDurationsFromSettings(extensionSettings = []) {
  if (!Array.isArray(extensionSettings)) {
    return [...DEFAULT_PAUSE_DURATIONS];
  }

  const setting = extensionSettings.find(
    (item) => item.key === SettingTypes.PAUSE_DURATIONS,
  );

  if (setting === undefined) {
    return [...DEFAULT_PAUSE_DURATIONS];
  }

  return normalizePauseDurations(setting.value);
}

export function getPauseOptionsFromSettings(extensionSettings = []) {
  return getPauseDurationsFromSettings(extensionSettings).map((minutes) => ({
    minutes,
    duration: minutes * 60,
    label: formatPauseDuration(minutes),
  }));
}

export function isDefaultPauseDurations(durations) {
  if (!Array.isArray(durations) || durations.length !== DEFAULT_PAUSE_DURATIONS.length) {
    return false;
  }

  return durations.every((value, index) => value === DEFAULT_PAUSE_DURATIONS[index]);
}
