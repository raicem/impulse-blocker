import React from 'react';
import dayjs from 'dayjs';

import ExtensionStatusTypes from '../../enums/extensionStatus';
import MessageTypes from '../../enums/messages';
import SettingTypes from '../../enums/settings';
import { getWaitDurationMs } from '../../utils/waitDuration';
import WaitCountdown from '../../components/WaitCountdown';
import DomainListItem from './DomainListItem';
import SettingsSection from './SettingsSection';
import ExtensionStatus from './ExtensionStatus';

export default class Options extends React.Component {
  constructor(props) {
    super(props);

    this.state = {
      value: '',
      blockedSites: [],
      extensionStatus: null,
      pausedUntil: null,
      bypassAttemptCount: 0,
      extensionSettings: [],
      savingDomain: null,
      pendingAction: null,
      error: '',
    };

    this.dailyStatusTimer = null;
    this.mounted = false;
    this.pendingSettingsUpdates = 0;

    this.handleSubmit = this.handleSubmit.bind(this);
    this.handleChange = this.handleChange.bind(this);
    this.listItems = this.listItems.bind(this);
    this.onClick = this.onClick.bind(this);
    this.getSetting = this.getSetting.bind(this);
    this.updateExtensionStatus = this.updateExtensionStatus.bind(this);
    this.updateSubdomainBlocking = this.updateSubdomainBlocking.bind(this);
    this.handleSettingChange = this.handleSettingChange.bind(this);
    this.completePendingAction = this.completePendingAction.bind(this);
    this.cancelPendingAction = this.cancelPendingAction.bind(this);
    this.refreshStatus = this.refreshStatus.bind(this);
    this.refreshBlockedSites = this.refreshBlockedSites.bind(this);
    this.handleStorageChanged = this.handleStorageChanged.bind(this);
    this.scheduleDailyStatusRefresh = this.scheduleDailyStatusRefresh.bind(this);
  }

  async componentDidMount() {
    this.mounted = true;

    if (browser.storage && browser.storage.onChanged) {
      browser.storage.onChanged.addListener(this.handleStorageChanged);
    }

    await Promise.all([
      this.refreshBlockedSites(),
      this.refreshStatus(),
    ]);

    if (this.mounted) {
      this.scheduleDailyStatusRefresh();
    }
  }

  componentWillUnmount() {
    this.mounted = false;
    clearTimeout(this.dailyStatusTimer);

    if (browser.storage && browser.storage.onChanged) {
      browser.storage.onChanged.removeListener(this.handleStorageChanged);
    }
  }

  async refreshBlockedSites() {
    const sites = await browser.runtime.sendMessage({
      type: MessageTypes.GET_BLOCKED_SITES_LIST,
    });

    if (this.mounted) {
      this.setState({ blockedSites: sites });
    }
  }

  async refreshStatus() {
    const statusResponse = await browser.runtime.sendMessage({
      type: MessageTypes.GET_EXTENSION_STATUS,
    });

    if (!this.mounted) {
      return;
    }

    this.setState((prevState) => ({
      extensionStatus: statusResponse.extensionStatus,
      pausedUntil: statusResponse.pausedUntil,
      bypassAttemptCount: statusResponse.bypassAttemptCount || 0,
      extensionSettings: this.pendingSettingsUpdates > 0
        ? prevState.extensionSettings
        : (statusResponse.extensionSettings || []),
    }));
  }

  handleStorageChanged(changes, areaName) {
    if (areaName && areaName !== 'local') {
      return;
    }

    if (changes.sites !== undefined) {
      this.refreshBlockedSites();
    }

    const statusKeys = [
      'status',
      'pausedUntil',
      'bypassAttemptCount',
      'bypassAttemptCountDate',
    ];
    const hasStatusChange = statusKeys.some((key) => changes[key] !== undefined);
    const hasExternalSettingsChange = (
      changes.extensionSettings !== undefined && this.pendingSettingsUpdates === 0
    );

    if (hasStatusChange || hasExternalSettingsChange) {
      this.refreshStatus();
    }
  }

