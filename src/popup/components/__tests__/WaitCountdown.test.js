import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import WaitCountdown from '../../../components/WaitCountdown';
import { MIN_WAIT_DURATION_MS } from '../../../utils/waitDuration';

jest.useFakeTimers();

function renderCountdown(props = {}) {
  const onComplete = jest.fn();
  const onCancel = jest.fn();
  const renderer = TestRenderer.create(
    <WaitCountdown
      label="Pausing for 5 Minutes"
      onComplete={onComplete}
      onCancel={onCancel}
      {...props}
    />,
  );

  return { renderer, onComplete, onCancel };
}

test('it displays the action label and remaining seconds', () => {
  const { renderer } = renderCountdown({ waitDuration: 5000 });

  const label = renderer.root.findByProps({ className: 'wait-section__label' });
  expect(label.children.join('')).toBe('Pausing for 5 Minutes in 5s...');

  act(() => {
    jest.advanceTimersByTime(2100);
  });

  expect(label.children.join('')).toBe('Pausing for 5 Minutes in 3s...');
  renderer.unmount();
});

test('it calls onComplete when the wait duration elapses', () => {
  const { renderer, onComplete } = renderCountdown();

  act(() => {
    jest.advanceTimersByTime(MIN_WAIT_DURATION_MS - 100);
  });
  expect(onComplete).not.toHaveBeenCalled();

  act(() => {
    jest.advanceTimersByTime(100);
  });
  expect(onComplete).toHaveBeenCalledTimes(1);

  renderer.unmount();
});

test('it calls onCancel when Cancel is clicked', () => {
  const { renderer, onCancel } = renderCountdown();
  const cancelButton = renderer.root.findByType('button');

  cancelButton.props.onClick();

  expect(onCancel).toHaveBeenCalledTimes(1);
  renderer.unmount();
});

test('it does not call onComplete after unmounting early', () => {
  const { renderer, onComplete } = renderCountdown();

  act(() => {
    jest.advanceTimersByTime(1000);
  });
  renderer.unmount();

  act(() => {
    jest.advanceTimersByTime(MIN_WAIT_DURATION_MS);
  });
  expect(onComplete).not.toHaveBeenCalled();
});

test('it moves focus to the cancel button on mount', () => {
  const focus = jest.fn();
  const renderer = TestRenderer.create(
    <WaitCountdown
      label="Pausing for 5 Minutes"
      onComplete={jest.fn()}
      onCancel={jest.fn()}
    />,
    {
      createNodeMock: (element) => (element.type === 'button' ? { focus } : null),
    },
  );

  expect(focus).toHaveBeenCalledTimes(1);
  renderer.unmount();
});
