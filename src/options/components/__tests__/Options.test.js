import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import ExtensionStatusTypes from '../../../enums/extensionStatus';
import MessageTypes from '../../../enums/messages';
import SettingTypes from '../../../enums/settings';
import WaitCountdown from '../../../components/WaitCountdown';
import { MIN_WAIT_DURATION_MS } from '../../../utils/waitDuration';
import Options from '../Options';

const storageListeners = new Set();

global.browser = {
  runtime: {
    sendMessage: jest.fn(),
    getManifest: () => ({ version: '2.0.0' }),
  },
  storage: {
    onChanged: {
      addListener: jest.fn((listener) => {
        storageListeners.add(listener);
      }),
      removeListener: jest.fn((listener) => {
        storageListeners.delete(listener);
      }),
    },
  },
};

function emitStorageChange(changes, areaName = 'local') {
  storageListeners.forEach((listener) => listener(changes, areaName));
}

function createMessageHandler({
  sites = [{ domain: 'example.com', includeSubdomains: true }],
  extensionStatus = ExtensionStatusTypes.ON,
  pausedUntil = null,
  bypassAttemptCount = 0,
  extensionSettings = [
    { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.ON },
  ],
} = {}) {
  let currentSites = sites;
  let currentStatus = extensionStatus;
  let currentAttempts = bypassAttemptCount;
  let currentSettings = extensionSettings;

  return async (message) => {
    switch (message.type) {
      case MessageTypes.GET_BLOCKED_SITES_LIST:
        return currentSites;
      case MessageTypes.GET_EXTENSION_STATUS:
        return {
          extensionStatus: currentStatus,
          pausedUntil,
          bypassAttemptCount: currentAttempts,
          extensionSettings: currentSettings,
        };
      case MessageTypes.RECORD_BYPASS_ATTEMPT:
        currentAttempts += 1;
        return currentAttempts;
      case MessageTypes.UPDATE_EXTENSION_STATUS:
        currentStatus = message.parameter;
        return true;
      case MessageTypes.START_ALLOWING_DOMAIN:
        currentSites = currentSites.filter((s) => s.domain !== message.domain);
        return true;
      case MessageTypes.START_BLOCKING_DOMAIN:
        currentSites = [...currentSites, { domain: message.domain, includeSubdomains: true }];
        return message.domain;
      case MessageTypes.UPDATE_SUBDOMAIN_BLOCKING:
        currentSites = currentSites.map((s) => (
          s.domain === message.domain ? { ...s, includeSubdomains: message.includeSubdomains } : s
        ));
        return currentSites;
      case MessageTypes.UPDATE_EXTENSION_SETTING:
        currentSettings = [
          ...currentSettings.filter((s) => s.key !== message.key),
          { key: message.key, value: message.value },
        ];
        return currentSettings;
      default:
        return null;
    }
  };
}

async function renderOptions(options = {}) {
  global.browser.runtime.sendMessage.mockImplementation(createMessageHandler(options));
  let renderer;
  await act(async () => {
    renderer = TestRenderer.create(<Options />);
  });
  return renderer;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-08-31T12:00:00.000Z'));
  global.browser.runtime.sendMessage.mockReset();
  storageListeners.clear();
  global.browser.storage.onChanged.addListener.mockClear();
  global.browser.storage.onChanged.removeListener.mockClear();
});

afterEach(() => {
  jest.useRealTimers();
});

test('turning blocker off waits before stopping and canceling does not increase the duration', async () => {
  const renderer = await renderOptions();

  const turnOffButton = renderer.root.findAllByType('button')
    .find((btn) => btn.children.join('') === 'Turn blocker off');

  await act(async () => {
    turnOffButton.props.onClick();
  });

  expect(renderer.root.findByType(WaitCountdown).props.label).toBe('Turning blocker off');
  expect(renderer.root.findByType(WaitCountdown).props.waitDuration).toBe(3000);
  expect(renderer.root.findByType(WaitCountdown).props.requireFocus).toBe(true);
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: MessageTypes.UPDATE_EXTENSION_STATUS }),
  );

  const cancelButton = renderer.root.findByType(WaitCountdown).findByType('button');
  await act(async () => {
    cancelButton.props.onClick();
  });

  expect(renderer.root.findAllByType(WaitCountdown).length).toBe(0);
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith({
    type: MessageTypes.RECORD_BYPASS_ATTEMPT,
  });

  await act(async () => {
    turnOffButton.props.onClick();
  });

  expect(renderer.root.findByType(WaitCountdown).props.waitDuration).toBe(3000);

  await act(async () => {
    jest.advanceTimersByTime(MIN_WAIT_DURATION_MS);
  });

  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.RECORD_BYPASS_ATTEMPT,
  });
  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.UPDATE_EXTENSION_STATUS,
    parameter: ExtensionStatusTypes.OFF,
  });
  expect(renderer.root.findAllByType(WaitCountdown).length).toBe(0);

  renderer.unmount();
});

