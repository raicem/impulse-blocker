const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const { Builder, By, until } = require('selenium-webdriver');
const { getBinaryPaths } = require('selenium-webdriver/common/driverFinder');
const firefox = require('selenium-webdriver/firefox');

const projectRoot = path.resolve(__dirname, '..');
const extensionPath = path.join(projectRoot, 'extension');
const resultsPath = path.join(projectRoot, 'test-results', 'e2e-firefox');
const timeout = 10000;
const pollInterval = 25;

function startTestServer() {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end('<!doctype html><title>Local test page</title><h1 id="loaded">Local test page</h1>');
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        url: `http://localhost:${port}/blocked`,
      });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

async function saveScreenshot(driver, filename) {
  await fs.mkdir(resultsPath, { recursive: true });
  await fs.writeFile(
    path.join(resultsPath, filename),
    await driver.takeScreenshot(),
    'base64',
  );
}

async function getExtensionUrl(driver, addonId, pagePath) {
  await driver.setContext(firefox.Context.CHROME);

  try {
    return await driver.executeScript((id, page) => {
      const policy = WebExtensionPolicy.getByID(id);
      if (!policy) {
        return { error: `No active WebExtension policy found for ${id}` };
      }

      return policy.getURL(page);
    }, addonId, pagePath).then((result) => {
      if (result && result.error) {
        throw new Error(result.error);
      }

      return result;
    });
  } finally {
    await driver.setContext(firefox.Context.CONTENT);
  }
}

async function waitForText(driver, locator, text) {
  let matchedElement = null;
  await driver.wait(async () => {
    try {
      const element = await driver.findElement(locator);
      if ((await element.getText()).toLowerCase().includes(text.toLowerCase())) {
        matchedElement = element;
        return true;
      }
      return false;
    } catch (error) {
      return false;
    }
  }, timeout, `Timed out waiting for ${locator} to contain "${text}"`);
  return matchedElement;
}

async function openOptions(driver, optionsUrl) {
  await driver.get(optionsUrl);
  await driver.wait(until.elementLocated(By.id('site')), timeout);
  await driver.wait(async () => {
    try {
      const text = await driver.findElement(By.css('.extension-status__title')).getText();
      return text.includes('Blocker is') || text.includes('Paused');
    } catch (error) {
      return false;
    }
  }, timeout);
}

async function openPopup(driver, popupUrl) {
  await driver.get(popupUrl);
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is');
}

async function openToolbarPopup(driver, addonId) {
  await driver.setContext(firefox.Context.CHROME);
  try {
    const actionButton = await driver.executeScript((id) => {
      const normalized = id.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      const idWithSuffix = `${normalized}-browser-action`;
      const cui = window.CustomizableUI
        || ChromeUtils.importESModule(
          'moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs',
        ).CustomizableUI;
      if (!cui.getPlacementOfWidget(idWithSuffix)
        || cui.getPlacementOfWidget(idWithSuffix).area !== cui.AREA_NAVBAR) {
        cui.addWidgetToArea(idWithSuffix, cui.AREA_NAVBAR);
      }
      const widgetNode = document.getElementById(idWithSuffix);
      if (!widgetNode) {
        throw new Error(`Toolbar widget not found for ${idWithSuffix}`);
      }
      return widgetNode.localName === 'toolbarbutton'
        ? widgetNode
        : (widgetNode.querySelector('toolbarbutton') || widgetNode);
    }, addonId);

    await actionButton.click();

    await driver.wait(
      until.elementLocated(By.css('browser.webextension-popup-browser, browser[src*="popup.html"]')),
      timeout,
    );
  } finally {
    await driver.setContext(firefox.Context.CONTENT);
  }
}

async function waitForToolbarPopupText(driver, optionsTab, selector, expectedText) {
  await driver.switchTo().window(optionsTab);
  await driver.wait(async () => driver.executeScript((sel, text) => {
    const [popupWin] = browser.extension.getViews({ type: 'popup' });
    const el = popupWin && popupWin.document ? popupWin.document.querySelector(sel) : null;
    return Boolean(el && el.textContent.toLowerCase().includes(text.toLowerCase()));
  }, selector, expectedText), timeout, `Timed out waiting for toolbar popup ${selector} to contain "${expectedText}"`);
}

async function clickToolbarPopupElement(driver, optionsTab, selector) {
  await driver.switchTo().window(optionsTab);
  const clicked = await driver.executeScript((sel) => {
    const [popupWin] = browser.extension.getViews({ type: 'popup' });
    const el = popupWin && popupWin.document ? popupWin.document.querySelector(sel) : null;
    if (!el) {
      return false;
    }
    el.click();
    return true;
  }, selector);
  assert.equal(clicked, true, `Expected toolbar popup element ${selector} to exist`);
}

async function getToolbarPopupText(driver, optionsTab, selector) {
  await driver.switchTo().window(optionsTab);
  return driver.executeScript((sel) => {
    const [popupWin] = browser.extension.getViews({ type: 'popup' });
    const el = popupWin && popupWin.document ? popupWin.document.querySelector(sel) : null;
    return el ? el.textContent : null;
  }, selector);
}

