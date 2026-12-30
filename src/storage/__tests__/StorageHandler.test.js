import storageHandler from '../StorageHandler';

global.browser = {
  storage: {
    local: {
      get: jest.fn(),
      set: jest.fn(),
    },
  },
};

beforeEach(() => {
  global.browser.storage.local.get.mockClear();
  global.browser.storage.local.set.mockClear();
});

test('it can update extension settings', () => {
  const extensionSettings = [{ key: 'key1', value: 'value1' }];

  global.browser.storage.local.get = jest.fn().mockResolvedValue({ extensionSettings });

  return storageHandler.updateSetting('key2', 'value2').then((newSettings) => {
    const expectedNewSettings = [{ key: 'key1', value: 'value1' }, { key: 'key2', value: 'value2' }];
    expect(newSettings).toStrictEqual(expectedNewSettings);

    expect(global.browser.storage.local.set).toHaveBeenCalledTimes(1);
  });
});

test('updateSetting awaits storage persistence and serializes concurrent writes', async () => {
  let storedSettings = [{ key: 'key1', value: 'value1' }];
  let resolveFirstSet;

  global.browser.storage.local.get = jest.fn(async () => ({
    extensionSettings: storedSettings,
  }));

  global.browser.storage.local.set = jest.fn(({ extensionSettings }) => {
    if (!resolveFirstSet) {
      return new Promise((resolve) => {
        resolveFirstSet = () => {
          storedSettings = extensionSettings;
          resolve();
        };
      });
    }
    storedSettings = extensionSettings;
    return Promise.resolve();
  });

  let firstResolved = false;
  const firstUpdate = storageHandler.updateSetting('key2', 'value2').then((result) => {
    firstResolved = true;
    return result;
  });
  const secondUpdate = storageHandler.updateSetting('key3', 'value3');

  // Let get() resolve and enter the first set()
  await Promise.resolve();
  await Promise.resolve();

  expect(firstResolved).toBe(false);
  expect(global.browser.storage.local.set).toHaveBeenCalledTimes(1);

  resolveFirstSet();
  const [firstResult, secondResult] = await Promise.all([firstUpdate, secondUpdate]);

  expect(firstResult).toStrictEqual([
    { key: 'key1', value: 'value1' },
    { key: 'key2', value: 'value2' },
  ]);
  expect(secondResult).toStrictEqual([
    { key: 'key1', value: 'value1' },
    { key: 'key2', value: 'value2' },
    { key: 'key3', value: 'value3' },
  ]);
  expect(storedSettings).toStrictEqual(secondResult);
});

test('it can read the daily bypass attempt count', () => {
  global.browser.storage.local.get = jest.fn().mockResolvedValue({
    bypassAttemptCount: 2,
    bypassAttemptCountDate: '2026-08-16',
  });

  return storageHandler.getBypassAttemptCount().then((result) => {
    expect(result).toStrictEqual({
      bypassAttemptCount: 2,
      bypassAttemptCountDate: '2026-08-16',
    });
    expect(global.browser.storage.local.get).toHaveBeenCalledWith([
      'bypassAttemptCount',
      'bypassAttemptCountDate',
    ]);
  });
});

test('it can store the daily bypass attempt count', () => {
  global.browser.storage.local.set = jest.fn().mockResolvedValue(true);

  return storageHandler.setBypassAttemptCount(2, '2026-08-16').then(() => {
    expect(global.browser.storage.local.set).toHaveBeenCalledWith({
      bypassAttemptCount: 2,
      bypassAttemptCountDate: '2026-08-16',
    });
  });
});
