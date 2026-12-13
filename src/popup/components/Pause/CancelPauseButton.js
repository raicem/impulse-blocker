import React from 'react';
import PropTypes from 'prop-types';

export default function CancelPauseButton(props) {
  return (
    <button
      type="button"
      className="button button--unpause"
      onClick={(e) => props.onClick(e)}
    >
      {`Cancel pause · ${props.remainingTime}`}
    </button>
  );
}

CancelPauseButton.propTypes = {
  onClick: PropTypes.func,
  remainingTime: PropTypes.string,
};
