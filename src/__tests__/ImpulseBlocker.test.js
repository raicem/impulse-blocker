import dayjs from 'dayjs';
import extensionStatus from '../enums/extensionStatus';
import ImpulseBlocker from '../ImpulseBlocker';
import storageHandler from '../storage/StorageHandler';
import Website from '../storage/Website';

jest.mock('../storage/StorageHandler');

global.browser = {
  runtime: { getURL: (path) => `moz-extension://abc/${path}` },
  storage: {
    onChanged: {
      addListener: jest.fn(),
    },
  },
  webRequest: {
    onBeforeRequest: {
      removeListener: jest.fn(),
      addListener: jest.fn(),
    },
  },
  browserAction: {
    setIcon: jest.fn(),
  },
  tabs: {
    query: jest.fn().mockResolvedValue([]),
    reload: jest.fn(),
    update: jest.fn(),
  },
};

beforeEach(() => {
  jest.useRealTimers();
  global.browser.storage.onChanged.addListener.mockClear();
  global.browser.webRequest.onBeforeRequest.removeListener.mockClear();
  global.browser.webRequest.onBeforeRequest.addListener.mockClear();
  global.browser.browserAction.setIcon.mockClear();
  global.browser.tabs.query.mockClear();
  global.browser.tabs.reload.mockClear();
  global.browser.tabs.update.mockClear();
});

test('new entries include subdomains by default', () => {
  expect(Website.create('youtube.com').includeSubdomains).toBe(true);
});

test.each([undefined, true, false])('domain checks respect includeSubdomains=%s', async (includeSubdomains) => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [{ domain: 'youtube.com', includeSubdomains }],
  });
  const blocker = new ImpulseBlocker(storageHandler);
  expect(await blocker.isDomainBlocked('youtube.com')).toBe(true);
  expect(await blocker.isDomainBlocked('https://WWW.YouTube.com/watch')).toBe(true);
  expect(await blocker.isDomainBlocked('music.youtube.com')).toBe(includeSubdomains !== false);
  expect(await blocker.isDomainBlocked('nested.music.youtube.com')).toBe(includeSubdomains !== false);
  expect(await blocker.isDomainBlocked('notyoutube.com')).toBe(false);
  expect(await blocker.isDomainBlocked('youtube.com.example.com')).toBe(false);
});

test('an explicit subdomain rule still blocks alongside a domain-only parent', async () => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [
      { domain: 'youtube.com', includeSubdomains: false },
      { domain: 'music.youtube.com', includeSubdomains: false },
    ],
  });
  const blocker = new ImpulseBlocker(storageHandler);
  expect(await blocker.isDomainBlocked('music.youtube.com')).toBe(true);
  expect(await blocker.isDomainBlocked('nested.music.youtube.com')).toBe(false);
  expect(await blocker.getMatchingBlockedDomains('music.youtube.com')).toEqual(['music.youtube.com']);
});

test('site list defaults legacy entries to checked and combines duplicate scopes', async () => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [
      { domain: 'youtube.com', includeSubdomains: false },
      { domain: 'https://www.youtube.com/watch', createdAt: '2020-01-01' },
      { domain: 'example.com', includeSubdomains: false },
    ],
  });
  const blocker = new ImpulseBlocker(storageHandler);
  expect(await blocker.getBlockedSites()).toEqual([
    { domain: 'youtube.com', includeSubdomains: true, createdAt: '2020-01-01' },
    { domain: 'example.com', includeSubdomains: false },
  ]);
});

test('domain-only rules do not reload unrelated subdomains on start or resume', async () => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [{ domain: 'youtube.com', includeSubdomains: false }],
  });
  global.browser.tabs.query.mockResolvedValue([
    { id: 1, url: 'https://youtube.com/watch' },
    { id: 2, url: 'https://www.youtube.com/watch' },
    { id: 3, url: 'https://music.youtube.com/' },
    { id: 4, url: 'https://youtube.com/', discarded: true },
  ]);
  await new ImpulseBlocker(storageHandler).refreshBlockedTabs();
  expect(global.browser.tabs.reload.mock.calls).toEqual([[1], [2]]);
});

