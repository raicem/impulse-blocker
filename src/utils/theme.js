import SettingTypes from '../enums/settings';

const VALID_DARK_MODE_VALUES = new Set([
  SettingTypes.AUTO,
  SettingTypes.ON,
  SettingTypes.OFF,
]);

export function getDarkModeSetting(extensionSettings) {
  if (!Array.isArray(extensionSettings)) {
    return SettingTypes.AUTO;
  }

  const setting = extensionSettings.find(
    (item) => item.key === SettingTypes.DARK_MODE,
  );

  if (!setting || !VALID_DARK_MODE_VALUES.has(setting.value)) {
    return SettingTypes.AUTO;
  }

  return setting.value;
}

export function applyDarkModeSetting(darkMode, root = typeof document !== 'undefined' ? document.documentElement : null) {
  if (!root || !root.dataset) {
    return;
  }

  if (darkMode === SettingTypes.ON) {
    root.dataset.theme = 'dark';
    return;
  }

  if (darkMode === SettingTypes.OFF) {
    root.dataset.theme = 'light';
    return;
  }

  delete root.dataset.theme;
}
