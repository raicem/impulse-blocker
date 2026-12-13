import React from 'react';
import PropTypes from 'prop-types';
import ExtensionStatusTypes from '../../enums/extensionStatus';
import PauseSection from './Pause/PauseSection';
import SettingTypes from '../../enums/settings';

export default class ExtensionStatus extends React.Component {
  getSetting(key) {
    return this.props.extensionSettings.find((item) => item.key === key);
  }

  showOnOfButtonSettingIsOn() {
    const setting = this.getSetting(SettingTypes.SHOW_ON_OFF_BUTTONS_IN_POPUP);

    if (setting === undefined) {
      return false;
    }

    return setting.value === SettingTypes.ON;
  }

  render() {
    return (
      <div>
        {this.showOnOfButtonSettingIsOn() && (
          <form>
            <div className="form-group">
              <input
                type="radio"
                name="status"
                id="on"
                value="on"
                checked={this.props.extensionStatus === ExtensionStatusTypes.ON}
                onChange={() => this.props.onStatusChange(ExtensionStatusTypes.ON)}
              />
              <label htmlFor="on">On</label>
            </div>
            <div className="form-group">
              <input
                type="radio"
                name="status"
                id="off"
                value="off"
                checked={
                  this.props.extensionStatus === ExtensionStatusTypes.OFF
                }
                onChange={() => this.props.onStatusChange(ExtensionStatusTypes.OFF)}
              />
              <label htmlFor="off">Off</label>
            </div>
          </form>
        )}
        <PauseSection
          pausedUntil={this.props.pausedUntil}
          extensionStatus={this.props.extensionStatus}
          extensionSettings={this.props.extensionSettings}
          onPause={this.props.onPause}
          onChange={this.props.onRefresh}
        />
      </div>
    );
  }
}

ExtensionStatus.defaultProps = {
  extensionStatus: null,
  pausedUntil: null,
  extensionSettings: [],
  onStatusChange: () => {},
  onPause: null,
  onRefresh: () => {},
};

ExtensionStatus.propTypes = {
  extensionStatus: PropTypes.string,
  pausedUntil: PropTypes.string,
  extensionSettings: PropTypes.arrayOf(PropTypes.object),
  onStatusChange: PropTypes.func,
  onPause: PropTypes.func,
  onRefresh: PropTypes.func,
};