test('narrowing scope preserves metadata and restores only newly allowed loaded tabs', async () => {
  let sites = [
    { domain: 'https://www.youtube.com/watch', createdAt: '2020-01-01', timesBlocked: 7 },
    { domain: 'youtube.com', includeSubdomains: true, createdAt: '2021-01-01' },
    { domain: 'kids.youtube.com', includeSubdomains: true },
  ];
  storageHandler.getBlockedWebsites = jest.fn().mockImplementation(async () => ({ sites }));
  storageHandler.setBlockedWebsites = jest.fn().mockImplementation(async (value) => { sites = value; });
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status: extensionStatus.ON });
  const blocked = (target, host = 'abc') => `moz-extension://${host}/resources/redirect.html?target=${encodeURIComponent(target)}`;
  global.browser.tabs.query.mockResolvedValue([
    { id: 1, url: blocked('https://music.youtube.com/') },
    { id: 2, url: blocked('https://www.youtube.com/') },
    { id: 3, url: blocked('https://kids.youtube.com/') },
    { id: 4, url: blocked('https://music.youtube.com/'), discarded: true },
    { id: 5, url: blocked('https://music.youtube.com/', 'other-extension') },
    { id: 6, url: 'https://youtube.com/watch' },
    { id: 7, url: 'https://music.youtube.com/' },
  ]);
  await new ImpulseBlocker(storageHandler).updateSubdomainBlocking('youtube.com', false);
  expect(sites[0]).toEqual({
    domain: 'https://www.youtube.com/watch', includeSubdomains: false, createdAt: '2020-01-01', timesBlocked: 7,
  });
  expect(sites[1].includeSubdomains).toBe(false);
  expect(sites[2].includeSubdomains).toBe(true);
  expect(global.browser.tabs.update.mock.calls).toEqual([[1, { url: 'https://music.youtube.com/', loadReplace: true }]]);
  expect(global.browser.tabs.reload.mock.calls).toEqual([[6]]);
  expect(global.browser.webRequest.onBeforeRequest.addListener.mock.calls[0][1].urls).toEqual([
    '*://youtube.com/*', '*://www.youtube.com/*',
    '*://youtube.com/*', '*://www.youtube.com/*', '*://*.kids.youtube.com/*',
  ]);
});

test.each([extensionStatus.OFF, extensionStatus.PAUSED])('scope changes preserve status %s', async (status) => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({ sites: [Website.create('youtube.com')] });
  storageHandler.setBlockedWebsites = jest.fn().mockResolvedValue();
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status });
  storageHandler.setStatus = jest.fn();
  await new ImpulseBlocker(storageHandler).updateSubdomainBlocking('youtube.com', false);
  expect(storageHandler.setStatus).not.toHaveBeenCalled();
  expect(global.browser.webRequest.onBeforeRequest.addListener).not.toHaveBeenCalled();
  expect(global.browser.tabs.query).not.toHaveBeenCalled();
});

test('scope changes reject non-boolean values before saving', async () => {
  storageHandler.setBlockedWebsites = jest.fn();
  await expect(new ImpulseBlocker(storageHandler).updateSubdomainBlocking('youtube.com', 'false')).rejects.toThrow();
  expect(storageHandler.setBlockedWebsites).not.toHaveBeenCalled();
});

test('it boots with paused status', () => {
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status: extensionStatus.PAUSED });

  const fiveMinutesLater = dayjs().add(5, 'minutes');

  storageHandler.getPausedUntil = jest.fn().mockResolvedValue({ pausedUntil: fiveMinutesLater });

  const impulseBlocker = new ImpulseBlocker(storageHandler);
  impulseBlocker.pause = jest.fn();
  impulseBlocker.start = jest.fn();

  return impulseBlocker.boot().then(() => {
    expect(storageHandler.getStatus).toHaveBeenCalledTimes(1);
    expect(storageHandler.getPausedUntil).toHaveBeenCalledTimes(1);

    expect(impulseBlocker.pause).toHaveBeenCalledTimes(1);
    expect(impulseBlocker.start).toHaveBeenCalledTimes(0);
  });
});