async function hasToolbarPopupElement(driver, optionsTab, selector) {
  await driver.switchTo().window(optionsTab);
  return driver.executeScript((sel) => {
    const [popupWin] = browser.extension.getViews({ type: 'popup' });
    return Boolean(popupWin && popupWin.document && popupWin.document.querySelector(sel));
  }, selector);
}

async function closeToolbarPopup(driver) {
  await driver.setContext(firefox.Context.CHROME);
  try {
    await driver.executeScript(() => {
      const popupBrowser = document.querySelector('browser.webextension-popup-browser, browser[src*="popup.html"]');
      const panel = popupBrowser ? popupBrowser.closest('panel') : null;
      if (panel && typeof panel.hidePopup === 'function') {
        panel.hidePopup();
      }
    });
  } finally {
    await driver.setContext(firefox.Context.CONTENT);
  }
}

async function clickButton(driver, label) {
  const button = await driver.wait(
    until.elementLocated(By.xpath(`//button[normalize-space()="${label}"]`)),
    timeout,
  );
  await driver.wait(until.elementIsVisible(button), timeout);
  await button.click();
}

async function setCheckbox(driver, id, checked) {
  const checkbox = await driver.wait(until.elementLocated(By.id(id)), timeout);
  await driver.wait(until.elementIsVisible(checkbox), timeout);

  if ((await checkbox.isSelected()) !== checked) {
    await driver.executeScript('arguments[0].click()', checkbox);
  }

  await driver.wait(async () => (await checkbox.isSelected()) === checked, timeout);
}

async function runInExtension(driver, operation) {
  const result = await driver.executeAsyncScript(operation);
  assert.equal(result, null);
}

async function disableDelayBeforeStopping(driver, optionsUrl) {
  await openOptions(driver, optionsUrl);
  await runInExtension(driver, function disableDelay() {
    const done = arguments[arguments.length - 1];
    browser.runtime.sendMessage({
      type: 'updateExtensionSetting',
      key: 'delayBeforeStopping',
      value: 'off',
    }).then(() => done(null), (error) => done(error.message));
  });
}

async function assertBlocked(driver, targetUrl) {
  await driver.get(targetUrl);
  await driver.wait(async () => {
    const url = new URL(await driver.getCurrentUrl());
    return url.protocol === 'moz-extension:' && url.pathname === '/resources/redirect.html';
  }, timeout);

  const blockedUrl = new URL(await driver.getCurrentUrl());
  assert.equal(blockedUrl.searchParams.get('target'), targetUrl);
  await waitForText(driver, By.id('impulse-msg'), 'is successfully blocked!');
}

async function assertAccessible(driver, targetUrl) {
  await driver.get(targetUrl);
  await driver.wait(until.elementLocated(By.id('loaded')), timeout);
  assert.equal(await driver.getCurrentUrl(), targetUrl);
}

async function addSite(driver, domain) {
  const input = await driver.findElement(By.id('site'));
  await input.clear();
  await input.sendKeys(domain);
  await driver.executeScript('arguments[0].click()', await driver.findElement(By.css('input[type="submit"]')));
  await waitForText(driver, By.css('.blocklist__list'), domain);
}