  scheduleDailyStatusRefresh() {
    clearTimeout(this.dailyStatusTimer);

    const now = dayjs();
    const nextDay = now.add(1, 'day').startOf('day');

    this.dailyStatusTimer = setTimeout(() => {
      this.refreshStatus();
      this.scheduleDailyStatusRefresh();
    }, nextDay.diff(now));
  }

  handleChange(e) {
    this.setState({ value: e.target.value });
  }

  handleSubmit(e) {
    e.preventDefault();
    browser.runtime
      .sendMessage({
        type: MessageTypes.START_BLOCKING_DOMAIN,
        domain: this.state.value,
      })
      .then(() => browser.runtime.sendMessage({ type: MessageTypes.GET_BLOCKED_SITES_LIST }))
      .then((sites) => {
        this.setState({
          blockedSites: sites,
          value: '',
        });
      });
  }

  delaySettingIsOn() {
    const setting = this.getSetting(SettingTypes.DELAY_BEFORE_STOPPING);

    if (setting === undefined) {
      return false;
    }

    return setting.value === SettingTypes.ON;
  }

  shouldDelay() {
    return (
      this.state.extensionStatus === ExtensionStatusTypes.ON
      && this.delaySettingIsOn()
    );
  }

  runOrDelay(label, execute) {
    if (!this.shouldDelay()) {
      return execute();
    }

    const waitDuration = getWaitDurationMs(this.state.bypassAttemptCount);

    this.setState({
      pendingAction: { label, waitDuration, execute },
    });

    return null;
  }

  completePendingAction() {
    const { pendingAction } = this.state;

    if (!pendingAction) {
      return;
    }

    this.setState((prevState) => ({
      bypassAttemptCount: prevState.bypassAttemptCount + 1,
    }));

    const recordAttempt = Promise.resolve(
      browser.runtime.sendMessage({
        type: MessageTypes.RECORD_BYPASS_ATTEMPT,
      }),
    ).then((count) => {
      if (typeof count === 'number') {
        this.setState({ bypassAttemptCount: count });
      }
    });

    Promise.all([recordAttempt, Promise.resolve(pendingAction.execute())]).finally(() => {
      this.setState({ pendingAction: null });
    });
  }

  cancelPendingAction() {
    this.setState({ pendingAction: null });
  }

  removeDomain(domain) {
    return browser.runtime
      .sendMessage({
        type: MessageTypes.START_ALLOWING_DOMAIN,
        domain,
      })
      .then(() => {
        this.setState((prevState) => ({
          blockedSites: prevState.blockedSites.filter(
            (item) => item.domain !== domain,
          ),
        }));
      });
  }

  onClick(domain) {
    return this.runOrDelay(`Removing ${domain}`, () => this.removeDomain(domain));
  }

  listItems() {
    return this.state.blockedSites.map((site) => (
      <DomainListItem
        domain={site.domain}
        includeSubdomains={site.includeSubdomains}
        onClick={this.onClick}
        onScopeChange={this.updateSubdomainBlocking}
        disabled={this.state.savingDomain !== null || this.state.pendingAction !== null}
        key={site.domain}
      />
    ));
  }

  async applySubdomainBlocking(domain, includeSubdomains) {
    this.setState({ savingDomain: domain, error: '' });
    try {
      const sites = await browser.runtime.sendMessage({
        type: MessageTypes.UPDATE_SUBDOMAIN_BLOCKING,
        domain,
        includeSubdomains,
      });
      this.setState({ blockedSites: sites });
    } catch (error) {
      this.setState({ error: 'Could not update subdomain blocking. Please try again.' });
    } finally {
      this.setState({ savingDomain: null });
    }
  }

  updateSubdomainBlocking(domain, includeSubdomains) {
    if (!includeSubdomains) {
      return this.runOrDelay(
        `Allowing subdomains of ${domain}`,
        () => this.applySubdomainBlocking(domain, false),
      );
    }

    return this.applySubdomainBlocking(domain, true);
  }

  getSetting(key) {
    return this.state.extensionSettings.find((item) => item.key === key);
  }

  applyExtensionStatus(extensionStatus) {
    return browser.runtime
      .sendMessage({
        type: MessageTypes.UPDATE_EXTENSION_STATUS,
        parameter: extensionStatus,
      })
      .then(() => {
        this.setState({ extensionStatus });
      });
  }