test('it boots with blocker on when pausedUntil is expired', () => {
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status: extensionStatus.PAUSED });

  const fiveMinutesBefore = dayjs().subtract(5, 'minute');

  storageHandler.getPausedUntil = jest.fn().mockResolvedValue({ pausedUntil: fiveMinutesBefore });

  const impulseBlocker = new ImpulseBlocker(storageHandler);
  impulseBlocker.pause = jest.fn();
  impulseBlocker.start = jest.fn();

  return impulseBlocker.boot().then(() => {
    expect(storageHandler.getStatus).toHaveBeenCalledTimes(1);
    expect(storageHandler.getPausedUntil).toHaveBeenCalledTimes(1);

    expect(impulseBlocker.pause).toHaveBeenCalledTimes(0);
    expect(impulseBlocker.start).toHaveBeenCalledTimes(1);
    expect(impulseBlocker.start).toHaveBeenCalledWith();
  });
});

test('it boots with blocker on when paused status has no pausedUntil', () => {
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status: extensionStatus.PAUSED });
  storageHandler.getPausedUntil = jest.fn().mockResolvedValue({});

  const impulseBlocker = new ImpulseBlocker(storageHandler);
  impulseBlocker.pause = jest.fn();
  impulseBlocker.start = jest.fn();

  return impulseBlocker.boot().then(() => {
    expect(storageHandler.getStatus).toHaveBeenCalledTimes(1);
    expect(storageHandler.getPausedUntil).toHaveBeenCalledTimes(1);

    expect(impulseBlocker.pause).toHaveBeenCalledTimes(0);
    expect(impulseBlocker.start).toHaveBeenCalledTimes(1);
    expect(impulseBlocker.start).toHaveBeenCalledWith();
  });
});

test('test blocker can be stopped', () => {
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status: extensionStatus.ON });
  storageHandler.setStatus = jest.fn().mockResolvedValue(true);

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.stop().then(() => {
    expect(storageHandler.setStatus).toHaveBeenCalledTimes(1);
    expect(storageHandler.setStatus).toHaveBeenCalledWith(extensionStatus.OFF);

    expect(global.browser.webRequest.onBeforeRequest.removeListener).toHaveBeenCalledTimes(1);

    expect(global.browser.browserAction.setIcon).toHaveBeenCalledTimes(1);
    expect(global.browser.browserAction.setIcon).toHaveBeenCalledWith({ path: 'icons/icon96-disabled.png' });
  });
});

test('blocker can be started', () => {
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status: extensionStatus.OFF });
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({ sites: [Website.create('example.com')] });
  storageHandler.setStatus = jest.fn().mockResolvedValue(true);

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.start().then(() => {
    expect(storageHandler.setStatus).toHaveBeenCalledTimes(1);
    expect(storageHandler.setStatus).toHaveBeenCalledWith(extensionStatus.ON);

    expect(global.browser.webRequest.onBeforeRequest.removeListener).toHaveBeenCalledTimes(1);
    expect(global.browser.webRequest.onBeforeRequest.addListener).toHaveBeenCalledTimes(1);

    expect(global.browser.browserAction.setIcon).toHaveBeenCalledTimes(1);
    expect(global.browser.browserAction.setIcon).toHaveBeenCalledWith({ path: 'icons/icon96.png' });
  });
});

test('blocker ignores malformed stored domains when attaching listener', () => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [
      Website.create('example.com'),
      Website.create('ftp://invalid.example.com'),
    ],
  });

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.attachWebRequestListener().then(() => {
    expect(global.browser.webRequest.onBeforeRequest.removeListener).toHaveBeenCalledTimes(1);
    expect(global.browser.webRequest.onBeforeRequest.addListener).toHaveBeenCalledTimes(1);
    expect(global.browser.webRequest.onBeforeRequest.addListener.mock.calls[0][1]).toStrictEqual({
      urls: ['*://*.example.com/*'],
      types: ['main_frame'],
    });
  });
});

