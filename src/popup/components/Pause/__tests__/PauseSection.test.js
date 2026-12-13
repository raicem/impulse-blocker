import React from 'react';
import TestRenderer from 'react-test-renderer';

import ExtensionStatusTypes from '../../../../enums/extensionStatus';
import SettingTypes from '../../../../enums/settings';
import PauseSection from '../PauseSection';
import PauseButton from '../PauseButton';

global.browser = {
  runtime: {
    sendMessage: jest.fn(),
  },
};

jest.useFakeTimers();

afterEach(() => {
  jest.clearAllTimers();
});

function renderPauseSection(extensionSettings = []) {
  return TestRenderer.create(
    <PauseSection
      extensionStatus={ExtensionStatusTypes.ON}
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