async function assertOptionsPage(driver, optionsUrl, popupUrl) {
  await openOptions(driver, optionsUrl);
  assert.equal(await driver.getTitle(), 'Impulse Blocker');
  await waitForText(driver, By.css('.blocklist__header'), 'Blocked sites');
  await waitForText(driver, By.css('.settings__group-title'), 'Stopping the blocker');

  await setCheckbox(driver, 'onOffButton', false);
  await setCheckbox(driver, 'pauseButtons', false);

  await openOptions(driver, optionsUrl);
  assert.equal(await driver.findElement(By.id('onOffButton')).isSelected(), false);
  assert.equal(await driver.findElement(By.id('pauseButtons')).isSelected(), false);
  assert.equal((await driver.findElements(By.css('.pause-durations'))).length, 0);

  // Verify popup hides both controls when disabled
  await openPopup(driver, popupUrl);
  assert.equal((await driver.findElements(By.css('.status-toggle'))).length, 0);
  assert.equal((await driver.findElements(By.css('.pause-section'))).length, 0);

  await openOptions(driver, optionsUrl);
  await setCheckbox(driver, 'onOffButton', true);
  await setCheckbox(driver, 'pauseButtons', true);

  await openOptions(driver, optionsUrl);
  assert.equal(await driver.findElement(By.id('onOffButton')).isSelected(), true);
  assert.equal(await driver.findElement(By.id('pauseButtons')).isSelected(), true);
  assert.equal(await driver.findElement(By.id('delayBeforeStopping')).isSelected(), true);

  await driver.executeScript('arguments[0].click()', await driver.findElement(By.id('delayBeforeStopping')));
  await waitForText(driver, By.css('.wait-section__label'), 'Disabling wait before stopping');
  await driver.wait(async () => !(await driver.findElement(By.id('delayBeforeStopping')).isSelected()), timeout);

  await openOptions(driver, optionsUrl);
  assert.equal(await driver.findElement(By.id('delayBeforeStopping')).isSelected(), false);

  // Verify Theme selector updates Options and Popup immediately and persists
  const clickTheme = async (label) => {
    const btn = await driver.findElement(
      By.xpath(`//*[@aria-labelledby="themeLabel"]//button[normalize-space()="${label}"]`),
    );
    await btn.click();
  };

  await clickTheme('Light');
  await driver.wait(async () => (
    (await driver.executeScript(() => document.documentElement.dataset.theme || null)) === 'light'
  ), timeout);
  assert.equal(
    await driver.executeScript(() => getComputedStyle(document.documentElement).backgroundColor),
    'rgb(255, 255, 255)',
  );

  await clickTheme('Dark');
  await driver.wait(async () => (
    (await driver.executeScript(() => document.documentElement.dataset.theme || null)) === 'dark'
  ), timeout);
  assert.equal(
    await driver.executeScript(() => getComputedStyle(document.documentElement).backgroundColor),
    'rgb(28, 27, 34)',
  );

  await openPopup(driver, popupUrl);
  await driver.wait(async () => (
    (await driver.executeScript(() => document.documentElement.dataset.theme || null)) === 'dark'
  ), timeout);
  assert.equal(
    await driver.executeScript(() => getComputedStyle(document.body).backgroundColor),
    'rgb(28, 27, 34)',
  );

  await openOptions(driver, optionsUrl);
  await clickTheme('System');
  await driver.wait(async () => (
    (await driver.executeScript(() => document.documentElement.dataset.theme || null)) === null
  ), timeout);
}

async function assertCustomPauseDurations(driver, optionsUrl, popupUrl) {
  await openOptions(driver, optionsUrl);
  assert.equal((await driver.findElements(By.id('pauseDurationAmount'))).length, 0);
  await clickButton(driver, '+ Add');
  await driver.wait(until.elementLocated(By.id('pauseDurationAmount')), timeout);

  // Add a custom 7-minute duration
  const amountInput = await driver.findElement(By.id('pauseDurationAmount'));
  await amountInput.clear();
  await amountInput.sendKeys('7');
  await clickButton(driver, 'Add');
  await waitForText(driver, By.css('.pause-durations__list'), '7 Minutes');

  // Add a custom 2-hour duration via the Hours unit toggle
  await clickButton(driver, 'Hours');
  await amountInput.clear();
  await amountInput.sendKeys('2');
  await clickButton(driver, 'Add');
  await waitForText(driver, By.css('.pause-durations__list'), '2 Hours');

  // Verify duplicate validation error
  await amountInput.clear();
  await amountInput.sendKeys('2');
  await clickButton(driver, 'Add');
  await waitForText(driver, By.css('.pause-durations__error'), '2 Hours is already in the list.');

  // Remove three durations rapidly back-to-back without waiting between clicks
  await driver.executeScript(() => {
    ['5 Minutes', '10 Minutes', '15 Minutes'].forEach((label) => {
      const btn = document.querySelector(`button[aria-label="Remove ${label}"]`);
      if (btn) {
        btn.click();
      }
    });
  });
  await driver.wait(async () => (
    (await driver.findElements(By.css('.pause-durations__chip'))).length === 5
  ), timeout);

  // Remove remaining durations except 7 Minutes
  const labelsToRemove = ['30 Minutes', '1 Hour', '2 Hours', '3 Hours'];
  for (const label of labelsToRemove) {
    const removeButton = await driver.wait(
      until.elementLocated(By.css(`button[aria-label="Remove ${label}"]`)),
      timeout,
    );
    await removeButton.click();
  }

  // Last remaining duration cannot be removed
  const lastRemoveButton = await driver.wait(
    until.elementLocated(By.css('button[aria-label="Remove 7 Minutes"]')),
    timeout,
  );
  assert.equal(await lastRemoveButton.isEnabled(), false);

  // Verify persistence across reload (none of the rapidly removed chips return)
  await openOptions(driver, optionsUrl);
  const chips = await driver.findElements(By.css('.pause-durations__chip-label'));
  assert.equal(chips.length, 1);
  assert.equal(await chips[0].getText(), '7 Minutes');

  // Verify popup displays the single custom pause button in a 1-column grid
  await openPopup(driver, popupUrl);
  await driver.wait(until.elementLocated(By.css('.duration-buttons__grid--cols-1')), timeout);
  const pauseButtons = await driver.findElements(By.css('.button--pause'));
  assert.equal(pauseButtons.length, 1);
  assert.equal(await pauseButtons[0].getText(), '7 Minutes');

  // Verify max limit of 12 pause durations hides the add form
  await openOptions(driver, optionsUrl);
  await clickButton(driver, '+ Add');
  const extraMinutes = ['1', '2', '3', '4', '5', '6', '8', '9', '10', '11', '12'];
  for (const mins of extraMinutes) {
    const input = await driver.findElement(By.id('pauseDurationAmount'));
    await input.clear();
    await input.sendKeys(mins);
    await clickButton(driver, 'Add');
  }
  await waitForText(driver, By.css('.pause-durations__hint'), 'Maximum of 12 pause durations reached.');
  assert.equal((await driver.findElements(By.id('pauseDurationAmount'))).length, 0);
  assert.equal((await driver.findElements(By.css('.pause-durations__add-toggle'))).length, 0);

  // Reset defaults from options page
  await clickButton(driver, 'Reset defaults');
  await driver.wait(async () => (
    (await driver.findElements(By.css('.pause-durations__chip'))).length === 6
  ), timeout);
}

