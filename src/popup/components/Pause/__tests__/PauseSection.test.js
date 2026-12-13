import React from 'react';
import TestRenderer from 'react-test-renderer';

import ExtensionStatusTypes from '../../../../enums/extensionStatus';
import SettingTypes from '../../../../enums/settings';
import PauseSection from '../PauseSection';
import PauseButton from '../PauseButton';
import DisabledPauseButton from '../DisabledPauseButton';

global.browser = {
  runtime: {
    sendMessage: jest.fn(),
  },
};

jest.useFakeTimers();

afterEach(() => {
  jest.clearAllTimers();
});

function renderPauseSection(
  extensionSettings = [],
  extensionStatus = ExtensionStatusTypes.ON,
) {
  return TestRenderer.create(
    <PauseSection
      extensionStatus={extensionStatus}
      pausedUntil={null}
      extensionSettings={extensionSettings}
      onChange={() => {}}
    />,
  );
}

test('it renders six instant pause buttons when enabled', () => {
  const renderer = renderPauseSection([]);

  expect(renderer.root.findAllByType(PauseButton).length).toBe(6);
  expect(renderer.root.findAllByType('button').length).toBe(6);
});

test('it does not render pause buttons when the pause buttons setting is off', () => {
  const renderer = renderPauseSection([
    { key: SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP, value: SettingTypes.OFF },
  ]);

  expect(renderer.root.findAllByType('button').length).toBe(0);
});

test('starting the countdown again replaces the existing interval', () => {
  const renderer = renderPauseSection();
  const pauseSection = renderer.root.findByType(PauseSection).instance;

  pauseSection.startCountdownTimer();
  pauseSection.startCountdownTimer();

  expect(jest.getTimerCount()).toBe(1);

  renderer.unmount();
  expect(jest.getTimerCount()).toBe(0);
});

test('it renders custom pause durations including a single duration layout', () => {
  const singleRenderer = renderPauseSection([
    { key: SettingTypes.PAUSE_DURATIONS, value: [7] },
  ]);

  const buttons = singleRenderer.root.findAllByType(PauseButton);
  expect(buttons.length).toBe(1);
  expect(buttons[0].props.label).toBe('7 Minutes');
  expect(buttons[0].props.duration).toBe(7 * 60);
  expect(
    singleRenderer.root.findByProps({
      className: 'duration-buttons__grid duration-buttons__grid--cols-1',
    }),
  ).toBeTruthy();
  singleRenderer.unmount();

  const fourRenderer = renderPauseSection([
    { key: SettingTypes.PAUSE_DURATIONS, value: [2, 10, 45, 90] },
  ]);
  expect(fourRenderer.root.findAllByType(PauseButton).map((b) => b.props.label)).toEqual([
    '2 Minutes',
    '10 Minutes',
    '45 Minutes',
    '1h 30m',
  ]);
  expect(
    fourRenderer.root.findByProps({
      className: 'duration-buttons__grid duration-buttons__grid--cols-2',
    }),
  ).toBeTruthy();
  fourRenderer.unmount();
});

test('it renders disabled pause buttons matching custom durations when blocker is off', () => {
  const renderer = renderPauseSection(
    [{ key: SettingTypes.PAUSE_DURATIONS, value: [1, 120] }],
    ExtensionStatusTypes.OFF,
  );

  expect(renderer.root.findAllByType(DisabledPauseButton).map((b) => b.props.label)).toEqual([
    '1 Minute',
    '2 Hours',
  ]);
  renderer.unmount();
});

test('remainingTime formats sub-hour, exact hour, and multi-hour durations accurately', () => {
  const renderer = renderPauseSection();
  const instance = renderer.root.findByType(PauseSection).instance;

  instance.setState({ secondsToExpire: 5 * 60 });
  expect(instance.remainingTime()).toBe('05:00');

  instance.setState({ secondsToExpire: 60 * 60 });
  expect(instance.remainingTime()).toBe('01:00:00');

  instance.setState({ secondsToExpire: 14 * 60 * 60 + 5 * 60 + 9 });
  expect(instance.remainingTime()).toBe('14:05:09');

  renderer.unmount();
});
