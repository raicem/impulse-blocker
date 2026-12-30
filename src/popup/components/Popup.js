import React from 'react';
import dayjs from 'dayjs';

import cogs from '../cogs.svg';
import ExtensionStatusTypes from '../../enums/extensionStatus';
import MessageTypes from '../../enums/messages';
import SettingTypes from '../../enums/settings';
import { openOptionsPage } from '../../utils/functions';
import { getWaitDurationMs } from '../../utils/waitDuration';
import { applyDarkModeSetting, getDarkModeSetting } from '../../utils/theme';
import ExtensionStatus from './ExtensionStatus';
import DomainButton from './DomainButton';
import PauseSection from './Pause/PauseSection';
import WaitCountdown from '../../components/WaitCountdown';

export default class Popup extends React.Component {
  constructor(props) {
    super(props);

    this.state = {
      extensionStatus: null,
      pausedUntil: null,
      bypassAttemptCount: 0,
      extensionSettings: [],
      pendingAction: null,
    };

    this.dailyStatusTimer = null;

    this.updateExtensionStatus = this.updateExtensionStatus.bind(this);
    this.scheduleDailyStatusRefresh = this.scheduleDailyStatusRefresh.bind(this);
    this.handleStatusChange = this.handleStatusChange.bind(this);
    this.handlePause = this.handlePause.bind(this);
    this.handleOptionsClick = this.handleOptionsClick.bind(this);
    this.handleAllowDomain = this.handleAllowDomain.bind(this);
    this.completePendingAction = this.completePendingAction.bind(this);
    this.cancelPendingAction = this.cancelPendingAction.bind(this);
  }

  componentDidMount() {
    this.updateExtensionStatus();
    this.scheduleDailyStatusRefresh();
  }

  componentDidUpdate(prevProps, prevState) {
    if (prevState.extensionSettings !== this.state.extensionSettings) {
      applyDarkModeSetting(getDarkModeSetting(this.state.extensionSettings));
    }
  }

  componentWillUnmount() {
    clearTimeout(this.dailyStatusTimer);
  }

  updateExtensionStatus() {
    return browser.runtime
      .sendMessage({
        type: MessageTypes.GET_EXTENSION_STATUS,
      })
      .then((statusResponse) => {
        this.setState({
          extensionStatus: statusResponse.extensionStatus,
          pausedUntil: statusResponse.pausedUntil,
          bypassAttemptCount: statusResponse.bypassAttemptCount || 0,
          extensionSettings: statusResponse.extensionSettings || [],
        });
      });
  }

  applyStatusChange(extensionStatus) {
    return browser.runtime
      .sendMessage({
        type: MessageTypes.UPDATE_EXTENSION_STATUS,
        parameter: extensionStatus,
      })
      .then(() => {
        this.setState({ extensionStatus });
      });
  }

  pauseExtension(duration) {
    return browser.runtime
      .sendMessage({
        type: MessageTypes.PAUSE_BLOCKER,
        duration,
      })
      .then(() => this.updateExtensionStatus());
  }

  scheduleDailyStatusRefresh() {
    clearTimeout(this.dailyStatusTimer);

    const now = dayjs();
    const nextDay = now.add(1, 'day').startOf('day');

    this.dailyStatusTimer = setTimeout(() => {
      this.updateExtensionStatus();
      this.scheduleDailyStatusRefresh();
    }, nextDay.diff(now));
  }

  delaySettingIsOn() {
    const setting = this.state.extensionSettings.find(
      (item) => item.key === SettingTypes.DELAY_BEFORE_STOPPING,
    );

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

  handleStatusChange(extensionStatus) {
    if (extensionStatus === ExtensionStatusTypes.OFF) {
      return this.runOrDelay(
        'Turning blocker off',
        () => this.applyStatusChange(ExtensionStatusTypes.OFF),
      );
    }

    return this.applyStatusChange(extensionStatus);
  }

  handlePause(duration, label) {
    return this.runOrDelay(
      `Pausing for ${label}`,
      () => this.pauseExtension(duration),
    );
  }

  handleOptionsClick(event) {
    event.preventDefault();
    openOptionsPage();
  }

  handleAllowDomain(domain, allowDomain) {
    return this.runOrDelay(`Allowing ${domain}`, allowDomain);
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

  render() {
    const isLoaded = this.state.extensionStatus !== null;
    const { pendingAction } = this.state;

    return (
      <div className="popup">
        <header className="header">
          <h5 className="header__title">Impulse Blocker</h5>
          {isLoaded && !pendingAction && (
            <a
              href=""
              className="header__options"
              title="Settings"
              aria-label="Settings"
              onClick={this.handleOptionsClick}
            >
              <img className="options-icon" src={cogs} alt="" />
            </a>
          )}
        </header>
        {isLoaded && (
          <main className="popup__main">
            {pendingAction ? (
              <WaitCountdown
                label={pendingAction.label}
                waitDuration={pendingAction.waitDuration}
                onComplete={this.completePendingAction}
                onCancel={this.cancelPendingAction}
              />
            ) : (
              <>
                <ExtensionStatus
                  extensionStatus={this.state.extensionStatus}
                  extensionSettings={this.state.extensionSettings}
                  onStatusChange={this.handleStatusChange}
                />
                <DomainButton onAllowDomain={this.handleAllowDomain} />
                <PauseSection
                  pausedUntil={this.state.pausedUntil}
                  extensionStatus={this.state.extensionStatus}
                  extensionSettings={this.state.extensionSettings}
                  onPause={this.handlePause}
                  onChange={this.updateExtensionStatus}
                />
              </>
            )}
          </main>
        )}
      </div>
    );
  }
}