test('deleting a blocked site waits before removing it', async () => {
  const renderer = await renderOptions();

  const deleteButton = renderer.root.findAllByType('button')
    .find((btn) => btn.children.join('') === 'Remove');

  await act(async () => {
    deleteButton.props.onClick();
  });

  expect(renderer.root.findByType(WaitCountdown).props.label).toBe('Removing example.com');
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: MessageTypes.START_ALLOWING_DOMAIN }),
  );

  await act(async () => {
    jest.advanceTimersByTime(MIN_WAIT_DURATION_MS);
  });

  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.START_ALLOWING_DOMAIN,
    domain: 'example.com',
  });

  renderer.unmount();
});

test('unchecking subdomain blocking waits while checking it executes immediately', async () => {
  const renderer = await renderOptions({
    sites: [{ domain: 'example.com', includeSubdomains: true }],
  });

  const scopeCheckbox = renderer.root.findByProps({
    'aria-label': 'Include subdomains for example.com',
  });

  await act(async () => {
    scopeCheckbox.props.onChange({ target: { checked: false } });
  });

  expect(renderer.root.findByType(WaitCountdown).props.label).toBe('Allowing subdomains of example.com');
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: MessageTypes.UPDATE_SUBDOMAIN_BLOCKING }),
  );

  await act(async () => {
    jest.advanceTimersByTime(MIN_WAIT_DURATION_MS);
  });

  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.UPDATE_SUBDOMAIN_BLOCKING,
    domain: 'example.com',
    includeSubdomains: false,
  });

  const updatedCheckbox = renderer.root.findByProps({
    'aria-label': 'Include subdomains for example.com',
  });
  await act(async () => {
    updatedCheckbox.props.onChange({ target: { checked: true } });
  });

  expect(renderer.root.findAllByType(WaitCountdown).length).toBe(0);
  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.UPDATE_SUBDOMAIN_BLOCKING,
    domain: 'example.com',
    includeSubdomains: true,
  });

  renderer.unmount();
});

test('disabling the wait setting itself requires waiting while active', async () => {
  const renderer = await renderOptions();

  const delayCheckbox = renderer.root.findByProps({ id: 'delayBeforeStopping' });

  await act(async () => {
    delayCheckbox.props.onChange({ preventDefault: jest.fn() });
  });

  expect(renderer.root.findByType(WaitCountdown).props.label).toBe('Disabling wait before stopping');
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: MessageTypes.UPDATE_EXTENSION_SETTING }),
  );

  await act(async () => {
    jest.advanceTimersByTime(MIN_WAIT_DURATION_MS);
  });

  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.UPDATE_EXTENSION_SETTING,
    key: SettingTypes.DELAY_BEFORE_STOPPING,
    value: SettingTypes.OFF,
  });

  // Once disabled, turning the blocker off happens immediately.
  const turnOffButton = renderer.root.findAllByType('button')
    .find((btn) => btn.children.join('') === 'Turn blocker off');
  await act(async () => {
    turnOffButton.props.onClick();
  });

  expect(renderer.root.findAllByType(WaitCountdown).length).toBe(0);
  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.UPDATE_EXTENSION_STATUS,
    parameter: ExtensionStatusTypes.OFF,
  });

  renderer.unmount();
});

test('customizing pause durations persists the updated list and hides editor when pause buttons are disabled', async () => {
  const renderer = await renderOptions();

  const addToggle = renderer.root.findByProps({ className: 'pause-durations__add-toggle' });
  await act(async () => {
    addToggle.props.onClick();
  });

  const input = renderer.root.findByProps({ id: 'pauseDurationAmount' });
  const durationForm = renderer.root.findByProps({ className: 'pause-durations__form' });

  await act(async () => {
    input.props.onChange({ target: { value: '20' } });
  });
  await act(async () => {
    durationForm.props.onSubmit({ preventDefault: jest.fn() });
  });

  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.UPDATE_EXTENSION_SETTING,
    key: SettingTypes.PAUSE_DURATIONS,
    value: [5, 10, 15, 20, 30, 60, 180],
  });

  const pauseCheckbox = renderer.root.findByProps({ id: 'pauseButtons' });
  await act(async () => {
    pauseCheckbox.props.onChange({ preventDefault: jest.fn() });
  });

  expect(renderer.root.findAllByProps({ className: 'pause-durations' }).length).toBe(0);

  renderer.unmount();
});

