import React from 'react';
import PropTypes from 'prop-types';
import SettingTypes from '../../enums/settings';
import { getPauseDurationsFromSettings } from '../../utils/pauseDurations';
import { getDarkModeSetting } from '../../utils/theme';
import PauseDurationsEditor from './PauseDurationsEditor';

export default class SettingsSection extends React.Component {
  constructor(props) {
    super(props);

    this.handleSettingsChange = this.handleSettingsChange.bind(this);
    this.handlePauseDurationsChange = this.handlePauseDurationsChange.bind(this);
    this.handleDarkModeChange = this.handleDarkModeChange.bind(this);
    this.isSettingChecked = this.isSettingChecked.bind(this);
    this.getSettingValue = this.getSettingValue.bind(this);
  }

  handleSettingsChange(e, key) {
    e.preventDefault();

    let value = SettingTypes.ON;

    if (this.getSettingValue(key) === SettingTypes.ON) {
      value = SettingTypes.OFF;
    }

    this.props.onSettingChange(key, value);
  }

  handlePauseDurationsChange(durations) {
    this.props.onSettingChange(SettingTypes.PAUSE_DURATIONS, durations);
  }

  handleDarkModeChange(value) {
    this.props.onSettingChange(SettingTypes.DARK_MODE, value);
  }

  getSettingValue(settingKey) {
    const setting = this.props.extensionSettings.find(
      (item) => item.key === settingKey,
    );

    if (setting === undefined) {
      return false;
    }

    return setting.value;
  }

  isSettingChecked(settingKey) {
    return this.getSettingValue(settingKey) === SettingTypes.ON;
  }

  render() {
    const showPauseButtons = this.isSettingChecked(
      SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP,
    );
    const pauseDurations = getPauseDurationsFromSettings(
      this.props.extensionSettings,
    );
    const darkMode = getDarkModeSetting(this.props.extensionSettings);

    return (
      <div className="settings">
        <h3 className="settings__header">Settings</h3>

        <div className="settings__group">
          <h4 className="settings__group-title">Stopping the blocker</h4>
          <div className="settings__list">
            <div className="form-group">
              <input
                id="delayBeforeStopping"
                name="delayBeforeStopping"
                type="checkbox"
                checked={this.isSettingChecked(
                  SettingTypes.DELAY_BEFORE_STOPPING,
                )}
                onChange={(e) => {
                  this.handleSettingsChange(
                    e,
                    SettingTypes.DELAY_BEFORE_STOPPING,
                  );
                }}
              />
              <div className="form-group__text">
                <label htmlFor="delayBeforeStopping">Wait before stopping blocker</label>
                <p className="form-group__description">
                  Adds an increasing wait time before pausing, turning off, or
                  unblocking sites while the blocker is active.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="settings__group">
          <h4 className="settings__group-title">Popup</h4>
          <div className="settings__list">
            <div className="form-group">
              <input
                id="onOffButton"
                name="onOffButton"
                type="checkbox"
                checked={this.isSettingChecked(
                  SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP,
                )}
                onChange={(e) => {
                  this.handleSettingsChange(
                    e,
                    SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP,
                  );
                }}
              />
              <div className="form-group__text">
                <label htmlFor="onOffButton">Show on/off buttons in popup</label>
                <p className="form-group__description">
                  Adds buttons to turn the blocker on and off from the popup.
                </p>
              </div>
            </div>
            <div className="form-group">
              <input
                id="pauseButtons"
                name="pauseButtons"
                type="checkbox"
                checked={showPauseButtons}
                onChange={(e) => {
                  this.handleSettingsChange(
                    e,
                    SettingTypes.SHOW_PAUSE_BUTTONS_IN_POPUP,
                  );
                }}
              />
              <div className="form-group__text">
                <label htmlFor="pauseButtons">Show pause buttons in popup</label>
                <p className="form-group__description">
                  Adds buttons to pause the blocker for a set time from the
                  popup.
                </p>
                {showPauseButtons && (
                  <PauseDurationsEditor
                    durations={pauseDurations}
                    onChange={this.handlePauseDurationsChange}
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="settings__group">
          <h4 className="settings__group-title">Appearance</h4>
          <div className="settings__list">
            <div className="form-group form-group--control">
              <div className="form-group__text">
                <span className="form-group__label" id="themeLabel">Theme</span>
                <p className="form-group__description">
                  Follow your browser theme or choose light or dark appearance.
                </p>
              </div>
              <div className="unit-toggle" role="group" aria-labelledby="themeLabel">
                <button
                  type="button"
                  className={`unit-toggle__option${darkMode === SettingTypes.AUTO ? ' unit-toggle__option--active' : ''}`}
                  aria-pressed={darkMode === SettingTypes.AUTO}
                  onClick={() => this.handleDarkModeChange(SettingTypes.AUTO)}
                >
                  System
                </button>
                <button
                  type="button"
                  className={`unit-toggle__option${darkMode === SettingTypes.OFF ? ' unit-toggle__option--active' : ''}`}
                  aria-pressed={darkMode === SettingTypes.OFF}
                  onClick={() => this.handleDarkModeChange(SettingTypes.OFF)}
                >
                  Light
                </button>
                <button
                  type="button"
                  className={`unit-toggle__option${darkMode === SettingTypes.ON ? ' unit-toggle__option--active' : ''}`}
                  aria-pressed={darkMode === SettingTypes.ON}
                  onClick={() => this.handleDarkModeChange(SettingTypes.ON)}
                >
                  Dark
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}

SettingsSection.defaultProps = {
  extensionSettings: [],
  onSettingChange: () => {},
};

SettingsSection.propTypes = {
  extensionSettings: PropTypes.arrayOf(PropTypes.object),
  onSettingChange: PropTypes.func,
};
