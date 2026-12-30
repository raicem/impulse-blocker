import ExtensionStatus from '../enums/extensionStatus';
import SettingTypes from '../enums/settings';
import { DEFAULT_PAUSE_DURATIONS } from '../utils/pauseDurations';

function loadBackgroundWithStorage(initialStorage) {
  let installedListener = null;
  const setCalls = [];

  global.browser = {
    storage: {
      local: {
        get: jest.fn(async (key) => {
          if (typeof key === 'string') {
            return { [key]: initialStorage[key] };
          }
          if (Array.isArray(key)) {
            return key.reduce((acc, k) => ({ ...acc, [k]: initialStorage[k] }), {});
          }
          return { ...initialStorage };
        }),
        set: jest.fn(async (values) => {
          setCalls.push(values);
          Object.assign(initialStorage, values);
        }),
      },
      onChanged: {
        addListener: jest.fn(),
        removeListener: jest.fn(),
      },
    },
    runtime: {
      onMessage: { addListener: jest.fn() },
      onInstalled: {
        addListener: jest.fn((listener) => {
          installedListener = listener;
        }),
      },
    },
    webRequest: {
      onBeforeRequest: {
        addListener: jest.fn(),
        removeListener: jest.fn(),
      },
    },
    browserAction: {
      setIcon: jest.fn(),
    },
    tabs: {
      query: jest.fn(async () => []),
      reload: jest.fn(),
      update: jest.fn(),
    },
  };

  jest.isolateModules(() => {
    // eslint-disable-next-line global-require
    require('../background');
  });

  return {
    runOnInstalled: async () => {
      installedListener();
      // Flush microtask queue for the independent storage.local.get().then() chains.
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
    setCalls,
  };
}

test('fresh install initializes sites, status, and default 2.0.0 settings with delay enabled', async () => {
  const storage = {};
  const { runOnInstalled } = loadBackgroundWithStorage(storage);

  await runOnInstalled();

  expect(storage.sites).toEqual([]);
  expect(storage.status).toBe(ExtensionStatus.ON);
  expect(storage.extensionSettings).toEqual([
    { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.PAUSE_DURATIONS, value: [...DEFAULT_PAUSE_DURATIONS] },
    { key: SettingTypes.DARK_MODE, value: SettingTypes.AUTO },
    { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.ON },
  ]);
});

test('upgrading from 1.5.0 migrates holdToConfirmPause=on to delayBeforeStopping=on and adds pauseDurations', async () => {
  const storage = {
    sites: [{ domain: 'example.com', includeSubdomains: true }],
    status: ExtensionStatus.ON,
    extensionSettings: [
      { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.OFF },
      { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
      { key: 'holdToConfirmPause', value: SettingTypes.ON },
    ],
  };
  const { runOnInstalled } = loadBackgroundWithStorage(storage);

  await runOnInstalled();

  expect(storage.extensionSettings).toEqual([
    { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.OFF },
    { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.PAUSE_DURATIONS, value: [...DEFAULT_PAUSE_DURATIONS] },
    { key: SettingTypes.DARK_MODE, value: SettingTypes.AUTO },
    { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.ON },
  ]);
});

test('upgrading from 1.5.0 migrates holdToConfirmPause=off to delayBeforeStopping=off', async () => {
  const storage = {
    sites: [],
    status: ExtensionStatus.ON,
    extensionSettings: [
      { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.ON },
      { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
      { key: 'holdToConfirmPause', value: SettingTypes.OFF },
    ],
  };
  const { runOnInstalled } = loadBackgroundWithStorage(storage);

  await runOnInstalled();

  expect(storage.extensionSettings).toEqual([
    { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.PAUSE_DURATIONS, value: [...DEFAULT_PAUSE_DURATIONS] },
    { key: SettingTypes.DARK_MODE, value: SettingTypes.AUTO },
    { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.OFF },
  ]);
});

test('upgrading from pre-1.4.0 without holdToConfirmPause defaults delayBeforeStopping to off', async () => {
  const storage = {
    sites: [],
    status: ExtensionStatus.ON,
    extensionSettings: [
      { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.ON },
      { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    ],
  };
  const { runOnInstalled } = loadBackgroundWithStorage(storage);

  await runOnInstalled();

  expect(storage.extensionSettings).toEqual([
    { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.PAUSE_DURATIONS, value: [...DEFAULT_PAUSE_DURATIONS] },
    { key: SettingTypes.DARK_MODE, value: SettingTypes.AUTO },
    { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.OFF },
  ]);
});

test('already migrated 2.0.0 settings with custom pause durations are left untouched', async () => {
  const customSettings = [
    { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.PAUSE_DURATIONS, value: [7, 45] },
    { key: SettingTypes.DARK_MODE, value: SettingTypes.ON },
    { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.ON },
  ];
  const storage = {
    sites: [],
    status: ExtensionStatus.ON,
    extensionSettings: [...customSettings],
  };
  const { runOnInstalled, setCalls } = loadBackgroundWithStorage(storage);

  await runOnInstalled();

  expect(storage.extensionSettings).toEqual(customSettings);
  expect(setCalls.some((call) => call.extensionSettings !== undefined)).toBe(false);
});
