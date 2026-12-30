import SettingTypes from '../../enums/settings';
import { applyDarkModeSetting, getDarkModeSetting } from '../theme';

test('getDarkModeSetting defaults to auto when missing or invalid', () => {
  expect(getDarkModeSetting()).toBe(SettingTypes.AUTO);
  expect(getDarkModeSetting([])).toBe(SettingTypes.AUTO);
  expect(getDarkModeSetting([{ key: SettingTypes.DARK_MODE, value: 'invalid' }])).toBe(SettingTypes.AUTO);
});

test('getDarkModeSetting returns stored auto, on, or off value', () => {
  expect(getDarkModeSetting([{ key: SettingTypes.DARK_MODE, value: SettingTypes.AUTO }])).toBe(SettingTypes.AUTO);
  expect(getDarkModeSetting([{ key: SettingTypes.DARK_MODE, value: SettingTypes.ON }])).toBe(SettingTypes.ON);
  expect(getDarkModeSetting([{ key: SettingTypes.DARK_MODE, value: SettingTypes.OFF }])).toBe(SettingTypes.OFF);
});

test('applyDarkModeSetting sets or clears data-theme on root element', () => {
  const root = { dataset: {} };

  applyDarkModeSetting(SettingTypes.ON, root);
  expect(root.dataset.theme).toBe('dark');

  applyDarkModeSetting(SettingTypes.OFF, root);
  expect(root.dataset.theme).toBe('light');

  applyDarkModeSetting(SettingTypes.AUTO, root);
  expect(root.dataset.theme).toBeUndefined();
});