test('refreshBlockedTabs reloads matching loaded tabs', () => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [Website.create('example.com')],
  });
  global.browser.tabs.query = jest.fn().mockResolvedValue([
    { id: 1, url: 'https://example.com/feed', discarded: false },
    { id: 2, url: 'https://unblocked.com/feed', discarded: false },
  ]);

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.refreshBlockedTabs().then(() => {
    expect(global.browser.tabs.reload).toHaveBeenCalledTimes(1);
    expect(global.browser.tabs.reload).toHaveBeenCalledWith(1);
  });
});

test('refreshBlockedTabs does not reload matching discarded tabs', () => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [Website.create('example.com')],
  });
  global.browser.tabs.query = jest.fn().mockResolvedValue([
    { id: 1, url: 'https://example.com/feed', discarded: true },
  ]);

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.refreshBlockedTabs().then(() => {
    expect(global.browser.tabs.reload).toHaveBeenCalledTimes(0);
  });
});

test('enableBlockedTabs updates matching loaded redirect tabs', () => {
  global.browser.tabs.query = jest.fn().mockResolvedValue([
    {
      id: 1,
      url: 'moz-extension://abc/resources/redirect.html?target=https%3A%2F%2Fexample.com%2Ffeed',
      discarded: false,
    },
    {
      id: 2,
      url: 'https://example.com/feed',
      discarded: false,
    },
  ]);

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.enableBlockedTabs().then(() => {
    expect(global.browser.tabs.update).toHaveBeenCalledTimes(1);
    expect(global.browser.tabs.update).toHaveBeenCalledWith(1, {
      loadReplace: true,
      url: 'https://example.com/feed',
    });
  });
});

test('enableBlockedTabs does not update matching discarded redirect tabs', () => {
  global.browser.tabs.query = jest.fn().mockResolvedValue([
    {
      id: 1,
      url: 'moz-extension://abc/resources/redirect.html?target=https%3A%2F%2Fexample.com%2Ffeed',
      discarded: true,
    },
  ]);

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.enableBlockedTabs().then(() => {
    expect(global.browser.tabs.update).toHaveBeenCalledTimes(0);
  });
});

test('stopping blocker clears pending pause timeout', () => {
  jest.useFakeTimers();

  storageHandler.setStatus = jest.fn().mockResolvedValue(true);
  storageHandler.setPausedUntil = jest.fn().mockResolvedValue(true);

  const blocker = new ImpulseBlocker(storageHandler);
  blocker.start = jest.fn();

  return blocker.pause(60).then(() => blocker.stop()).then(() => {
    jest.advanceTimersByTime(60 * 1000);

    expect(blocker.start).toHaveBeenCalledTimes(0);
    jest.useRealTimers();
  });
});

test('it can check if domain is blocked or not', () => {
  const blockedDomain = 'example.com';
  const notBlockedDomain = 'test.com';
  storageHandler.getBlockedWebsites = jest.fn()
    .mockResolvedValue({ sites: [Website.create(blockedDomain)] });

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  return Promise.all([
    impulseBlocker.isDomainBlocked(blockedDomain),
    impulseBlocker.isDomainBlocked(notBlockedDomain),
  ]).then((results) => {
    expect(results[0]).toBeTruthy();
    expect(results[1]).toBeFalsy();
  });
});

test('it recognizes legacy url-shaped domains as blocked', () => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [Website.create('https://WWW.Example.com/articles')],
  });

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  return expect(impulseBlocker.isDomainBlocked('example.com')).resolves.toBe(true);
});

test('it can return the current state containing status, settings and paused until', () => {
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status: extensionStatus.ON });
  storageHandler.getSettings = jest.fn().mockResolvedValue({ extensionSettings: {} });
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({ sites: [] });
  storageHandler.getPausedUntil = jest.fn().mockResolvedValue({ pausedUntil: null });
  storageHandler.getBypassAttemptCount = jest.fn().mockResolvedValue({
    bypassAttemptCount: 2,
    bypassAttemptCountDate: dayjs().format('YYYY-MM-DD'),
  });

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  return impulseBlocker.getState().then((result) => {
    expect(result.extensionStatus).toBe(extensionStatus.ON);
    expect(result.extensionSettings).toStrictEqual({});
    expect(result.pausedUntil).toBe(null);
    expect(result.bypassAttemptCount).toBe(2);
  });
});

