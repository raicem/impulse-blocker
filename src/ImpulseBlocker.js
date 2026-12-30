import dayjs from "dayjs";

import extensionStatus from "./enums/extensionStatus";
import Website from "./storage/Website";
import PopupIcon from "./PopupIcon";
import {
  createMatchPatterns,
  getBlockedPageTarget,
  redirectToBlockedPage,
  siteMatchesDomain,
} from "./utils/functions";

class ImpulseBlocker {
  constructor(storageHandler) {
    this.storageHandler = storageHandler;
    this.pauseTimer = null;
    this.operationQueue = Promise.resolve();
    this.attachedPatternsKey = null;

    this.boot = this.boot.bind(this);
    this.enqueueOperation = this.enqueueOperation.bind(this);
    this.onStorageUpdated = this.onStorageUpdated.bind(this);
    this.getState = this.getState.bind(this);
    this.updateStatus = this.updateStatus.bind(this);
    this.start = this.start.bind(this);
    this.stop = this.stop.bind(this);
    this.getBlockedDomains = this.getBlockedDomains.bind(this);
    this.refreshBlockedTabs = this.refreshBlockedTabs.bind(this);
    this.enableBlockedTabs = this.enableBlockedTabs.bind(this);
    this.clearPauseTimer = this.clearPauseTimer.bind(this);
  }

  static normalizeDomain(domain) {
    const trimmedDomain = domain.trim();
    const hasProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmedDomain);

    if (hasProtocol && !/^https?:\/\//i.test(trimmedDomain)) {
      throw new Error(`Unsupported domain: ${domain}`);
    }