test('syncs status, bypass count, settings, and sites when storage changes from another view', async () => {
  let currentStatus = ExtensionStatusTypes.OFF;
  let currentAttempts = 0;
  let currentSites = [{ domain: 'example.com', includeSubdomains: true }];

  global.browser.runtime.sendMessage.mockImplementation(async (message) => {
    switch (message.type) {
      case MessageTypes.GET_BLOCKED_SITES_LIST:
        return currentSites;
      case MessageTypes.GET_EXTENSION_STATUS:
        return {
          extensionStatus: currentStatus,
          pausedUntil: null,
          bypassAttemptCount: currentAttempts,
          extensionSettings: [
            { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.ON },
            { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
            { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.ON },
          ],
        };
      default:
        return null;
    }
  });

  let renderer;
  await act(async () => {
    renderer = TestRenderer.create(<Options />);
  });

  // Simulate turning the blocker on, escalating bypass attempts, and adding a site in the popup.
  currentStatus = ExtensionStatusTypes.ON;
  currentAttempts = 2;
  currentSites = [
    { domain: 'example.com', includeSubdomains: true },
    { domain: 'news.com', includeSubdomains: true },
  ];

  await act(async () => {
    emitStorageChange({
      status: { oldValue: ExtensionStatusTypes.OFF, newValue: ExtensionStatusTypes.ON },
      bypassAttemptCount: { oldValue: 0, newValue: 2 },
      sites: { oldValue: [], newValue: currentSites },
    });
  });

  // Synced sites appear in the list.
  expect(
    renderer.root.findAllByProps({ className: 'blocklist__domain' }).map((n) => n.children.join('')),
  ).toEqual(['example.com', 'news.com']);

  // Deleting a site now enforces the delay with the synced escalated wait duration (10s for 2 attempts).
  const deleteButtons = renderer.root.findAllByType('button')
    .filter((btn) => btn.children.join('') === 'Remove');
  await act(async () => {
    deleteButtons[0].props.onClick();
  });

  expect(renderer.root.findByType(WaitCountdown).props.waitDuration).toBe(10000);

  // Non-local storage changes are ignored.
  const callsBeforeSyncArea = global.browser.runtime.sendMessage.mock.calls.length;
  await act(async () => {
    emitStorageChange({ status: { newValue: ExtensionStatusTypes.OFF } }, 'sync');
  });
  expect(global.browser.runtime.sendMessage.mock.calls.length).toBe(callsBeforeSyncArea);

  renderer.unmount();
  expect(global.browser.storage.onChanged.removeListener).toHaveBeenCalledTimes(1);
  expect(storageListeners.size).toBe(0);
});

test('rapid pause duration removals do not restore previously removed chips while saves are in flight', async () => {
  const pendingResolvers = [];
  let currentSettings = [
    { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.PAUSE_DURATIONS, value: [5, 10, 15] },
    { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.OFF },
  ];

  global.browser.runtime.sendMessage.mockImplementation((message) => {
    switch (message.type) {
      case MessageTypes.GET_BLOCKED_SITES_LIST:
        return Promise.resolve([]);
      case MessageTypes.GET_EXTENSION_STATUS:
        return Promise.resolve({
          extensionStatus: ExtensionStatusTypes.ON,
          pausedUntil: null,
          bypassAttemptCount: 0,
          extensionSettings: currentSettings,
        });
      case MessageTypes.UPDATE_EXTENSION_SETTING:
        return new Promise((resolve) => {
          pendingResolvers.push(() => {
            currentSettings = [
              ...currentSettings.filter((s) => s.key !== message.key),
              { key: message.key, value: message.value },
            ];
            resolve(currentSettings);
          });
        });
      default:
        return Promise.resolve(null);
    }
  });

  let renderer;
  await act(async () => {
    renderer = TestRenderer.create(<Options />);
  });

  // Remove 5 Minutes, then immediately remove 10 Minutes before the first save resolves.
  const removeFive = renderer.root.findByProps({ 'aria-label': 'Remove 5 Minutes' });
  await act(async () => {
    removeFive.props.onClick();
  });

  const removeTen = renderer.root.findByProps({ 'aria-label': 'Remove 10 Minutes' });
  await act(async () => {
    removeTen.props.onClick();
  });

  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.UPDATE_EXTENSION_SETTING,
    key: SettingTypes.PAUSE_DURATIONS,
    value: [10, 15],
  });
  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.UPDATE_EXTENSION_SETTING,
    key: SettingTypes.PAUSE_DURATIONS,
    value: [15],
  });

  // Resolving the first in-flight save must not revert the UI back to [10, 15].
  await act(async () => {
    pendingResolvers[0]();
  });
  expect(
    renderer.root.findAllByProps({ className: 'pause-durations__chip-label' })
      .map((n) => n.children.join('')),
  ).toEqual(['15 Minutes']);

  await act(async () => {
    pendingResolvers[1]();
  });
  expect(
    renderer.root.findAllByProps({ className: 'pause-durations__chip-label' })
      .map((n) => n.children.join('')),
  ).toEqual(['15 Minutes']);

  renderer.unmount();
});

