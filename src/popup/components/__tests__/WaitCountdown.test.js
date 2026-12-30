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

describe('requireFocus', () => {
  let previousWindow;
  let previousDocument;
  let listeners;
  let isFocused;

  beforeEach(() => {
    previousWindow = global.window;
    previousDocument = global.document;
    listeners = {};
    isFocused = true;

    global.window = {
      addEventListener: jest.fn((event, handler) => {
        listeners[event] = handler;
      }),
      removeEventListener: jest.fn((event, handler) => {
        if (listeners[event] === handler) {
          delete listeners[event];
        }
      }),
    };

    global.document = {
      hidden: false,
      hasFocus: jest.fn(() => isFocused),
    };
  });

  afterEach(() => {
    global.window = previousWindow;
    global.document = previousDocument;
  });

  function blurTab() {
    isFocused = false;
    if (listeners.blur) {
      listeners.blur();
    }
  }

  function focusTab() {
    isFocused = true;
    if (listeners.focus) {
      listeners.focus();
    }
  }

  test('it freezes on blur and resumes from the same point on focus', () => {
    const { renderer, onComplete } = renderCountdown({
      label: 'Turning blocker off',
      waitDuration: 5000,
      requireFocus: true,
    });

    const label = renderer.root.findByProps({ className: 'wait-section__label' });
    const fill = renderer.root.findByProps({ className: 'wait-section__fill' });

    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(label.children.join('')).toBe('Turning blocker off in 3s...');
    expect(fill.props.style.width).toBe('40%');

    act(() => {
      blurTab();
      jest.advanceTimersByTime(4000);
    });
    expect(label.children.join('')).toBe(
      'Turning blocker off: paused with 3s left. Return to this tab to continue.',
    );
    expect(fill.props.style.width).toBe('40%');
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      focusTab();
    });
    expect(label.children.join('')).toBe('Turning blocker off in 3s...');

    act(() => {
      jest.advanceTimersByTime(2900);
    });
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);

    renderer.unmount();
  });

  test('it never completes while unfocused, however long the user is away', () => {
    const { renderer, onComplete } = renderCountdown({
      label: 'Turning blocker off',
      waitDuration: 3000,
      requireFocus: true,
    });

    act(() => {
      jest.advanceTimersByTime(1000);
      blurTab();
      jest.advanceTimersByTime(60 * 60 * 1000);
    });

    expect(onComplete).not.toHaveBeenCalled();
    const label = renderer.root.findByProps({ className: 'wait-section__label' });
    expect(label.children.join('')).toBe(
      'Turning blocker off: paused with 2s left. Return to this tab to continue.',
    );

    renderer.unmount();
  });

  test('it handles leaving and returning several times', () => {
    const { renderer, onComplete } = renderCountdown({
      label: 'Removing example.com',
      waitDuration: 3000,
      requireFocus: true,
    });

    act(() => {
      jest.advanceTimersByTime(1000);
      blurTab();
      jest.advanceTimersByTime(5000);
      focusTab();
      jest.advanceTimersByTime(1000);
      blurTab();
      jest.advanceTimersByTime(5000);
    });

    expect(onComplete).not.toHaveBeenCalled();
    const label = renderer.root.findByProps({ className: 'wait-section__label' });
    expect(label.children.join('')).toBe(
      'Removing example.com: paused with 1s left. Return to this tab to continue.',
    );

    act(() => {
      focusTab();
      jest.advanceTimersByTime(900);
    });
    expect(onComplete).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(100);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);

    renderer.unmount();
  });

  test('it starts frozen if the tab is already unfocused', () => {
    isFocused = false;
    const { renderer, onComplete } = renderCountdown({
      label: 'Turning blocker off',
      waitDuration: 3000,
      requireFocus: true,
    });

    const label = renderer.root.findByProps({ className: 'wait-section__label' });
    expect(label.children.join('')).toBe(
      'Turning blocker off: paused with 3s left. Return to this tab to continue.',
    );

    act(() => {
      jest.advanceTimersByTime(10000);
    });
    expect(onComplete).not.toHaveBeenCalled();
    expect(label.children.join('')).toBe(
      'Turning blocker off: paused with 3s left. Return to this tab to continue.',
    );

    act(() => {
      focusTab();
      jest.advanceTimersByTime(3000);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);

    renderer.unmount();
  });

  test('it ignores focus when requireFocus is off', () => {
    isFocused = false;
    const { renderer, onComplete } = renderCountdown({
      waitDuration: 3000,
    });

    expect(global.window.addEventListener).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);

    renderer.unmount();
  });

  test('it removes its focus and blur listeners on unmount', () => {
    const { renderer } = renderCountdown({
      waitDuration: 3000,
      requireFocus: true,
    });

    expect(listeners.blur).toBeDefined();
    expect(listeners.focus).toBeDefined();

    renderer.unmount();

    expect(global.window.removeEventListener).toHaveBeenCalledWith('blur', expect.any(Function));
    expect(global.window.removeEventListener).toHaveBeenCalledWith('focus', expect.any(Function));
    expect(listeners.blur).toBeUndefined();
    expect(listeners.focus).toBeUndefined();
  });
});
