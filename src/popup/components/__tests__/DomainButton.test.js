import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import DomainButton from '../DomainButton';
import MessageTypes from '../../../enums/messages';

beforeEach(() => {
  global.browser = { runtime: { sendMessage: jest.fn() } };
});

async function renderDomainButton(domain, matchingDomains, props = {}) {
  global.browser.runtime.sendMessage.mockImplementation(async (message) => (
    message.type === MessageTypes.GET_CURRENT_DOMAIN ? domain : matchingDomains
  ));
  let renderer;
  await act(async () => { renderer = TestRenderer.create(<DomainButton {...props} />); });
  return renderer;
}

test('a subdomain blocked by a parent directs the user to settings', async () => {
  const renderer = await renderDomainButton('music.youtube.com', ['youtube.com']);
  const button = renderer.root.findByType('button');
  expect(button.children.join('')).toBe('Manage block of youtube.com');
  expect(button.props.className).toBe('button button-manage');
  renderer.unmount();
});

test('removing an explicit rule cannot offer access when a parent also blocks it', async () => {
  const renderer = await renderDomainButton('music.youtube.com', ['music.youtube.com', 'youtube.com']);
  expect(renderer.root.findByType('button').children.join('')).toBe('Manage block of youtube.com');
  renderer.unmount();
});

test.each([
  [[], 'Block music.youtube.com'],
  [['music.youtube.com'], 'Allow music.youtube.com'],
])('explicit rule actions remain available for %j', async (matchingDomains, label) => {
  const renderer = await renderDomainButton('music.youtube.com', matchingDomains);
  expect(renderer.root.findByType('button').children.join('')).toBe(label);
  renderer.unmount();
});

test('onAllowDomain intercepts allowing a blocked domain while blocking remains immediate', async () => {
  const onAllowDomain = jest.fn();
  const blocked = await renderDomainButton('example.com', ['example.com'], { onAllowDomain });
  blocked.root.findByType('button').props.onClick();
  expect(onAllowDomain).toHaveBeenCalledTimes(1);
  expect(onAllowDomain.mock.calls[0][0]).toBe('example.com');
  blocked.unmount();

  const unblocked = await renderDomainButton('example.com', [], { onAllowDomain });
  unblocked.root.findByType('button').props.onClick();
  expect(onAllowDomain).toHaveBeenCalledTimes(1);
  unblocked.unmount();
});