  updateExtensionStatus(extensionStatus) {
    if (extensionStatus === ExtensionStatusTypes.OFF) {
      return this.runOrDelay(
        'Turning blocker off',
        () => this.applyExtensionStatus(ExtensionStatusTypes.OFF),
      );
    }

    return this.applyExtensionStatus(extensionStatus);
  }

  applySettingChange(key, value) {
    this.pendingSettingsUpdates += 1;

    this.setState((prevState) => ({
      extensionSettings: [
        ...prevState.extensionSettings.filter((setting) => setting.key !== key),
        { key, value },
      ],
    }));

    return browser.runtime
      .sendMessage({
        type: MessageTypes.UPDATE_EXTENSION_SETTING,
        key,
        value,
      })
      .then((response) => {
        this.pendingSettingsUpdates = Math.max(0, this.pendingSettingsUpdates - 1);

        if (this.mounted && this.pendingSettingsUpdates === 0 && Array.isArray(response)) {
          this.setState({
            extensionSettings: response,
          });
        }
      })
      .catch(() => {
        this.pendingSettingsUpdates = Math.max(0, this.pendingSettingsUpdates - 1);

        if (this.mounted && this.pendingSettingsUpdates === 0) {
          this.refreshStatus();
        }
      });
  }

  handleSettingChange(key, value) {
    if (key === SettingTypes.DELAY_BEFORE_STOPPING && value === SettingTypes.OFF) {
      return this.runOrDelay(
        'Disabling wait before stopping',
        () => this.applySettingChange(key, value),
      );
    }

    return this.applySettingChange(key, value);
  }

  render() {
    const count = this.state.blockedSites.length;
    const { pendingAction } = this.state;

    return (
      <div>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <header className="header">
          <div className="header__inner">
            <div className="header__top">
              <h1 className="header__title">Impulse Blocker</h1>
              <div className="header__links">
                <a
                  href="https://addons.mozilla.org/firefox/addon/impulse-blocker/versions/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="header__link"
                >
                  v{browser.runtime.getManifest().version}
                </a>
                <span className="header__links-separator">·</span>
                <a
                  href="https://blog.cemunalan.com.tr/2017/05/17/impulse-blocker-guide/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="header__link"
                >
                  Guide
                </a>
              </div>
            </div>
          </div>
        </header>
        <main id="main" className="container">
          <ExtensionStatus
            status={this.state.extensionStatus}
            onStatusUpdate={this.updateExtensionStatus}
          />
          <div className="blocklist">
            <div className="blocklist__header-row">
              <h3 className="blocklist__header">Blocked sites</h3>
              <span className="blocklist__count">{count}</span>
            </div>
            <form onSubmit={this.handleSubmit} className="blocklist__form">
              <input
                type="text"
                className="form__input"
                id="site"
                name="site"
                value={this.state.value}
                onChange={this.handleChange}
                placeholder="Add a site (e.g. instagram.com)"
                disabled={this.state.savingDomain !== null}
                required
              />
              <input
                type="submit"
                className="button button--red"
                value="Block"
                disabled={this.state.savingDomain !== null}
              />
            </form>
            <hr />
            <p className="blocklist__help">
              Uncheck “Block subdomains as well” to block only the listed domain and its www. address.
            </p>
            {this.state.error && <p role="alert">{this.state.error}</p>}
            <ul className="blocklist__list">
              {count === 0 ? (
                <li className="blocklist__empty">
                  The list is empty. Add a site above to start blocking.
                </li>
              ) : (
                this.listItems()
              )}
            </ul>
          </div>
          <SettingsSection
            extensionSettings={this.state.extensionSettings}
            onSettingChange={this.handleSettingChange}
          />
        </main>
        {pendingAction && (
          <div className="wait-modal-backdrop" role="dialog" aria-modal="true">
            <div className="wait-modal">
              <WaitCountdown
                label={pendingAction.label}
                waitDuration={pendingAction.waitDuration}
                onComplete={this.completePendingAction}
                onCancel={this.cancelPendingAction}
                cancelButtonClassName="button button--ghost"
              />
            </div>
          </div>
        )}
      </div>
    );
  }
}
