import React from 'react';
import PropTypes from 'prop-types';
import ExtensionStatusTypes from '../../enums/extensionStatus';
import SettingTypes from '../../enums/settings';
import StatusIcon from '../../components/StatusIcon';

const STATUS_LABELS = {
  [ExtensionStatusTypes.ON]: 'Blocker is on',
  [ExtensionStatusTypes.OFF]: 'Blocker is off',
  [ExtensionStatusTypes.PAUSED]: 'Blocker is paused',
};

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
    const { extensionStatus } = this.props;
    const statusModifier = extensionStatus ? ` status-card--${extensionStatus}` : '';
    const statusLabel = STATUS_LABELS[extensionStatus] || 'Blocker';

    return (
      <div>
        <div className={`status-card${statusModifier}`}>
          <div className="status-card__info">
            <StatusIcon status={extensionStatus} size={18} />
            <span className="status-card__title">{statusLabel}</span>
          </div>
          {this.showOnOfButtonSettingIsOn() && (
            <form className="status-toggle">
              <div className="status-toggle__option">
                <input
                  type="radio"
                  name="status"
                  id="on"
                  value="on"
                  checked={extensionStatus === ExtensionStatusTypes.ON}
                  onChange={() => this.props.onStatusChange(ExtensionStatusTypes.ON)}
                />
                <label htmlFor="on">On</label>
              </div>
              <div className="status-toggle__option">
                <input
                  type="radio"
                  name="status"
                  id="off"
                  value="off"
                  checked={extensionStatus === ExtensionStatusTypes.OFF}
                  onChange={() => this.props.onStatusChange(ExtensionStatusTypes.OFF)}
                />
                <label htmlFor="off">Off</label>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }
}

ExtensionStatus.defaultProps = {
  extensionStatus: null,
  extensionSettings: [],
  onStatusChange: () => {},
};

ExtensionStatus.propTypes = {
  extensionStatus: PropTypes.string,
  extensionSettings: PropTypes.arrayOf(PropTypes.object),
  onStatusChange: PropTypes.func,
};
