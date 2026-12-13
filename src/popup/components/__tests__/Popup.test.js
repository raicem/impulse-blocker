import dayjs from 'dayjs';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import ExtensionStatusTypes from '../../../enums/extensionStatus';
import MessageTypes from '../../../enums/messages';
import SettingTypes from '../../../enums/settings';
import Popup from '../Popup';
import WaitCountdown from '../../../components/WaitCountdown';
import { MIN_WAIT_DURATION_MS } from '../../../utils/waitDuration';

jest.mock('../../cogs.svg', () => 'cogs.svg', { virtual: true });

global.browser = {
  runtime: {
    sendMessage: jest.fn(),
    openOptionsPage: jest.fn(),
  },
};
global.window = {
  close: jest.fn(),
};

function createMessageHandler({
  extensionStatus = ExtensionStatusTypes.ON,
  pausedUntil = null,
  bypassAttemptCount = 0,
  extensionSettings = [
    { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.ON },
    { key: SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
  ],
  domain = 'example.com',
  matchingDomains = [],
} = {}) {
  let currentStatus = extensionStatus;
  let currentAttempts = bypassAttemptCount;
  let currentMatching = matchingDomains;

  return async (message) => {
    switch (message.type) {
      case MessageTypes.GET_EXTENSION_STATUS:
        return {
          extensionStatus: currentStatus,
          pausedUntil,
          bypassAttemptCount: currentAttempts,
          extensionSettings,
        };
      case MessageTypes.GET_CURRENT_DOMAIN:
        return domain;
      case MessageTypes.GET_MATCHING_BLOCKED_DOMAINS:
        return currentMatching;
      case MessageTypes.RECORD_BYPASS_ATTEMPT:
        currentAttempts += 1;
        return currentAttempts;
      case MessageTypes.PAUSE_BLOCKER:
        currentStatus = ExtensionStatusTypes.PAUSED;
        return true;
      case MessageTypes.UPDATE_EXTENSION_STATUS:
        currentStatus = message.parameter;
        return true;
      case MessageTypes.START_ALLOWING_DOMAIN:
        currentMatching = [];
        return true;
      case MessageTypes.START_BLOCKING_DOMAIN:
        currentMatching = [domain];
        return domain;
      default:
        return null;
    }
  };
}

async function renderPopup(options = {}) {
  global.browser.runtime.sendMessage.mockImplementation(createMessageHandler(options));
  let renderer;
  await act(async () => {
    renderer = TestRenderer.create(<Popup />);
  });
  return renderer;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-08-31T12:00:00.000Z'));
  global.browser.runtime.sendMessage.mockReset();
  global.browser.runtime.openOptionsPage.mockReset();
  global.window.close.mockReset();
});

afterEach(() => {
  jest.useRealTimers();
});

test('clicking a pause button waits before pausing and hides options during the wait', async () => {
  const renderer = await renderPopup();

  const pauseButton = renderer.root.findAllByType('button')
    .find((btn) => btn.children.join('') === '5 Minutes');

  await act(async () => {
    pauseButton.props.onClick();
  });

  const countdown = renderer.root.findByType(WaitCountdown);
  expect(countdown.props.label).toBe('Pausing for 5 Minutes');
  expect(countdown.props.waitDuration).toBe(MIN_WAIT_DURATION_MS);
  expect(renderer.root.findAllByProps({ className: 'header__options' }).length).toBe(0);
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith({
    type: MessageTypes.RECORD_BYPASS_ATTEMPT,
  });
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: MessageTypes.PAUSE_BLOCKER }),
  );

  await act(async () => {
    jest.advanceTimersByTime(MIN_WAIT_DURATION_MS);
  });

  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.RECORD_BYPASS_ATTEMPT,
  });
  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.PAUSE_BLOCKER,
    duration: 5 * 60,
  });
  expect(renderer.root.findAllByType(WaitCountdown).length).toBe(0);

  renderer.unmount();
});

test('canceling a wait aborts the action without increasing the wait duration', async () => {
  const renderer = await renderPopup({ bypassAttemptCount: 0 });

  const offRadio = renderer.root.findByProps({ id: 'off' });

  await act(async () => {
    offRadio.props.onChange();
  });

  expect(renderer.root.findByType(WaitCountdown).props.waitDuration).toBe(3000);

  const cancelButton = renderer.root.findByProps({ className: 'button button--cancel-wait' });
  await act(async () => {
    cancelButton.props.onClick();
  });

  expect(renderer.root.findAllByType(WaitCountdown).length).toBe(0);
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith({
    type: MessageTypes.RECORD_BYPASS_ATTEMPT,
  });
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: MessageTypes.UPDATE_EXTENSION_STATUS }),
  );

  const offRadioAgain = renderer.root.findByProps({ id: 'off' });
  await act(async () => {
    offRadioAgain.props.onChange();
  });

  expect(renderer.root.findByType(WaitCountdown).props.waitDuration).toBe(3000);

  await act(async () => {
    jest.advanceTimersByTime(MIN_WAIT_DURATION_MS);
  });

  const onRadio = renderer.root.findByProps({ id: 'on' });
  await act(async () => {
    onRadio.props.onChange();
  });

  const offRadioThirdTime = renderer.root.findByProps({ id: 'off' });
  await act(async () => {
    offRadioThirdTime.props.onChange();
  });

  expect(renderer.root.findByType(WaitCountdown).props.waitDuration).toBe(5000);

  renderer.unmount();
});

