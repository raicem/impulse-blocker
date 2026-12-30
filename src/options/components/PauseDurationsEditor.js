import React from 'react';
import PropTypes from 'prop-types';

import {
  DEFAULT_PAUSE_DURATIONS,
  MAX_PAUSE_DURATION_COUNT,
  MAX_PAUSE_DURATION_MINUTES,
  MIN_PAUSE_DURATION_MINUTES,
  formatPauseDuration,
  isDefaultPauseDurations,
} from '../../utils/pauseDurations';

export default class PauseDurationsEditor extends React.Component {
  constructor(props) {
    super(props);

    this.state = {
      amount: '',
      unit: 'minutes',
      error: '',
      isAdding: false,
    };

    this.amountInputRef = React.createRef();
    this.addToggleRef = React.createRef();

    this.handleAmountChange = this.handleAmountChange.bind(this);
    this.handleUnitChange = this.handleUnitChange.bind(this);
    this.handleAdd = this.handleAdd.bind(this);
    this.handleRemove = this.handleRemove.bind(this);
    this.handleReset = this.handleReset.bind(this);
    this.handleOpenAdd = this.handleOpenAdd.bind(this);
    this.handleCancelAdd = this.handleCancelAdd.bind(this);
  }

  handleAmountChange(event) {
    this.setState({
      amount: event.target.value,
      error: '',
    });
  }

  handleUnitChange(unit) {
    this.setState({
      unit,
      error: '',
    });
  }

  handleAdd(event) {
    event.preventDefault();

    const { durations, onChange } = this.props;
    const { amount, unit } = this.state;

    if (durations.length >= MAX_PAUSE_DURATION_COUNT) {
      this.setState({
        error: `You can add up to ${MAX_PAUSE_DURATION_COUNT} pause durations.`,
      });
      return;
    }

    const trimmed = amount.trim();

    if (!/^\d+$/.test(trimmed)) {
      this.setState({
        error: 'Enter a whole number greater than 0.',
      });
      return;
    }

    const parsed = Number.parseInt(trimmed, 10);

    if (parsed < MIN_PAUSE_DURATION_MINUTES) {
      this.setState({
        error: 'Enter a whole number greater than 0.',
      });
      return;
    }

    const minutes = unit === 'hours' ? parsed * 60 : parsed;

    if (minutes > MAX_PAUSE_DURATION_MINUTES) {
      this.setState({
        error: 'Duration must be 24 hours or less.',
      });
      return;
    }

    if (durations.includes(minutes)) {
      this.setState({
        error: `${formatPauseDuration(minutes)} is already in the list.`,
      });
      return;
    }

    const nextDurations = [...durations, minutes].sort((a, b) => a - b);
    onChange(nextDurations);
    this.setState({
      amount: '',
      error: '',
    });
  }

  handleRemove(minutesToRemove) {
    const { durations, onChange } = this.props;

    if (durations.length <= 1) {
      return;
    }

    const nextDurations = durations.filter((minutes) => minutes !== minutesToRemove);
    onChange(nextDurations);
    this.setState({ error: '' });
  }

  handleReset() {
    this.props.onChange([...DEFAULT_PAUSE_DURATIONS]);
    this.setState({ error: '' });
  }

  handleOpenAdd() {
    this.setState(
      { isAdding: true, error: '' },
      () => {
        if (this.amountInputRef.current && typeof this.amountInputRef.current.focus === 'function') {
          this.amountInputRef.current.focus();
        }
      },
    );
  }

  handleCancelAdd() {
    this.setState(
      { isAdding: false, amount: '', error: '' },
      () => {
        if (this.addToggleRef.current && typeof this.addToggleRef.current.focus === 'function') {
          this.addToggleRef.current.focus();
        }
      },
    );
  }