test('ignores new actions while a wait countdown is pending and uses a fresh key per countdown', async () => {
  const renderer = await renderOptions({
    sites: [{ domain: 'example.com', includeSubdomains: true }],
    bypassAttemptCount: 2,
  });

  const deleteButton = renderer.root.findAllByType('button')
    .find((btn) => btn.children.join('') === 'Remove');
  const turnOffButton = renderer.root.findAllByType('button')
    .find((btn) => btn.children.join('') === 'Turn blocker off');
  const onOffCheckbox = renderer.root.findByProps({ id: 'onOffButton' });
  const addForm = renderer.root.findByProps({ className: 'blocklist__form' });

  await act(async () => {
    deleteButton.props.onClick();
  });

  const firstCountdown = renderer.root.findByType(WaitCountdown);
  expect(firstCountdown.props.label).toBe('Removing example.com');
  expect(firstCountdown.props.waitDuration).toBe(10000);
  const firstKey = firstCountdown.instance.props.label;
  expect(firstKey).toBe('Removing example.com');

  await act(async () => {
    jest.advanceTimersByTime(3000);
  });

  // Triggering other actions while the modal is open must be ignored.
  await act(async () => {
    turnOffButton.props.onClick();
    onOffCheckbox.props.onChange({ preventDefault: jest.fn() });
    addForm.props.onSubmit({ preventDefault: jest.fn() });
  });

  expect(renderer.root.findByType(WaitCountdown).props.label).toBe('Removing example.com');
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: MessageTypes.UPDATE_EXTENSION_STATUS }),
  );
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: MessageTypes.UPDATE_EXTENSION_SETTING }),
  );
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: MessageTypes.START_BLOCKING_DOMAIN }),
  );

  // Cancel and start another action: it gets a fresh WaitCountdown instance starting at full duration.
  const firstInstance = renderer.root.findByType(WaitCountdown).instance;
  await act(async () => {
    renderer.root.findByType(WaitCountdown).findByType('button').props.onClick();
  });

  await act(async () => {
    turnOffButton.props.onClick();
  });

  const secondCountdown = renderer.root.findByType(WaitCountdown);
  expect(secondCountdown.props.label).toBe('Turning blocker off');
  expect(secondCountdown.instance).not.toBe(firstInstance);
  expect(secondCountdown.findByProps({ className: 'wait-section__label' }).children.join(''))
    .toBe('Turning blocker off in 10s...');

  renderer.unmount();
});