test('it can add new websites to the block list', () => {
  const currentBlockList = [Website.create('example.com')];

  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({ sites: currentBlockList });
  storageHandler.setBlockedWebsites = jest.fn().mockResolvedValue();

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  const newWebsiteToBlock = 'www.another-example.com';

  return impulseBlocker.addToBlockList(newWebsiteToBlock).then(() => {
    expect(storageHandler.getBlockedWebsites).toHaveBeenCalledTimes(1);
    expect(storageHandler.setBlockedWebsites).toHaveBeenCalledTimes(1);
  });
});

test.each([
  ['youtube.com', 'youtube.com'],
  ['youtube.com', 'https://WWW.YouTube.com:8080/watch'],
  ['https://www.youtube.com/watch', 'youtube.com'],
])('re-adding %s as %s preserves its saved scope and metadata', async (storedDomain, input) => {
  const savedSite = {
    domain: storedDomain,
    includeSubdomains: false,
    createdAt: '2020-01-01',
    timesBlocked: 7,
  };
  let sites = [savedSite];
  storageHandler.getBlockedWebsites = jest.fn(async () => ({ sites }));
  storageHandler.setBlockedWebsites = jest.fn(async (updatedSites) => { sites = updatedSites; });
  const blocker = new ImpulseBlocker(storageHandler);

  expect(await blocker.addToBlockList(input)).toBe('youtube.com');

  expect(storageHandler.setBlockedWebsites).not.toHaveBeenCalled();
  expect(sites).toEqual([savedSite]);
  expect(await blocker.getBlockedSites()).toEqual([{ ...savedSite, domain: 'youtube.com' }]);
  expect(await blocker.isDomainBlocked('youtube.com')).toBe(true);
  expect(await blocker.isDomainBlocked('music.youtube.com')).toBe(false);
});

test('it normalizes urls before adding them to the block list', () => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({ sites: [] });
  storageHandler.setBlockedWebsites = jest.fn().mockResolvedValue();

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  return impulseBlocker.addToBlockList('https://www.example.com:8080/articles').then((domain) => {
    expect(domain).toBe('example.com');
    expect(storageHandler.setBlockedWebsites).toHaveBeenCalledWith([
      expect.objectContaining({ domain: 'example.com' }),
    ]);
  });
});

test('it rejects non-http urls before adding them to the block list', () => {
  storageHandler.getBlockedWebsites = jest.fn();
  storageHandler.setBlockedWebsites = jest.fn();

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  return expect(impulseBlocker.addToBlockList('ftp://example.com')).rejects.toThrow().then(() => {
    expect(storageHandler.getBlockedWebsites).toHaveBeenCalledTimes(0);
    expect(storageHandler.setBlockedWebsites).toHaveBeenCalledTimes(0);
  });
});

test.each([
  ['*.localhost', 'localhost'],
  ['*.reddit.com', 'reddit.com'],
  ['https://*.reddit.com/r/all', 'reddit.com'],
  ['*.www.reddit.com', 'reddit.com'],
])('it strips a leading wildcard from %s to %s', async (input, expected) => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({ sites: [] });
  storageHandler.setBlockedWebsites = jest.fn().mockResolvedValue();

  const blocker = new ImpulseBlocker(storageHandler);

  expect(await blocker.addToBlockList(input)).toBe(expected);
  expect(storageHandler.setBlockedWebsites).toHaveBeenCalledWith([
    expect.objectContaining({ domain: expected }),
  ]);
});

test.each([
  '*',
  '*.',
  '*.*.reddit.com',
  'reddit.*',
  'sub.*.reddit.com',
  'www.*.com',
])('it rejects unsupported wildcard domain %s', async (input) => {
  storageHandler.getBlockedWebsites = jest.fn();
  storageHandler.setBlockedWebsites = jest.fn();

  const blocker = new ImpulseBlocker(storageHandler);

  await expect(blocker.addToBlockList(input)).rejects.toThrow();
  expect(storageHandler.getBlockedWebsites).not.toHaveBeenCalled();
  expect(storageHandler.setBlockedWebsites).not.toHaveBeenCalled();
});

