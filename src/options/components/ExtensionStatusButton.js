import React from 'react';
import PropTypes from 'prop-types';

export default function ExtensionStatusButton({ onClick, value, variant = 'ink' }) {
  return (
    <div className="extension-status__button">
      <button className={`button button--${variant}`} onClick={onClick}>
        {value}
      </button>
    </div>
  );
}

ExtensionStatusButton.propTypes = {
  onClick: PropTypes.func,
  value: PropTypes.string,
  variant: PropTypes.oneOf(['ink', 'ghost']),
};
