let settingsUpdateQueue = Promise.resolve();

const StorageHandler = {
  getStatus: () => browser.storage.local.get('status'),

  setStatus: (status) => browser.storage.local.set({
    status,
  }),

  getSettings: () => browser.storage.local.get('extensionSettings'),

  getBlockedWebsites: () => browser.storage.local.get('sites'),

  setBlockedWebsites: (sites) => browser.storage.local.set({
    sites,
  }),

  setPausedUntil: (datetime) => browser.storage.local.set({
    pausedUntil: datetime.toISOString(),
  }),

  getPausedUntil: () => browser.storage.local.get('pausedUntil'),

  getBypassAttemptCount: () => browser.storage.local.get(['bypassAttemptCount', 'bypassAttemptCountDate']),

  setBypassAttemptCount: (count, date) => browser.storage.local.set({
    bypassAttemptCount: count,
    bypassAttemptCountDate: date,
  }),

  updateSetting: (key, value) => {
    const update = settingsUpdateQueue.then(() => StorageHandler.getSettings().then((storage) => {
      const currentSettings = Array.isArray(storage.extensionSettings)
        ? storage.extensionSettings
        : [];
      const updatedSettings = currentSettings.filter(
        (setting) => setting.key !== key,
      );
      updatedSettings.push({ key, value });

      return Promise.resolve(browser.storage.local.set({
        extensionSettings: updatedSettings,
      })).then(() => updatedSettings);
    }));

    settingsUpdateQueue = update.catch(() => {});

    return update;
  },
};

export default StorageHandler;
