import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import { DEFAULT_PAUSE_DURATIONS } from '../../../utils/pauseDurations';
import PauseDurationsEditor from '../PauseDurationsEditor';

function renderEditor(props = {}) {
  return TestRenderer.create(
    <PauseDurationsEditor
      durations={[...DEFAULT_PAUSE_DURATIONS]}
      onChange={jest.fn()}
      {...props}
    />,
  );
}

function openAddForm(renderer) {
  const toggleButton = renderer.root.findByProps({ className: 'pause-durations__add-toggle' });
  act(() => {
    toggleButton.props.onClick();
  });
}

test('adds a custom duration in minutes in sorted order', () => {
  const onChange = jest.fn();
  const renderer = renderEditor({ durations: [5, 30], onChange });

  expect(renderer.root.findAllByProps({ id: 'pauseDurationAmount' }).length).toBe(0);
  openAddForm(renderer);

  const input = renderer.root.findByProps({ id: 'pauseDurationAmount' });
  const form = renderer.root.findByType('form');

  act(() => {
    input.props.onChange({ target: { value: '15' } });
  });
  act(() => {
    form.props.onSubmit({ preventDefault: jest.fn() });
  });

  expect(onChange).toHaveBeenCalledWith([5, 15, 30]);
  renderer.unmount();
});

test('adds a custom duration in hours', () => {
  const onChange = jest.fn();
  const renderer = renderEditor({ durations: [5], onChange });

  openAddForm(renderer);

  const hoursButton = renderer.root.findAllByType('button')
    .find((btn) => btn.children.join('') === 'Hours');
  const input = renderer.root.findByProps({ id: 'pauseDurationAmount' });
  const form = renderer.root.findByType('form');

  act(() => {
    hoursButton.props.onClick();
  });
  act(() => {
    input.props.onChange({ target: { value: '2' } });
  });
  act(() => {
    form.props.onSubmit({ preventDefault: jest.fn() });
  });

  expect(onChange).toHaveBeenCalledWith([5, 120]);
  renderer.unmount();
});

test('validates invalid, out-of-range, and duplicate durations', () => {
  const onChange = jest.fn();
  const renderer = renderEditor({ durations: [5, 60], onChange });

  openAddForm(renderer);

  const input = renderer.root.findByProps({ id: 'pauseDurationAmount' });
  const form = renderer.root.findByType('form');

  // Empty / non-integer
  act(() => {
    input.props.onChange({ target: { value: '0' } });
  });
  act(() => {
    form.props.onSubmit({ preventDefault: jest.fn() });
  });
  expect(renderer.root.findByProps({ role: 'alert' }).children.join(''))
    .toBe('Enter a whole number greater than 0.');

  // Over 24 hours
  act(() => {
    input.props.onChange({ target: { value: '1500' } });
  });
  act(() => {
    form.props.onSubmit({ preventDefault: jest.fn() });
  });
  expect(renderer.root.findByProps({ role: 'alert' }).children.join(''))
    .toBe('Duration must be 24 hours or less.');

  // Duplicate (60 minutes already present as 1 Hour)
  act(() => {
    input.props.onChange({ target: { value: '60' } });
  });
  act(() => {
    form.props.onSubmit({ preventDefault: jest.fn() });
  });
  expect(renderer.root.findByProps({ role: 'alert' }).children.join(''))
    .toBe('1 Hour is already in the list.');

  expect(onChange).not.toHaveBeenCalled();
  renderer.unmount();
});

test('removes a duration and protects the last remaining duration', () => {
  const onChange = jest.fn();
  const renderer = renderEditor({ durations: [5, 15], onChange });

  const removeFive = renderer.root.findByProps({ 'aria-label': 'Remove 5 Minutes' });
  expect(removeFive.props.disabled).toBe(false);

  act(() => {
    removeFive.props.onClick();
  });
  expect(onChange).toHaveBeenCalledWith([15]);

  renderer.unmount();

  const singleOnChange = jest.fn();
  const singleRenderer = renderEditor({ durations: [15], onChange: singleOnChange });
  const removeLast = singleRenderer.root.findByProps({ 'aria-label': 'Remove 15 Minutes' });

  expect(removeLast.props.disabled).toBe(true);
  act(() => {
    removeLast.props.onClick();
  });
  expect(singleOnChange).not.toHaveBeenCalled();
  singleRenderer.unmount();
});

test('shows Reset defaults only when durations differ from defaults', () => {
  const defaultRenderer = renderEditor({ durations: [...DEFAULT_PAUSE_DURATIONS] });
  expect(defaultRenderer.root.findAllByProps({ className: 'pause-durations__reset' }).length).toBe(0);
  defaultRenderer.unmount();

  const onChange = jest.fn();
  const customRenderer = renderEditor({ durations: [10], onChange });
  const resetButton = customRenderer.root.findByProps({ className: 'pause-durations__reset' });

  act(() => {
    resetButton.props.onClick();
  });
  expect(onChange).toHaveBeenCalledWith([...DEFAULT_PAUSE_DURATIONS]);
  customRenderer.unmount();
});

test('+ Add focuses the amount input and Cancel closes the form and returns focus', () => {
  const inputFocus = jest.fn();
  const toggleFocus = jest.fn();

  const renderer = TestRenderer.create(
    <PauseDurationsEditor
      durations={[5, 15]}
      onChange={jest.fn()}
    />,
    {
      createNodeMock: (element) => {
        if (element.props && element.props.id === 'pauseDurationAmount') {
          return { focus: inputFocus };
        }
        if (element.props && element.props.className === 'pause-durations__add-toggle') {
          return { focus: toggleFocus };
        }
        return null;
      },
    },
  );

  openAddForm(renderer);
  expect(inputFocus).toHaveBeenCalledTimes(1);
  expect(renderer.root.findAllByProps({ id: 'pauseDurationAmount' }).length).toBe(1);

  const cancelButton = renderer.root.findAllByType('button')
    .find((btn) => btn.children.join('') === 'Cancel');
  act(() => {
    cancelButton.props.onClick();
  });

  expect(renderer.root.findAllByProps({ id: 'pauseDurationAmount' }).length).toBe(0);
  expect(toggleFocus).toHaveBeenCalledTimes(1);
  renderer.unmount();
});
