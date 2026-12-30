import React from 'react';
import dayjs from 'dayjs';
import PropTypes from 'prop-types';

import ExtensionStatusTypes from '../../../enums/extensionStatus';
import SettingTypes from '../../../enums/settings';
import MessageTypes from '../../../enums/messages';
import { getPauseOptionsFromSettings } from '../../../utils/pauseDurations';
import PauseButton from './PauseButton';
import DisabledPauseButton from './DisabledPauseButton';
import CancelPauseButton from './CancelPauseButton';

function getGridColumnCount(optionCount) {
  if (optionCount <= 1) {
    return 1;
  }

  if (optionCount === 2 || optionCount === 4) {
    return 2;
  }

  return 3;
}

function padTwoDigits(value) {
  return String(value).padStart(2, '0');
}

export default class PauseSection extends React.Component {
  constructor(props) {
    super(props);

    this.state = { secondsToExpire: 0 };

    this.defaultDuration = 5 * 60;
    this.countdownTimer = null;

    this.pauseExtension = this.pauseExtension.bind(this);
    this.unpauseExtension = this.unpauseExtension.bind(this);
    this.calculateTimeRemaining = this.calculateTimeRemaining.bind(this);
    this.startCountdownTimer = this.startCountdownTimer.bind(this);
    this.stopCountdownTimer = this.stopCountdownTimer.bind(this);
  }

  componentDidMount() {
    if (this.props.extensionStatus === ExtensionStatusTypes.PAUSED) {
      this.calculateTimeRemaining();
      this.startCountdownTimer();
    }
  }

  componentWillUnmount() {
    this.stopCountdownTimer();
  }

  componentDidUpdate(prevProps) {
    if (this.props.extensionStatus === ExtensionStatusTypes.PAUSED) {
      if (
        prevProps.extensionStatus !== ExtensionStatusTypes.PAUSED
        || prevProps.pausedUntil !== this.props.pausedUntil
      ) {
        this.calculateTimeRemaining();
        this.startCountdownTimer();
      }
      return;
    }

    if (prevProps.extensionStatus === ExtensionStatusTypes.PAUSED) {
      this.stopCountdownTimer();
      this.setState({ secondsToExpire: 0 });
    }
  }

  pauseExtension(duration, label) {
    if (this.props.onPause) {
      return this.props.onPause(duration, label);
    }

    return browser.runtime
      .sendMessage({
        type: MessageTypes.PAUSE_BLOCKER,
        duration,
      })
      .then(() => {
        this.startCountdownTimer();
        this.props.onChange();
      });
  }

  unpauseExtension(event) {
    event.preventDefault();
    browser.runtime
      .sendMessage({
        type: MessageTypes.UNPAUSE_BLOCKER,
      })
      .then(() => {
        this.stopCountdownTimer();
        this.props.onChange();
        this.setState({ secondsToExpire: 0 });
      });
  }

  calculateTimeRemaining() {
    const msRemaining = this.props.pausedUntil
      ? dayjs(this.props.pausedUntil).diff(dayjs())
      : 0;
    const secondsToExpire = Number.isFinite(msRemaining) && msRemaining > 0
      ? Math.ceil(msRemaining / 1000)
      : 0;

    this.setState({ secondsToExpire });

    if (secondsToExpire <= 0) {
      this.props.onChange();
    }
  }

  stopCountdownTimer() {
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  startCountdownTimer() {
    this.stopCountdownTimer();
    this.countdownTimer = setInterval(
      () => this.calculateTimeRemaining(),
      1000,
    );
  }

  remainingTime() {
    const totalSeconds = Math.max(0, this.state.secondsToExpire);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
      return `${padTwoDigits(hours)}:${padTwoDigits(minutes)}:${padTwoDigits(seconds)}`;
    }

    return `${padTwoDigits(minutes)}:${padTwoDigits(seconds)}`;
  }

  getSetting(key) {
    return this.props.extensionSettings.find((item) => item.key === key);
  }

  showPauseButtonsSettingIsOff() {
    const setting = this.getSetting(SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP);

    if (setting === undefined) {
      return false;
    }

    return setting.value === SettingTypes.OFF;
  }

  render() {
    if (this.showPauseButtonsSettingIsOff()) {
      return false;
    }

    const pauseOptions = getPauseOptionsFromSettings(this.props.extensionSettings);
    const columnCount = getGridColumnCount(pauseOptions.length);
    const gridClassName = `duration-buttons__grid duration-buttons__grid--cols-${columnCount}`;

    const pauseButton = (option) => (
      <PauseButton
        key={option.minutes}
        label={option.label}
        duration={option.duration}
        onClick={(duration) => this.pauseExtension(duration, option.label)}
      />
    );

    const disabledPauseButton = (option) => (
      <DisabledPauseButton
        key={option.minutes}
        label={option.label}
      />
    );

    return (
      <div className="pause-section">
        {this.props.extensionStatus === ExtensionStatusTypes.ON && (
          <div className="duration-buttons">
            <p className="pause-section__title">Pause for...</p>
            <div className={gridClassName}>
              {pauseOptions.map(pauseButton)}
            </div>
          </div>
        )}
        {this.props.extensionStatus === ExtensionStatusTypes.OFF && (
          <div className="duration-buttons">
            <div className={gridClassName}>
              {pauseOptions.map(disabledPauseButton)}
            </div>
          </div>
        )}
        {this.props.extensionStatus === ExtensionStatusTypes.PAUSED && (
          <CancelPauseButton
            onClick={this.unpauseExtension}
            remainingTime={this.remainingTime()}
          />
        )}
      </div>
    );
  }
}

PauseSection.propTypes = {
  extensionStatus: PropTypes.string,
  pausedUntil: PropTypes.string,
  extensionSettings: PropTypes.arrayOf(PropTypes.object),
  onPause: PropTypes.func,
  onChange: PropTypes.func,
};