async function assertPopupControlsAndPauseFlow(driver, optionsUrl, popupUrl, targetUrl) {
  await disableDelayBeforeStopping(driver, optionsUrl);
  await openOptions(driver, optionsUrl);
  await addSite(driver, 'localhost');

  const mainTab = await driver.getWindowHandle();
  await driver.switchTo().newWindow('tab');
  const targetTab = await driver.getWindowHandle();
  await assertBlocked(driver, targetUrl);

  // Popup On/Off segmented toggle
  await driver.switchTo().window(mainTab);
  await openPopup(driver, popupUrl);
  await saveScreenshot(driver, 'popup-on.png');

  await driver.findElement(By.css('label[for="off"]')).click();
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is off');
  assert.equal((await driver.findElements(By.css('.button--pause-disabled'))).length, 6);

  await driver.switchTo().window(targetTab);
  await driver.wait(until.elementLocated(By.id('loaded')), timeout);
  assert.equal(await driver.getCurrentUrl(), targetUrl);

  await driver.switchTo().window(mainTab);
  await driver.findElement(By.css('label[for="on"]')).click();
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is on');

  await driver.switchTo().window(targetTab);
  await driver.wait(async () => (await driver.getCurrentUrl()).includes('/resources/redirect.html?'), timeout);

  // Popup Pause & Cancel Pause
  await driver.switchTo().window(mainTab);
  await clickButton(driver, '5 Minutes');
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is paused');
  await waitForText(driver, By.css('.button--unpause'), 'Cancel pause');
  await saveScreenshot(driver, 'popup-paused.png');

  await driver.switchTo().window(targetTab);
  await driver.wait(until.elementLocated(By.id('loaded')), timeout);
  assert.equal(await driver.getCurrentUrl(), targetUrl);

  await driver.switchTo().window(mainTab);
  await driver.findElement(By.css('.button--unpause')).click();
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is on');

  // Switching directly from PAUSED to OFF via segmented toggle clears countdown cleanly
  await clickButton(driver, '5 Minutes');
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is paused');
  await driver.findElement(By.css('label[for="off"]')).click();
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is off');
  assert.equal((await driver.findElements(By.css('.button--unpause'))).length, 0);
  await driver.findElement(By.css('label[for="on"]')).click();
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is on');

  await driver.switchTo().window(targetTab);
  await driver.wait(async () => (await driver.getCurrentUrl()).includes('/resources/redirect.html?'), timeout);

  // Automatic pause expiration re-blocks open tabs
  await driver.switchTo().window(mainTab);
  await runInExtension(driver, function shortPause() {
    const done = arguments[arguments.length - 1];
    browser.runtime.sendMessage({ type: 'pauseBlocker', duration: 2 })
      .then(() => done(null), (error) => done(error.message));
  });
  await driver.switchTo().window(targetTab);
  await driver.wait(until.elementLocated(By.id('loaded')), timeout);
  await driver.wait(async () => (await driver.getCurrentUrl()).includes('/resources/redirect.html?'), timeout);
}

