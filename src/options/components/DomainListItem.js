import React from 'react';
import PropTypes from 'prop-types';

export default function DomainListItem({
  domain, includeSubdomains, onClick, onScopeChange, disabled,
}) {
  return (
    <li className="blocklist__item">
      <span className="blocklist__domain">{domain}</span>
      <div className="blocklist__actions">
        <label className="blocklist__scope">
          <input
            type="checkbox"
            checked={includeSubdomains !== false}
            disabled={disabled}
            aria-label={`Include subdomains for ${domain}`}
            onChange={(event) => onScopeChange(domain, event.target.checked)}
          />
          Include subdomains
        </label>
        <button
          type="button"
          className="blocklist__remove"
          onClick={() => onClick(domain)}
          disabled={disabled}
        >
          Remove
        </button>
      </div>
    </li>
  );
}

DomainListItem.propTypes = {
  domain: PropTypes.string,
  onClick: PropTypes.func,
  includeSubdomains: PropTypes.bool,
  onScopeChange: PropTypes.func,
  disabled: PropTypes.bool,
};