test('attachWebRequestListener normalizes legacy leading-wildcard domains and skips invalid wildcards', async () => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [
      Website.create('*.reddit.com'),
      Website.create('reddit.*'),
    ],
  });

  const blocker = new ImpulseBlocker(storageHandler);
  await blocker.attachWebRequestListener();

  expect(global.browser.webRequest.onBeforeRequest.addListener).toHaveBeenCalledTimes(1);
  expect(global.browser.webRequest.onBeforeRequest.addListener.mock.calls[0][1]).toStrictEqual({
    urls: ['*://*.reddit.com/*'],
    types: ['main_frame'],
  });
});

test('it can remove websites from the block list', () => {
  const exampleCom = Website.create('example.com');
  const testCom = Website.create('test.com');

  const currentBlockList = [exampleCom, testCom];

  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({ sites: currentBlockList });
  storageHandler.setBlockedWebsites = jest.fn().mockResolvedValue();

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  const websiteToRemove = 'www.example.com';

  return impulseBlocker.removeFromBlockList(websiteToRemove).then(() => {
    expect(storageHandler.getBlockedWebsites).toHaveBeenCalledTimes(1);

    expect(storageHandler.setBlockedWebsites).toHaveBeenCalledTimes(1);
    expect(storageHandler.setBlockedWebsites).toHaveBeenCalledWith([testCom]);
  });
});

test('it can remove legacy url-shaped domains from the block list', () => {
  const legacyEntry = Website.create('https://WWW.Example.com/articles');
  const testCom = Website.create('test.com');

  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [legacyEntry, testCom],
  });
  storageHandler.setBlockedWebsites = jest.fn().mockResolvedValue();

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  return impulseBlocker.removeFromBlockList('example.com').then(() => {
    expect(storageHandler.setBlockedWebsites).toHaveBeenCalledWith([testCom]);
  });
});

test('it can remove malformed domains saved by older versions', () => {
  const malformedEntry = Website.create('ftp://example.com');
  const testCom = Website.create('test.com');

  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [malformedEntry, testCom],
  });
  storageHandler.setBlockedWebsites = jest.fn().mockResolvedValue();

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  return impulseBlocker.removeFromBlockList('ftp://example.com').then(() => {
    expect(storageHandler.setBlockedWebsites).toHaveBeenCalledWith([testCom]);
  });
});

test('it returns list of blocked domains', () => {
  const currentBlockList = [Website.create('example.com'), Website.create('test.com')];
  const currentBlockedDomains = currentBlockList.map((website) => website.domain);

  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({ sites: currentBlockList });

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  return impulseBlocker.getBlockedDomains().then((domains) => {
    expect(domains).toStrictEqual(currentBlockedDomains);
  });
});

test('it returns a unique normalized list of stored domains', () => {
  storageHandler.getBlockedWebsites = jest.fn().mockResolvedValue({
    sites: [
      Website.create('example.com'),
      Website.create('https://WWW.Example.com/articles'),
      Website.create('ftp://legacy.example.com'),
    ],
  });

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  return expect(impulseBlocker.getBlockedDomains()).resolves.toStrictEqual([
    'example.com',
    'ftp://legacy.example.com',
  ]);
});

test('it can re-attach webrequest listener when blocked list is updated', () => {
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status: extensionStatus.ON });

  const impulseBlocker = new ImpulseBlocker(storageHandler);
  impulseBlocker.attachWebRequestListener = jest.fn();

  const changes = { sites: { oldValue: [], newValue: [Website.create('example.com')] } };

  return impulseBlocker.onStorageUpdated(changes).then(() => {
    expect(impulseBlocker.attachWebRequestListener).toHaveBeenCalledTimes(1);
  });
});

test('it does not re-attach listener when other storage items are updated', () => {
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status: extensionStatus.ON });

  const impulseBlocker = new ImpulseBlocker(storageHandler);
  impulseBlocker.attachWebRequestListener = jest.fn();

  const changes = { extensionSettings: { oldValue: 'test1', newValue: 'test2' } };

  return impulseBlocker.onStorageUpdated(changes).then(() => {
    expect(impulseBlocker.attachWebRequestListener).toHaveBeenCalledTimes(0);
  });
});