async function assertWaitBeforeStopping(driver, optionsUrl, popupUrl, targetUrl) {
  await openOptions(driver, optionsUrl);
  await addSite(driver, 'localhost');

  // Wait-before-stopping in popup: cancel keeps blocker on, completion pauses
  await openPopup(driver, popupUrl);
  await clickButton(driver, '5 Minutes');
  await waitForText(driver, By.css('.wait-section__label'), 'Pausing for 5 Minutes');
  await driver.findElement(By.css('.button--cancel-wait')).click();
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is on');

  await clickButton(driver, '5 Minutes');
  await waitForText(driver, By.css('.wait-section__label'), 'Pausing for 5 Minutes');
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is paused');
  await driver.findElement(By.css('.button--unpause')).click();
  await waitForText(driver, By.css('.status-card__title'), 'Blocker is on');

  // Options wait modal for Delete and unchecking subdomain blocking (cancel preserves state)
  await openOptions(driver, optionsUrl);
  await clickButton(driver, 'Remove');
  await waitForText(driver, By.css('.wait-section__label'), 'Removing localhost');
  const activeModalButtonText = await driver.executeScript(() => (
    document.activeElement && document.activeElement.closest('.wait-modal')
      ? document.activeElement.textContent.trim()
      : null
  ));
  assert.equal(activeModalButtonText, 'Cancel');
  await clickButton(driver, 'Cancel');
  await driver.wait(async () => (
    (await driver.findElements(By.css('.wait-modal'))).length === 0
  ), timeout);
  await waitForText(driver, By.css('.blocklist__list'), 'localhost');

  const localhostScope = By.css('input[aria-label="Include subdomains for localhost"]');
  await driver.findElement(localhostScope).click();
  await waitForText(driver, By.css('.wait-section__label'), 'Allowing subdomains of localhost');
  await clickButton(driver, 'Cancel');
  await driver.wait(async () => (
    (await driver.findElements(By.css('.wait-modal'))).length === 0
  ), timeout);
  assert.equal(await driver.findElement(localhostScope).isSelected(), true);

  // Without the delay, removing a site takes effect immediately
  await disableDelayBeforeStopping(driver, optionsUrl);
  await openOptions(driver, optionsUrl);
  await clickButton(driver, 'Remove');
  await driver.wait(async () => {
    const list = await driver.findElement(By.css('.blocklist__list'));
    return !(await list.getText()).includes('localhost');
  }, timeout);

  await assertAccessible(driver, targetUrl);
}

async function assertOptionsWaitPausesWhenTabUnfocused(driver, optionsUrl) {
  await openOptions(driver, optionsUrl);
  const optionsTab = await driver.getWindowHandle();
  await driver.switchTo().newWindow('tab');
  const otherTab = await driver.getWindowHandle();

  await driver.switchTo().window(optionsTab);
  await clickButton(driver, 'Turn blocker off');
  await waitForText(driver, By.css('.wait-section__label'), 'Turning blocker off');

  // Switch away for longer than the 3s wait: action must remain pending while unfocused
  await driver.switchTo().window(otherTab);
  await driver.sleep(3500);

  // Returning to the options tab should still show the wait modal (not turned off yet)
  await driver.switchTo().window(optionsTab);
  assert.equal((await driver.findElements(By.css('.wait-modal'))).length, 1);
  await waitForText(driver, By.css('.extension-status__title'), 'Blocker is on');

  // Staying focused on the options tab allows the countdown to finish
  await waitForText(driver, By.css('.extension-status__title'), 'Blocker is off');
  assert.equal((await driver.findElements(By.css('.wait-modal'))).length, 0);
}

async function assertToolbarPopupDomainActions(driver, addonId, optionsUrl, targetUrl) {
  const root = new URL(targetUrl);
  root.hostname = 'youtube.localhost';
  const music = new URL(root);
  music.hostname = 'music.youtube.localhost';

  await disableDelayBeforeStopping(driver, optionsUrl);
  await openOptions(driver, optionsUrl);
  const optionsTab = await driver.getWindowHandle();
  await driver.switchTo().newWindow('tab');
  const siteTab = await driver.getWindowHandle();

  // 1. Block current site from real toolbar popup
  await assertAccessible(driver, root.href);
  await openToolbarPopup(driver, addonId);
  await waitForToolbarPopupText(driver, optionsTab, '.button-add', 'Block youtube.localhost');
  await clickToolbarPopupElement(driver, optionsTab, '.button-add');
  await waitForToolbarPopupText(driver, optionsTab, '.button-remove', 'Allow youtube.localhost');
  await closeToolbarPopup(driver);

  await driver.switchTo().window(siteTab);
  await assertBlocked(driver, root.href);

  // 2. Parent-blocked subdomain shows "Manage block of youtube.localhost" and opens options
  await assertBlocked(driver, music.href);
  await openToolbarPopup(driver, addonId);
  await waitForToolbarPopupText(driver, optionsTab, '.button-manage', 'Manage block of youtube.localhost');
  await clickToolbarPopupElement(driver, optionsTab, '.button-manage');
  await closeToolbarPopup(driver);

  // 3. Allow blocked site directly from real toolbar popup on the redirect page
  await driver.switchTo().window(siteTab);
  await assertBlocked(driver, root.href);
  await openToolbarPopup(driver, addonId);
  await waitForToolbarPopupText(driver, optionsTab, '.button-remove', 'Allow youtube.localhost');
  await clickToolbarPopupElement(driver, optionsTab, '.button-remove');
  await waitForToolbarPopupText(driver, optionsTab, '.button-add', 'Block youtube.localhost');
  await closeToolbarPopup(driver);

  await driver.switchTo().window(siteTab);
  await assertAccessible(driver, root.href);

  // 4. Settings cog in toolbar popup switches to / opens options page
  await openToolbarPopup(driver, addonId);
  await waitForToolbarPopupText(driver, optionsTab, '.status-card__title', 'Blocker is on');
  await clickToolbarPopupElement(driver, optionsTab, '.header__options');
  await closeToolbarPopup(driver);
}

