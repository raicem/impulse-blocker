import React from 'react';
import PropTypes from 'prop-types';
import ExtensionStatusTypes from '../enums/extensionStatus';

const RADIUS = 9;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const PAUSED_ARC = CIRCUMFERENCE * 0.72;

export default function StatusIcon({ status, size }) {
  const modifier = status ? ` status-icon--${status}` : '';

  return (
    <svg
      className={`status-icon${modifier}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      {status === ExtensionStatusTypes.PAUSED ? (
        <>
          <circle
            className="status-icon__track"
            cx="12"
            cy="12"
            r={RADIUS}
            strokeWidth="2.2"
          />
          <circle
            cx="12"
            cy="12"
            r={RADIUS}
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray={`${PAUSED_ARC} ${CIRCUMFERENCE}`}
            transform="rotate(-90 12 12)"
          />
        </>
      ) : (
        <>
          <circle
            cx="12"
            cy="12"
            r={RADIUS}
            stroke="currentColor"
            strokeWidth={status === ExtensionStatusTypes.ON ? '2.2' : '2'}
          />
          {status === ExtensionStatusTypes.ON && (
            <line
              x1="5.64"
              y1="18.36"
              x2="18.36"
              y2="5.64"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          )}
        </>
      )}
    </svg>
  );
}

StatusIcon.defaultProps = {
  status: null,
  size: 24,
};

StatusIcon.propTypes = {
  status: PropTypes.string,
  size: PropTypes.number,
};