test('it does not reattach listener when status if not on', () => {
  storageHandler.getStatus = jest.fn().mockResolvedValue({ status: extensionStatus.OFF });

  const impulseBlocker = new ImpulseBlocker(storageHandler);
  impulseBlocker.attachWebRequestListener = jest.fn();

  const changes = { sites: { oldValue: [], newValue: [Website.create('example.com')] } };

  return impulseBlocker.onStorageUpdated(changes).then(() => {
    expect(impulseBlocker.attachWebRequestListener).toHaveBeenCalledTimes(0);
  });
});

test('it can call storage handler update settings', () => {
  storageHandler.getSettings = jest.fn().mockResolvedValue([{ setting1: 'value' }]);
  storageHandler.updateSetting = jest.fn().mockResolvedValue();

  const impulseBlocker = new ImpulseBlocker(storageHandler);

  return impulseBlocker.updateSetting('setting2', 'value2').then(() => {
    expect(storageHandler.updateSetting).toHaveBeenCalledTimes(1);
    expect(storageHandler.updateSetting).toHaveBeenLastCalledWith('setting2', 'value2');
  });
});

test('incrementTodaysBypassAttemptCount increments the daily bypass attempt count', () => {
  storageHandler.getBypassAttemptCount = jest.fn().mockResolvedValue({
    bypassAttemptCount: 1,
    bypassAttemptCountDate: dayjs().format('YYYY-MM-DD'),
  });
  storageHandler.setBypassAttemptCount = jest.fn().mockResolvedValue(true);

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.incrementTodaysBypassAttemptCount().then((nextCount) => {
    expect(nextCount).toBe(2);
    expect(storageHandler.setBypassAttemptCount).toHaveBeenCalledWith(2, dayjs().format('YYYY-MM-DD'));
  });
});

test('getTodaysBypassAttemptCount returns the stored count for today', () => {
  storageHandler.getBypassAttemptCount = jest.fn().mockResolvedValue({
    bypassAttemptCount: 5,
    bypassAttemptCountDate: dayjs().format('YYYY-MM-DD'),
  });

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.getTodaysBypassAttemptCount().then((count) => {
    expect(count).toBe(5);
  });
});

test('getTodaysBypassAttemptCount returns 0 when the stored date is not today', () => {
  storageHandler.getBypassAttemptCount = jest.fn().mockResolvedValue({
    bypassAttemptCount: 5,
    bypassAttemptCountDate: '2020-01-01',
  });

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.getTodaysBypassAttemptCount().then((count) => {
    expect(count).toBe(0);
  });
});

test('getTodaysBypassAttemptCount returns 0 when no count is stored', () => {
  storageHandler.getBypassAttemptCount = jest.fn().mockResolvedValue({});

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.getTodaysBypassAttemptCount().then((count) => {
    expect(count).toBe(0);
  });
});

test('incrementTodaysBypassAttemptCount resets the count when the stored date is not today', () => {
  storageHandler.getBypassAttemptCount = jest.fn().mockResolvedValue({
    bypassAttemptCount: 5,
    bypassAttemptCountDate: '2020-01-01',
  });
  storageHandler.setBypassAttemptCount = jest.fn().mockResolvedValue(true);

  const blocker = new ImpulseBlocker(storageHandler);

  return blocker.incrementTodaysBypassAttemptCount().then((nextCount) => {
    expect(nextCount).toBe(1);
    expect(storageHandler.setBypassAttemptCount).toHaveBeenCalledWith(1, dayjs().format('YYYY-MM-DD'));
  });
});

test('overlapping pauses do not leave an orphaned timer after stopping', async () => {
  jest.useFakeTimers();

  let resolveFirstStatus;
  let statusCallCount = 0;
  storageHandler.setStatus = jest.fn(() => {
    statusCallCount += 1;
    if (statusCallCount === 1) {
      return new Promise((resolve) => {
        resolveFirstStatus = resolve;
      });
    }
    return Promise.resolve(true);
  });
  storageHandler.setPausedUntil = jest.fn().mockResolvedValue(true);

  const blocker = new ImpulseBlocker(storageHandler);
  const startSpy = jest.spyOn(blocker, 'start').mockResolvedValue();

  const firstPause = blocker.pause(10);
  const secondPause = blocker.pause(20);
  const stopCall = blocker.stop();

  while (!resolveFirstStatus) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
  resolveFirstStatus(true);
  await Promise.all([firstPause, secondPause, stopCall]);

  jest.advanceTimersByTime(30 * 1000);
  expect(startSpy).not.toHaveBeenCalled();

  jest.useRealTimers();
});