async function assertCrossTabSyncAndDelayedToolbarFlows(driver, addonId, optionsUrl, targetUrl) {
  const root = new URL(targetUrl);
  root.hostname = 'youtube.localhost';

  // Open Options while blocker is OFF and delayBeforeStopping is ON
  await disableDelayBeforeStopping(driver, optionsUrl);
  await openOptions(driver, optionsUrl);
  await clickButton(driver, 'Turn blocker off');
  await waitForText(driver, By.css('.extension-status__title'), 'Blocker is off');
  await setCheckbox(driver, 'delayBeforeStopping', true);
  const optionsTab = await driver.getWindowHandle();

  // From another tab, turn blocker ON and block youtube.localhost via real toolbar popup
  await driver.switchTo().newWindow('tab');
  const siteTab = await driver.getWindowHandle();
  await assertAccessible(driver, root.href);

  await openToolbarPopup(driver, addonId);
  await waitForToolbarPopupText(driver, optionsTab, '.status-card__title', 'Blocker is off');
  await clickToolbarPopupElement(driver, optionsTab, 'label[for="on"]');
  await waitForToolbarPopupText(driver, optionsTab, '.status-card__title', 'Blocker is on');
  await waitForToolbarPopupText(driver, optionsTab, '.button-add', 'Block youtube.localhost');
  await clickToolbarPopupElement(driver, optionsTab, '.button-add');
  await waitForToolbarPopupText(driver, optionsTab, '.button-remove', 'Allow youtube.localhost');
  await closeToolbarPopup(driver);

  // Switch back to the UNRELOADED Options tab: status & blocklist synced live, and Delete enforces wait
  await driver.switchTo().window(optionsTab);
  await waitForText(driver, By.css('.extension-status__title'), 'Blocker is on');
  await waitForText(driver, By.css('.blocklist__list'), 'youtube.localhost');
  await clickButton(driver, 'Remove');
  await waitForText(driver, By.css('.wait-section__label'), 'Removing youtube.localhost');
  await clickButton(driver, 'Cancel');
  await driver.wait(async () => (
    (await driver.findElements(By.css('.wait-modal'))).length === 0
  ), timeout);

  // Delayed Allow in real toolbar popup hides settings cog, completes after 3s, and unblocks site
  await driver.switchTo().window(siteTab);
  await assertBlocked(driver, root.href);
  await openToolbarPopup(driver, addonId);
  await waitForToolbarPopupText(driver, optionsTab, '.button-remove', 'Allow youtube.localhost');
  await clickToolbarPopupElement(driver, optionsTab, '.button-remove');
  await waitForToolbarPopupText(driver, optionsTab, '.wait-section__label', 'Allowing youtube.localhost');
  assert.equal(await hasToolbarPopupElement(driver, optionsTab, '.header__options'), false);
  // Keep siteTab active while the 3s countdown finishes so DomainButton remounts for youtube.localhost
  await driver.switchTo().window(siteTab);
  await driver.sleep(3400);
  await waitForToolbarPopupText(driver, optionsTab, '.button-add', 'Block youtube.localhost');
  await closeToolbarPopup(driver);

  await driver.switchTo().window(siteTab);
  await assertAccessible(driver, root.href);

  // Second bypass attempt escalates wait duration from 3s to 5s
  await openToolbarPopup(driver, addonId);
  await waitForToolbarPopupText(driver, optionsTab, '.status-card__title', 'Blocker is on');
  await clickToolbarPopupElement(driver, optionsTab, 'label[for="off"]');
  await waitForToolbarPopupText(driver, optionsTab, '.wait-section__label', 'Turning blocker off');
  const escalatedLabel = await getToolbarPopupText(driver, optionsTab, '.wait-section__label');
  assert.match(escalatedLabel, /in [45]s\.\.\./);
  await clickToolbarPopupElement(driver, optionsTab, '.button--cancel-wait');
  await waitForToolbarPopupText(driver, optionsTab, '.status-card__title', 'Blocker is on');
  await closeToolbarPopup(driver);
}

async function setSubdomainScope(driver, checked) {
  const locator = By.css('input[aria-label="Include subdomains for youtube.localhost"]');
  const checkbox = await driver.wait(until.elementLocated(locator), timeout);
  if ((await checkbox.isSelected()) !== checked) {
    await checkbox.click();
  }
  await driver.wait(async () => {
    const current = await driver.findElement(locator);
    return (await current.isEnabled()) && (await current.isSelected()) === checked;
  }, timeout);
}