test('clicking Allow on a blocked site waits before unblocking', async () => {
  const renderer = await renderPopup({
    domain: 'example.com',
    matchingDomains: ['example.com'],
  });

  const allowButton = renderer.root.findByProps({ className: 'button button-remove' });

  await act(async () => {
    allowButton.props.onClick();
  });

  expect(renderer.root.findByType(WaitCountdown).props.label).toBe('Allowing example.com');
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

test('clicking Block on an unblocked site executes immediately without waiting', async () => {
  const renderer = await renderPopup({
    domain: 'distraction.com',
    matchingDomains: [],
  });

  const blockButton = renderer.root.findByProps({ className: 'button button-add' });

  await act(async () => {
    blockButton.props.onClick();
  });

  expect(renderer.root.findAllByType(WaitCountdown).length).toBe(0);
  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.START_BLOCKING_DOMAIN,
    domain: 'distraction.com',
  });

  renderer.unmount();
});

test('clicking the options icon opens settings immediately without waiting or recording an attempt', async () => {
  const renderer = await renderPopup();

  const optionsLink = renderer.root.findByProps({ className: 'header__options' });

  await act(async () => {
    optionsLink.props.onClick({ preventDefault: jest.fn() });
  });

  expect(renderer.root.findAllByType(WaitCountdown).length).toBe(0);
  expect(global.browser.runtime.openOptionsPage).toHaveBeenCalledTimes(1);
  expect(global.browser.runtime.sendMessage).not.toHaveBeenCalledWith({
    type: MessageTypes.RECORD_BYPASS_ATTEMPT,
  });

  renderer.unmount();
});

test('actions execute immediately when delay setting is off or blocker is off', async () => {
  const offSettingRenderer = await renderPopup({
    extensionSettings: [
      { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.OFF },
      { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
    ],
  });

  const pauseButton = offSettingRenderer.root.findAllByType('button')
    .find((btn) => btn.children.join('') === '5 Minutes');

  await act(async () => {
    pauseButton.props.onClick();
  });

  expect(offSettingRenderer.root.findAllByType(WaitCountdown).length).toBe(0);
  expect(global.browser.runtime.sendMessage).toHaveBeenCalledWith({
    type: MessageTypes.PAUSE_BLOCKER,
    duration: 5 * 60,
  });
  offSettingRenderer.unmount();

  const offBlockerRenderer = await renderPopup({
    extensionStatus: ExtensionStatusTypes.OFF,
  });

  const optionsLink = offBlockerRenderer.root.findByProps({ className: 'header__options' });
  await act(async () => {
    optionsLink.props.onClick({ preventDefault: jest.fn() });
  });

  expect(offBlockerRenderer.root.findAllByType(WaitCountdown).length).toBe(0);
  expect(global.browser.runtime.openOptionsPage).toHaveBeenCalledTimes(1);
  offBlockerRenderer.unmount();
});

test('an open popup resets the wait duration at midnight', async () => {
  let statusCalls = 0;
  global.browser.runtime.sendMessage.mockImplementation(async (message) => {
    if (message.type === MessageTypes.GET_EXTENSION_STATUS) {
      statusCalls += 1;
      return {
        extensionStatus: ExtensionStatusTypes.ON,
        pausedUntil: null,
        bypassAttemptCount: statusCalls === 1 ? 4 : 0,
        extensionSettings: [
          { key: SettingTypes.DELAY_BEFORE_STOPPING, value: SettingTypes.ON },
          { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.ON },
        ],
      };
    }
    if (message.type === MessageTypes.GET_CURRENT_DOMAIN) {
      return false;
    }
    return null;
  });

  let renderer;
  await act(async () => {
    renderer = TestRenderer.create(<Popup />);
  });

  const now = dayjs();
  const millisecondsUntilTomorrow = now.add(1, 'day').startOf('day').diff(now);

  await act(async () => {
    jest.advanceTimersByTime(millisecondsUntilTomorrow);
  });

  expect(statusCalls).toBe(2);

  const pauseButton = renderer.root.findAllByType('button')
    .find((btn) => btn.children.join('') === '5 Minutes');
  await act(async () => {
    pauseButton.props.onClick();
  });

  expect(renderer.root.findByType(WaitCountdown).props.waitDuration).toBe(3000);

  renderer.unmount();
});