    const url = new URL(
      hasProtocol ? trimmedDomain : `https://${trimmedDomain}`,
    );

    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error(`Unsupported domain protocol: ${url.protocol}`);
    }

    const hostname = url.hostname
      .replace(/^\*\./, "")
      .replace(/^www\./i, "")
      .replace(/\.$/, "")
      .toLowerCase();

    if (!hostname) {
      throw new Error("Domain cannot be empty");
    }

    if (hostname.includes("*")) {
      throw new Error(`Unsupported wildcard domain: ${domain}`);
    }

    return hostname;
  }

  static normalizeStoredDomain(domain) {
    try {
      return ImpulseBlocker.normalizeDomain(domain);
    } catch (e) {
      return domain;
    }
  }

  clearPauseTimer() {
    if (this.pauseTimer !== null) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
  }

  enqueueOperation(operation) {
    const result = this.operationQueue.then(() => operation());
    this.operationQueue = result.catch(() => {});
    return result;
  }

  boot() {
    browser.storage.onChanged.addListener(this.onStorageUpdated);

    return this.storageHandler.getStatus().then(async ({ status }) => {
      if (status === extensionStatus.ON) {
        return this.start(false);
      }

      if (status === extensionStatus.OFF) {
        return this.stop(false);
      }

      if (status === extensionStatus.PAUSED) {
        /* pausedUntil format is 2021-01-10T11:52:32.067Z */
        return this.storageHandler.getPausedUntil().then(({ pausedUntil }) => {
          if (!pausedUntil) {
            return this.start();
          }

          const pausedUntilParsed = dayjs(pausedUntil);

          const differenceFromNow = pausedUntilParsed.diff(dayjs(), "second");

          if (differenceFromNow < 0) {
            return this.start();
          }

          return this.pause(differenceFromNow, false);
        });
      }

      return this.start(false);
    });
  }

  attachWebRequestListener() {
    return this.storageHandler.getBlockedWebsites().then(({ sites = [] }) => {
      const normalizedSites = sites.reduce((accumulator, site) => {
        try {
          return [
            ...accumulator,
            { ...site, domain: ImpulseBlocker.normalizeDomain(site.domain) },
          ];
        } catch (e) {
          return accumulator;
        }
      }, []);
      const domainsToBlock = createMatchPatterns(normalizedSites);
      const patternsKey = JSON.stringify(domainsToBlock);

      if (this.attachedPatternsKey === patternsKey) {
        return true;
      }

      browser.webRequest.onBeforeRequest.removeListener(redirectToBlockedPage);

      if (domainsToBlock.length > 0) {
        browser.webRequest.onBeforeRequest.addListener(
          redirectToBlockedPage,
          { urls: domainsToBlock, types: ["main_frame"] },
          ["blocking"],
        );
      }

      this.attachedPatternsKey = patternsKey;

      return true;
    });
  }

  onStorageUpdated(changes) {
    if (changes.sites === undefined) {
      return Promise.resolve("No need for action");
    }

    return this.enqueueOperation(() => this.storageHandler.getStatus().then(({ status }) => {
      if (status === extensionStatus.ON) {
        return this.attachWebRequestListener();
      }

      return "No need for action";
    }));
  }

  stop(setStatus = true) {
    return this.enqueueOperation(async () => {
      this.clearPauseTimer();

      if (setStatus) {
        await this.storageHandler.setStatus(extensionStatus.OFF);
      }

      await browser.webRequest.onBeforeRequest.removeListener(
        redirectToBlockedPage,
      );
      this.attachedPatternsKey = null;
      await PopupIcon.off();
      await this.enableBlockedTabs();
    });
  }

  start(setStatus = true) {
    return this.enqueueOperation(async () => {
      this.clearPauseTimer();

      if (setStatus) {
        await this.storageHandler.setStatus(extensionStatus.ON);
      }

      await this.attachWebRequestListener();
      await PopupIcon.on();
      await this.refreshBlockedTabs();
    });
  }

  // Refreshes all tabs which are in the block list
  // This triggers the Impulse Blocker window if they should be blocked
  // Intended when starting the blocker or coming back from a pause
  async refreshBlockedTabs() {
    // Get a list of open tabs which are in the block list
    const allTabs = await browser.tabs.query({});
    const sites = await this.getBlockedSites();
    const tabsToRefresh = allTabs.filter((tab) => {
      if (!tab.url || tab.discarded) {
        return false;
      }
      try {
        const tabDomain = ImpulseBlocker.normalizeDomain(tab.url);

        return sites.some((site) => siteMatchesDomain(site, tabDomain));
      } catch (e) {
        // Invalid URL, skip this tab
        return false;
      }
    });

    // Refresh each tab with a blocked domain
    // Tabs can close between querying and reloading; one failure must not stop the others.
    await Promise.allSettled(tabsToRefresh.map((tab) => browser.tabs.reload(tab.id)));
  }
 
  // Finds all active Impulse Blocker windows (sites in a blocked state) and replaces them with the site they are blocking
  // Intended for automatically removing all the blocks from windows (during a pause or after turning blocker off)
  async enableBlockedTabs(onlyUnblocked = false) {
    const allTabs = await browser.tabs.query({});
    const sites = onlyUnblocked ? await this.getBlockedSites() : [];
    await Promise.allSettled(allTabs.map((tab) => {
      if (!tab.url || tab.discarded) {
        return;
      }
      try {
        const target = getBlockedPageTarget(tab.url);
        if (!target) {
          return;
        }
        const targetDomain = ImpulseBlocker.normalizeDomain(target);
        if (onlyUnblocked && sites.some((site) => siteMatchesDomain(site, targetDomain))) {
          return;
        }
        return browser.tabs.update(tab.id, { loadReplace: true, url: target });
      } catch (e) {
        return;
      }
    }));
  }

  pause(duration = 60 * 5, setStatus = true) {
    return this.enqueueOperation(async () => {
      this.clearPauseTimer();
      browser.webRequest.onBeforeRequest.removeListener(redirectToBlockedPage);
      this.attachedPatternsKey = null;

      const pausedUntil = dayjs().add(duration, "seconds");

      if (setStatus) {
        await this.storageHandler.setStatus(extensionStatus.PAUSED);
      }

      await this.storageHandler.setPausedUntil(pausedUntil);
      await PopupIcon.off();
      await this.enableBlockedTabs();

      this.clearPauseTimer();
      this.pauseTimer = setTimeout(() => {
        this.pauseTimer = null;
        this.start();
      }, 1000 * duration);
    });
  }

  getTodaysBypassAttemptCount() {
    const today = dayjs().format("YYYY-MM-DD");

    return this.storageHandler.getBypassAttemptCount().then((storage) => {
      const { bypassAttemptCount, bypassAttemptCountDate } = storage;

      if (bypassAttemptCountDate !== today) {
        return 0;
      }

      return bypassAttemptCount || 0;
    });
  }

  incrementTodaysBypassAttemptCount() {
    return this.enqueueOperation(() => {
      const today = dayjs().format("YYYY-MM-DD");

      return this.storageHandler.getBypassAttemptCount().then((storage) => {
        const { bypassAttemptCount, bypassAttemptCountDate } = storage;
        const countToday = bypassAttemptCountDate === today ? bypassAttemptCount || 0 : 0;
        const nextCount = countToday + 1;

        return this.storageHandler
          .setBypassAttemptCount(nextCount, today)
          .then(() => nextCount);
      });
    });
  }

  isDomainBlocked(domainToCheck) {
    return this.getMatchingBlockedDomains(domainToCheck).then((domains) => domains.length > 0);
  }

  getMatchingBlockedDomains(domainToCheck) {
    let normalizedDomainToCheck;

    try {
      normalizedDomainToCheck = ImpulseBlocker.normalizeDomain(domainToCheck);
    } catch (e) {
      return Promise.resolve([]);
    }

    return this.getBlockedSites().then((sites) => sites
      .filter((site) => siteMatchesDomain(site, normalizedDomainToCheck))
      .map((site) => site.domain));
  }

  getBlockedDomains() {
    return this.getBlockedSites().then((sites) => sites.map((site) => site.domain));
  }

  getBlockedSites() {
    return this.storageHandler.getBlockedWebsites().then(({ sites = [] }) => {
      const uniqueSites = new Map();
      sites.forEach((site) => {
        const domain = ImpulseBlocker.normalizeStoredDomain(site.domain);
        const previous = uniqueSites.get(domain);
        // Duplicate legacy entries must retain the broadest saved scope.
        const includeSubdomains = site.includeSubdomains !== false || (
          previous !== undefined && previous.includeSubdomains
        );
        uniqueSites.set(domain, {
          ...site,
          domain,
          includeSubdomains,
        });
      });
      return Array.from(uniqueSites.values());
    });
  }

  updateSubdomainBlocking(domain, includeSubdomains) {
    if (typeof includeSubdomains !== 'boolean') {
      return Promise.reject(new Error('Include subdomains must be a boolean'));
    }

    let normalizedDomain;
    try {
      normalizedDomain = ImpulseBlocker.normalizeDomain(domain);
    } catch (e) {
      return Promise.reject(e);
    }

    return this.enqueueOperation(async () => {
      const { sites = [] } = await this.storageHandler.getBlockedWebsites();
      const updatedSites = sites.map((site) => (
        ImpulseBlocker.normalizeStoredDomain(site.domain) === normalizedDomain
          ? { ...site, includeSubdomains }
          : site
      ));
      await this.storageHandler.setBlockedWebsites(updatedSites);

      const { status } = await this.storageHandler.getStatus();
      if (status === extensionStatus.ON) {
        await this.attachWebRequestListener();
        await this.enableBlockedTabs(true);
        await this.refreshBlockedTabs();
      }
      return this.getBlockedSites();
    });
  }

  getState() {
    const promises = [
      this.storageHandler.getStatus(),
      this.storageHandler.getSettings(),
      this.storageHandler.getPausedUntil(),
      this.getTodaysBypassAttemptCount(),
    ];

    return Promise.all(promises).then((results) => ({
      extensionStatus: results[0].status,
      extensionSettings: results[1].extensionSettings,
      pausedUntil: results[2].pausedUntil,
      bypassAttemptCount: results[3],
    }));
  }

  updateStatus(newStatus) {
    if (newStatus === extensionStatus.OFF) {
      return this.stop();
    }

    if (newStatus === extensionStatus.ON) {
      return this.start();
    }

    return Promise.reject(new Error(`Unknown status: ${newStatus}`));
  }

  addToBlockList(domain) {
    let domainToBlock;

    try {
      domainToBlock = ImpulseBlocker.normalizeDomain(domain);
    } catch (e) {
      return Promise.reject(e);
    }

    return this.enqueueOperation(() => this.storageHandler
      .getBlockedWebsites()
      .then(({ sites = [] }) => {
        const alreadyBlocked = sites.some((site) => (
          ImpulseBlocker.normalizeStoredDomain(site.domain) === domainToBlock
        ));
        if (alreadyBlocked) {
          return domainToBlock;
        }

        const updatedWebsites = [...sites, Website.create(domainToBlock)];

        return this.storageHandler
          .setBlockedWebsites(updatedWebsites)
          .then(() => domainToBlock);
      }));
  }

  removeFromBlockList(domain) {
    let normalizedDomainToRemove = null;

    try {
      normalizedDomainToRemove = ImpulseBlocker.normalizeDomain(domain);
    } catch (e) {
      // Malformed entries saved by older versions must still be removable.
    }

    return this.enqueueOperation(() => this.storageHandler
      .getBlockedWebsites()
      .then(({ sites = [] }) => {
        const updatedWebsites = sites.filter((website) => {
          let normalizedStoredDomain = null;

          try {
            normalizedStoredDomain = ImpulseBlocker.normalizeDomain(website.domain);
          } catch (e) {
            return website.domain !== domain;
          }

          return (
            normalizedDomainToRemove === null
            || normalizedStoredDomain !== normalizedDomainToRemove
          );
        });

        return this.storageHandler.setBlockedWebsites(updatedWebsites);
      }));
  }

  updateSetting(key, value) {
    return this.storageHandler.updateSetting(key, value);
  }
}

export default ImpulseBlocker;