  render() {
    const { durations } = this.props;
    const {
      amount, unit, error, isAdding,
    } = this.state;
    const isSingle = durations.length <= 1;
    const isAtLimit = durations.length >= MAX_PAUSE_DURATION_COUNT;
    const showReset = !isDefaultPauseDurations(durations);
    const showForm = isAdding && !isAtLimit;

    return (
      <div className="pause-durations">
        <div className="pause-durations__header">
          <div className="pause-durations__heading">
            <span className="pause-durations__title">Customize pause durations</span>
            <p className="pause-durations__subtitle">
              Remove defaults or add your own durations to choose which pause buttons appear in the popup.
            </p>
          </div>
          {showReset && (
            <button
              type="button"
              className="pause-durations__reset"
              onClick={this.handleReset}
            >
              Reset defaults
            </button>
          )}
        </div>

        <ul className="pause-durations__list" aria-label="Configured pause durations">
          {durations.map((minutes) => {
            const label = formatPauseDuration(minutes);
            return (
              <li key={minutes} className="pause-durations__chip">
                <span className="pause-durations__chip-label">{label}</span>
                <button
                  type="button"
                  className="pause-durations__remove"
                  aria-label={`Remove ${label}`}
                  title={isSingle ? 'At least one pause duration is required' : `Remove ${label}`}
                  disabled={isSingle}
                  onClick={() => this.handleRemove(minutes)}
                >
                  ×
                </button>
              </li>
            );
          })}
          {!isAtLimit && !isAdding && (
            <li>
              <button
                ref={this.addToggleRef}
                type="button"
                className="pause-durations__add-toggle"
                onClick={this.handleOpenAdd}
              >
                + Add
              </button>
            </li>
          )}
        </ul>

        {isSingle && (
          <p className="pause-durations__hint">
            At least one duration is required. Uncheck the option above to hide pause buttons.
          </p>
        )}

        {showForm && (
          <form className="pause-durations__form" onSubmit={this.handleAdd} noValidate>
            <input
              ref={this.amountInputRef}
              id="pauseDurationAmount"
              name="pauseDurationAmount"
              type="number"
              inputMode="numeric"
              min={MIN_PAUSE_DURATION_MINUTES}
              max={unit === 'hours' ? 24 : MAX_PAUSE_DURATION_MINUTES}
              step="1"
              className="form__input pause-durations__input"
              placeholder={unit === 'hours' ? 'e.g. 2' : 'e.g. 20'}
              aria-label="Pause duration amount"
              value={amount}
              onChange={this.handleAmountChange}
              disabled={isAtLimit}
            />
            <div className="unit-toggle" role="group" aria-label="Pause duration unit">
              <button
                type="button"
                className={`unit-toggle__option${unit === 'minutes' ? ' unit-toggle__option--active' : ''}`}
                aria-pressed={unit === 'minutes'}
                onClick={() => this.handleUnitChange('minutes')}
                disabled={isAtLimit}
              >
                Minutes
              </button>
              <button
                type="button"
                className={`unit-toggle__option${unit === 'hours' ? ' unit-toggle__option--active' : ''}`}
                aria-pressed={unit === 'hours'}
                onClick={() => this.handleUnitChange('hours')}
                disabled={isAtLimit}
              >
                Hours
              </button>
            </div>
            <button
              type="submit"
              className="button button--ink pause-durations__add-button"
              disabled={isAtLimit}
            >
              Add
            </button>
            <button
              type="button"
              className="button button--ghost pause-durations__cancel-button"
              onClick={this.handleCancelAdd}
            >
              Cancel
            </button>
          </form>
        )}

        {error && (
          <p className="pause-durations__error" role="alert">
            {error}
          </p>
        )}
        {isAtLimit && !error && (
          <p className="pause-durations__hint">
            Maximum of {MAX_PAUSE_DURATION_COUNT} pause durations reached.
          </p>
        )}
      </div>
    );
  }
}

PauseDurationsEditor.defaultProps = {
  durations: [...DEFAULT_PAUSE_DURATIONS],
  onChange: () => {},
};

PauseDurationsEditor.propTypes = {
  durations: PropTypes.arrayOf(PropTypes.number),
  onChange: PropTypes.func,
};