test('wait modal moves focus to cancel button, handles Escape/Tab, and restores focus on close', async () => {
  const cancelFocus = jest.fn();
  const triggerFocus = jest.fn();
  const listeners = {};
  const previousDocument = global.document;

  const mockCancelButton = { focus: cancelFocus };
  const mockTrigger = { focus: triggerFocus, isConnected: true };
  const mockModal = {
    querySelectorAll: jest.fn(() => [mockCancelButton]),
    contains: jest.fn((el) => el === mockCancelButton),
  };

  global.document = {
    documentElement: { dataset: {} },
    activeElement: mockTrigger,
    addEventListener: jest.fn((type, handler) => {
      listeners[type] = handler;
    }),
    removeEventListener: jest.fn((type, handler) => {
      if (listeners[type] === handler) {
        delete listeners[type];
      }
    }),
  };

  try {
    global.browser.runtime.sendMessage.mockImplementation(createMessageHandler());
    let renderer;
    await act(async () => {
      renderer = TestRenderer.create(<Options />, {
        createNodeMock: (element) => {
          if (element.type === 'div' && element.props.className === 'wait-modal') {
            return mockModal;
          }
          if (element.type === 'button' && element.props.children === 'Cancel') {
            return mockCancelButton;
          }
          return null;
        },
      });
    });

    const turnOffButton = renderer.root.findAllByType('button')
      .find((btn) => btn.children.join('') === 'Turn blocker off');

    await act(async () => {
      turnOffButton.props.onClick();
    });

    expect(cancelFocus).toHaveBeenCalledTimes(1);
    expect(listeners.keydown).toBeDefined();

    // Tab stays trapped on the Cancel button.
    global.document.activeElement = mockCancelButton;
    const tabEvent = { key: 'Tab', shiftKey: false, preventDefault: jest.fn() };
    await act(async () => {
      listeners.keydown(tabEvent);
    });
    expect(tabEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(cancelFocus).toHaveBeenCalledTimes(2);

    // Escape cancels the pending action and restores focus to the trigger.
    const escapeEvent = { key: 'Escape', preventDefault: jest.fn() };
    await act(async () => {
      listeners.keydown(escapeEvent);
    });
    expect(escapeEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(renderer.root.findAllByType(WaitCountdown).length).toBe(0);
    expect(triggerFocus).toHaveBeenCalledTimes(1);
    expect(listeners.keydown).toBeUndefined();

    renderer.unmount();
  } finally {
    global.document = previousDocument;
  }
});

test('shows an error alert when adding an invalid domain is rejected', async () => {
  const baseHandler = createMessageHandler();
  global.browser.runtime.sendMessage.mockImplementation((message) => {
    if (message.type === MessageTypes.START_BLOCKING_DOMAIN) {
      return Promise.reject(new Error('Unsupported wildcard domain'));
    }
    return baseHandler(message);
  });

  let renderer;
  await act(async () => {
    renderer = TestRenderer.create(<Options />);
  });

  const input = renderer.root.findByProps({ id: 'site' });
  const form = renderer.root.findByProps({ className: 'blocklist__form' });

  await act(async () => {
    input.props.onChange({ target: { value: 'reddit.*' } });
  });
  await act(async () => {
    form.props.onSubmit({ preventDefault: jest.fn() });
  });

  expect(renderer.root.findByProps({ role: 'alert' }).children.join(''))
    .toBe('Please enter a valid domain (e.g. instagram.com).');
  expect(renderer.root.findByProps({ id: 'site' }).props.value).toBe('reddit.*');

  renderer.unmount();
});

test('theme setting switches between system, light, and dark and updates root data-theme', async () => {
  const previousDocument = global.document;
  global.document = {
    documentElement: { dataset: {} },
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  };

  try {
    const renderer = await renderOptions();

    const findThemeButton = (label) => renderer.root
      .findByProps({ 'aria-labelledby': 'themeLabel' })
      .findAllByType('button')
      .find((btn) => btn.children.join('') === label);

    expect(findThemeButton('System').props['aria-pressed']).toBe(true);
    expect(global.document.documentElement.dataset.theme).toBeUndefined();

    await act(async () => {
      findThemeButton('Dark').props.onClick();
    });

    expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageTypes.UPDATE_EXTENSION_SETTING,
      key: SettingTypes.DARK_MODE,
      value: SettingTypes.ON,
    });
    expect(findThemeButton('Dark').props['aria-pressed']).toBe(true);
    expect(global.document.documentElement.dataset.theme).toBe('dark');

    await act(async () => {
      findThemeButton('Light').props.onClick();
    });

    expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
      type: MessageTypes.UPDATE_EXTENSION_SETTING,
      key: SettingTypes.DARK_MODE,
      value: SettingTypes.OFF,
    });
    expect(findThemeButton('Light').props['aria-pressed']).toBe(true);
    expect(global.document.documentElement.dataset.theme).toBe('light');

    await act(async () => {
      findThemeButton('System').props.onClick();
    });

    expect(global.document.documentElement.dataset.theme).toBeUndefined();

    renderer.unmount();
  } finally {
    global.document = previousDocument;
  }
});