async function assertSubdomainBlocking(driver, optionsUrl, targetUrl) {
  const root = new URL(targetUrl);
  root.hostname = 'youtube.localhost';
  const www = new URL(root);
  www.hostname = 'www.youtube.localhost';
  const music = new URL(root);
  music.hostname = 'music.youtube.localhost';
  const nested = new URL(root);
  nested.hostname = 'nested.music.youtube.localhost';

  await disableDelayBeforeStopping(driver, optionsUrl);
  await openOptions(driver, optionsUrl);
  await addSite(driver, 'youtube.localhost');
  const checkbox = By.css('input[aria-label="Include subdomains for youtube.localhost"]');
  assert.equal(await driver.findElement(checkbox).isSelected(), true);
  await waitForText(driver, By.css('.header__link'), 'v1.6.0');

  // Legacy entries without a subdomain setting default to blocking subdomains
  await runInExtension(driver, function legacyEntry() {
    const done = arguments[arguments.length - 1];
    browser.storage.local.get('sites').then(({ sites }) => {
      sites.forEach((site) => { delete site.includeSubdomains; });
      return browser.storage.local.set({ sites });
    }).then(() => done(null), (error) => done(error.message));
  });
  await openOptions(driver, optionsUrl);
  assert.equal(await driver.findElement(checkbox).isSelected(), true);
  const optionsTab = await driver.getWindowHandle();
  await driver.switchTo().newWindow('tab');
  const targetTab = await driver.getWindowHandle();
  await assertBlocked(driver, root.href);
  await assertBlocked(driver, www.href);
  await assertBlocked(driver, nested.href);
  await assertBlocked(driver, music.href);

  // Narrowing the rule restores blocked subdomains live and persists
  await driver.switchTo().window(optionsTab);
  await setSubdomainScope(driver, false);
  await driver.switchTo().window(targetTab);
  await driver.wait(until.elementLocated(By.id('loaded')), timeout);
  assert.equal(await driver.getCurrentUrl(), music.href);
  await assertAccessible(driver, nested.href);
  await assertBlocked(driver, root.href);
  await assertBlocked(driver, www.href);
  await driver.switchTo().window(optionsTab);
  await openOptions(driver, optionsUrl);
  assert.equal(await driver.findElement(checkbox).isSelected(), false);

  // Domain-only rules persist after stopping and restarting the blocker
  await clickButton(driver, 'Turn blocker off');
  await waitForText(driver, By.css('.extension-status__title'), 'Blocker is off');
  await driver.switchTo().window(targetTab);
  await assertAccessible(driver, music.href);
  await driver.switchTo().window(optionsTab);
  await clickButton(driver, 'Turn blocker on');
  await waitForText(driver, By.css('.extension-status__title'), 'Blocker is on');
  await driver.switchTo().window(targetTab);
  await assertAccessible(driver, music.href);

  // Widening the rule blocks open subdomains live
  await driver.switchTo().window(optionsTab);
  await setSubdomainScope(driver, true);
  await driver.switchTo().window(targetTab);
  await driver.wait(async () => (await driver.getCurrentUrl()).includes('/resources/redirect.html?'), timeout);
  assert.equal(new URL(await driver.getCurrentUrl()).searchParams.get('target'), music.href);

  // Scope changes during a pause take effect after resuming
  await driver.switchTo().window(optionsTab);
  await runInExtension(driver, function pause() {
    const done = arguments[arguments.length - 1];
    browser.runtime.sendMessage({ type: 'pauseBlocker', duration: 60 })
      .then(() => done(null), (error) => done(error.message));
  });
  await setSubdomainScope(driver, false);
  await driver.switchTo().window(targetTab);
  await assertAccessible(driver, root.href);
  await assertAccessible(driver, music.href);
  await driver.switchTo().window(optionsTab);
  await runInExtension(driver, function resume() {
    const done = arguments[arguments.length - 1];
    browser.runtime.sendMessage({ type: 'unpauseBlocker' })
      .then(() => done(null), (error) => done(error.message));
  });
  await driver.switchTo().window(targetTab);
  await assertAccessible(driver, music.href);
  await assertBlocked(driver, root.href);
  await assertBlocked(driver, www.href);

  await driver.switchTo().window(optionsTab);
  await openOptions(driver, optionsUrl);
  assert.equal(await driver.findElement(checkbox).isSelected(), false);
  await saveScreenshot(driver, 'options-desktop.png');
  await driver.manage().window().setRect({ width: 390, height: 844 });
  await saveScreenshot(driver, 'options-mobile.png');
}

// Every group runs in its own Firefox profile, so groups must not rely on state left by another one.
// The slowest groups come first to keep the total time down.
const groups = [
  {
    name: 'Options wait countdown pauses while tab is unfocused and resumes on return',
    run: ({ driver, optionsUrl }) => assertOptionsWaitPausesWhenTabUnfocused(driver, optionsUrl),
  },
  {
    name: 'Cross-tab live sync and delayed toolbar popup flows',
    run: ({
      driver, addonId, optionsUrl, targetUrl,
    }) => assertCrossTabSyncAndDelayedToolbarFlows(driver, addonId, optionsUrl, targetUrl),
  },
  {
    name: 'Wait before stopping in popup & options',
    run: ({
      driver, optionsUrl, popupUrl, targetUrl,
    }) => assertWaitBeforeStopping(driver, optionsUrl, popupUrl, targetUrl),
  },
  {
    name: 'Options page settings & popup visibility',
    run: ({ driver, optionsUrl, popupUrl }) => assertOptionsPage(driver, optionsUrl, popupUrl),
  },
  {
    name: 'Popup on/off toggle, pause/unpause, and auto-expiry',
    run: ({
      driver, optionsUrl, popupUrl, targetUrl,
    }) => assertPopupControlsAndPauseFlow(driver, optionsUrl, popupUrl, targetUrl),
  },
  {
    name: 'Subdomain blocking, legacy migration, and live tab updates',
    run: ({ driver, optionsUrl, targetUrl }) => assertSubdomainBlocking(driver, optionsUrl, targetUrl),
  },
  {
    name: 'Custom pause durations in options & popup',
    run: ({ driver, optionsUrl, popupUrl }) => assertCustomPauseDurations(driver, optionsUrl, popupUrl),
  },
  {
    name: 'Toolbar popup block/allow site, parent-block manage, and settings cog',
    run: ({
      driver, addonId, optionsUrl, targetUrl,
    }) => assertToolbarPopupDomainActions(driver, addonId, optionsUrl, targetUrl),
  },
];

