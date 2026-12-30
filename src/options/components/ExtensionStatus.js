import React from 'react';
import PropTypes from 'prop-types';
import dayjs from 'dayjs';
import ExtensionStatusTypes from '../../enums/extensionStatus';
import StatusIcon from '../../components/StatusIcon';
import ExtenisonStatusButton from './ExtensionStatusButton';

function getPausedTitle(pausedUntil) {
  if (pausedUntil && dayjs(pausedUntil).isValid()) {
    return `Paused until ${dayjs(pausedUntil).format('HH:mm')}`;
  }

  return 'Blocker is paused';
}

export default function ExtensionStatus(props) {
  return (
    <div>
      {props.status === ExtensionStatusTypes.ON && (
        <div className="extension-status extension-status--on">
          <StatusIcon status={ExtensionStatusTypes.ON} size={32} />
          <div className="extension-status__text">
            <h2 className="extension-status__title">Blocker is on</h2>
            <p>Blocked sites will not be accessible.</p>
          </div>
          <ExtenisonStatusButton
            onClick={() => props.onStatusUpdate(ExtensionStatusTypes.OFF)}
            value="Turn blocker off"
            variant="ghost"
          />
        </div>
      )}
      {props.status === ExtensionStatusTypes.OFF && (
        <div className="extension-status extension-status--off">
          <StatusIcon status={ExtensionStatusTypes.OFF} size={32} />
          <div className="extension-status__text">
            <h2 className="extension-status__title">Blocker is off</h2>
            <p>Blocked sites will open as usual.</p>
          </div>
          <ExtenisonStatusButton
            onClick={() => props.onStatusUpdate(ExtensionStatusTypes.ON)}
            value="Turn blocker on"
          />
        </div>
      )}
      {props.status === ExtensionStatusTypes.PAUSED && (
        <div className="extension-status extension-status--paused">
          <StatusIcon status={ExtensionStatusTypes.PAUSED} size={32} />
          <div className="extension-status__text">
            <h2 className="extension-status__title">{getPausedTitle(props.pausedUntil)}</h2>
            <p>Blocked sites will open as usual until then.</p>
          </div>
          <ExtenisonStatusButton
            onClick={() => props.onStatusUpdate(ExtensionStatusTypes.ON)}
            value="Cancel pause"
          />
        </div>
      )}
    </div>
  );
}

ExtensionStatus.propTypes = {
  status: PropTypes.string,
  pausedUntil: PropTypes.string,
  onStatusUpdate: PropTypes.func,
};