test('overlapping start and stop calls leave blocking disabled when stop is last', async () => {
  let resolveSites;
  const events = [];

  storageHandler.setStatus = jest.fn().mockResolvedValue(true);
  storageHandler.getBlockedWebsites = jest.fn()
    .mockImplementationOnce(() => new Promise((resolve) => {
      resolveSites = resolve;
    }))
    .mockResolvedValue({ sites: [Website.create('example.com')] });
  global.browser.webRequest.onBeforeRequest.addListener.mockImplementation(() => {
    events.push('add');
  });
  global.browser.webRequest.onBeforeRequest.removeListener.mockImplementation(() => {
    events.push('remove');
  });

  try {
    const blocker = new ImpulseBlocker(storageHandler);

    const startCall = blocker.start();
    const stopCall = blocker.stop();

    while (!resolveSites) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.resolve();
    }
    resolveSites({ sites: [Website.create('example.com')] });

    await Promise.all([startCall, stopCall]);

    expect(events[events.length - 1]).toBe('remove');
    expect(storageHandler.setStatus.mock.calls).toEqual([
      [extensionStatus.ON],
      [extensionStatus.OFF],
    ]);
  } finally {
    global.browser.webRequest.onBeforeRequest.addListener.mockReset();
    global.browser.webRequest.onBeforeRequest.removeListener.mockReset();
  }
});

test('overlapping addToBlockList calls persist all sites and handle missing initial sites', async () => {
  let storedSites;
  storageHandler.getBlockedWebsites = jest.fn(async () => ({ sites: storedSites }));
  storageHandler.setBlockedWebsites = jest.fn(async (nextSites) => {
    storedSites = nextSites;
  });

  const blocker = new ImpulseBlocker(storageHandler);

  await Promise.all([
    blocker.addToBlockList('a.com'),
    blocker.addToBlockList('b.com'),
    blocker.addToBlockList('c.com'),
  ]);

  expect(storedSites.map((site) => site.domain)).toEqual(['a.com', 'b.com', 'c.com']);
});

test('attachWebRequestListener skips re-attaching when match patterns are unchanged and re-attaches after stop', async () => {
  let storedSites = [Website.create('example.com')];
  storageHandler.getBlockedWebsites = jest.fn(async () => ({ sites: storedSites }));
  storageHandler.getStatus = jest.fn(async () => ({ status: extensionStatus.ON }));

  const blocker = new ImpulseBlocker(storageHandler);

  await blocker.attachWebRequestListener();
  expect(global.browser.webRequest.onBeforeRequest.removeListener).toHaveBeenCalledTimes(1);
  expect(global.browser.webRequest.onBeforeRequest.addListener).toHaveBeenCalledTimes(1);

  // Calling again with identical patterns must not tear down and re-add the listener.
  await blocker.attachWebRequestListener();
  expect(global.browser.webRequest.onBeforeRequest.removeListener).toHaveBeenCalledTimes(1);
  expect(global.browser.webRequest.onBeforeRequest.addListener).toHaveBeenCalledTimes(1);

  // Changing patterns re-attaches.
  storedSites = [{ ...Website.create('example.com'), includeSubdomains: false }];
  await blocker.attachWebRequestListener();
  expect(global.browser.webRequest.onBeforeRequest.removeListener).toHaveBeenCalledTimes(2);
  expect(global.browser.webRequest.onBeforeRequest.addListener).toHaveBeenCalledTimes(2);

  // Stopping clears the cached patterns so starting again re-attaches.
  await blocker.stop(false);
  await blocker.attachWebRequestListener();
  expect(global.browser.webRequest.onBeforeRequest.addListener).toHaveBeenCalledTimes(3);
});