function getConcurrency() {
  const requested = Number(process.env.E2E_JOBS);
  if (Number.isInteger(requested) && requested > 0) {
    return Math.min(requested, groups.length);
  }

  // Groups mostly wait on countdowns, so two browsers are fine even on small machines
  return Math.min(Math.max(2, Math.floor(os.availableParallelism() / 2)), groups.length);
}

function createFirefoxOptions() {
  return new firefox.Options()
    .addArguments('-headless')
    .setPreference('ui.popup.disable_autohide', true)
    .setPreference('network.dns.localDomains', 'youtube.localhost,www.youtube.localhost,music.youtube.localhost,nested.music.youtube.localhost')
    .windowSize({ width: 1280, height: 900 });
}

async function startFirefox({ driverPath, browserPath }) {
  const options = createFirefoxOptions();
  if (browserPath) {
    options.setBinary(browserPath);
  }

  const driver = await new Builder()
    .forBrowser('firefox')
    .setFirefoxOptions(options)
    .setFirefoxService(new firefox.ServiceBuilder(driverPath).addArguments('--allow-system-access'))
    .build();

  // Selenium polls every 200ms by default, which adds up across the many short waits
  const wait = driver.wait.bind(driver);
  driver.wait = (condition, ms, message, interval = pollInterval) => (
    wait(condition, ms, message, interval)
  );

  return driver;
}

async function waitForInstallDefaults(driver, optionsUrl) {
  await openOptions(driver, optionsUrl);
  await driver.wait(() => driver.executeAsyncScript(function hasDefaults() {
    const done = arguments[arguments.length - 1];
    browser.storage.local.get(['sites', 'extensionSettings', 'status'])
      .then((storage) => done(Object.keys(storage).length === 3), () => done(false));
  }), timeout, 'Timed out waiting for the extension to store its install defaults');
}

async function saveFailureArtifacts(driver, name) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  try {
    await saveScreenshot(driver, `failure-${slug}.png`);
    const diagnostics = [
      `URL: ${await driver.getCurrentUrl()}`,
      '',
      await driver.findElement(By.css('body')).getText(),
    ].join('\n');
    await fs.writeFile(path.join(resultsPath, `failure-${slug}.txt`), diagnostics);
  } catch (artifactError) {
    console.error('Could not save Firefox failure artifacts:', artifactError);
  }
}

async function runGroup({ name, run }, binaryPaths, targetUrl) {
  const start = Date.now();
  const elapsed = () => `${((Date.now() - start) / 1000).toFixed(2)}s`;
  let driver;

  try {
    driver = await startFirefox(binaryPaths);
    const addonId = await driver.installAddon(extensionPath, true);
    const optionsUrl = await getExtensionUrl(driver, addonId, 'options.html');
    const popupUrl = await getExtensionUrl(driver, addonId, 'popup.html');
    await waitForInstallDefaults(driver, optionsUrl);

    await run({
      driver, addonId, optionsUrl, popupUrl, targetUrl,
    });
    console.log(`✓ ${name} (${elapsed()})`);
    return true;
  } catch (error) {
    console.error(`✗ ${name} (${elapsed()})`);
    console.error(error);
    if (driver) {
      await saveFailureArtifacts(driver, name);
    }
    return false;
  } finally {
    if (driver) {
      await driver.quit();
    }
  }
}

async function main() {
  await fs.rm(resultsPath, { recursive: true, force: true });

  // Resolved once so parallel sessions do not race to download GeckoDriver
  const binaryPaths = getBinaryPaths(createFirefoxOptions());
  const { server, url: targetUrl } = await startTestServer();
  const queue = [...groups];
  let failures = 0;

  async function runQueuedGroups() {
    while (queue.length > 0) {
      if (!(await runGroup(queue.shift(), binaryPaths, targetUrl))) {
        failures += 1;
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: getConcurrency() }, runQueuedGroups));
  } finally {
    await closeServer(server);
  }

  if (failures > 0) {
    throw new Error(`${failures} of ${groups.length} E2E groups failed.`);
  }
  console.log('Firefox extension E2E suite passed.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
