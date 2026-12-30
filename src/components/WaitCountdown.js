import React from 'react';
import PropTypes from 'prop-types';

import { MIN_WAIT_DURATION_MS } from '../utils/waitDuration';

export default class WaitCountdown extends React.Component {
  constructor(props) {
    super(props);

    const focused = this.isDocumentFocused();
    this.state = {
      elapsedMs: 0,
      isPaused: !focused,
    };
    this.waitTimer = null;
    this.completed = false;
    this.elapsedMs = 0;
    this.lastTickAt = null;
    this.cancelButtonRef = React.createRef();

    this.updateProgress = this.updateProgress.bind(this);
    this.handleWindowBlur = this.handleWindowBlur.bind(this);
    this.handleWindowFocus = this.handleWindowFocus.bind(this);
  }

  componentDidMount() {
    const focused = this.isDocumentFocused();
    this.lastTickAt = focused ? Date.now() : null;

    if (
      this.props.requireFocus
      && typeof window !== 'undefined'
      && typeof window.addEventListener === 'function'
    ) {
      window.addEventListener('blur', this.handleWindowBlur);
      window.addEventListener('focus', this.handleWindowFocus);
    }

    this.waitTimer = setInterval(this.updateProgress, 100);

    if (
      this.cancelButtonRef.current
      && typeof this.cancelButtonRef.current.focus === 'function'
    ) {
      this.cancelButtonRef.current.focus();
    }
  }

  componentWillUnmount() {
    this.stopTimer();

    if (
      this.props.requireFocus
      && typeof window !== 'undefined'
      && typeof window.removeEventListener === 'function'
    ) {
      window.removeEventListener('blur', this.handleWindowBlur);
      window.removeEventListener('focus', this.handleWindowFocus);
    }
  }

  isDocumentFocused() {
    if (!this.props.requireFocus) {
      return true;
    }

    if (typeof document === 'undefined') {
      return true;
    }

    if (document.hidden === true) {
      return false;
    }

    if (typeof document.hasFocus === 'function') {
      return document.hasFocus();
    }

    return true;
  }

  handleWindowBlur() {
    if (this.completed) {
      return;
    }

    if (this.lastTickAt !== null) {
      this.elapsedMs = Math.min(
        this.elapsedMs + Math.max(0, Date.now() - this.lastTickAt),
        this.props.waitDuration,
      );
      this.lastTickAt = null;
    }

    this.setState({ elapsedMs: this.elapsedMs, isPaused: true });
  }

  handleWindowFocus() {
    if (this.completed || !this.isDocumentFocused()) {
      return;
    }

    this.lastTickAt = Date.now();
    this.setState({ isPaused: false });
  }

  stopTimer() {
    if (this.waitTimer !== null) {
      clearInterval(this.waitTimer);
      this.waitTimer = null;
    }
  }

  updateProgress() {
    if (this.completed) {
      return;
    }

    if (!this.isDocumentFocused()) {
      this.lastTickAt = null;
      if (!this.state.isPaused) {
        this.setState({ isPaused: true });
      }
      return;
    }

    const now = Date.now();
    if (this.lastTickAt === null) {
      this.lastTickAt = now;
    } else {
      this.elapsedMs = Math.min(
        this.elapsedMs + Math.max(0, now - this.lastTickAt),
        this.props.waitDuration,
      );
      this.lastTickAt = now;
    }

    this.setState({ elapsedMs: this.elapsedMs, isPaused: false });

    if (this.elapsedMs >= this.props.waitDuration && !this.completed) {
      this.completed = true;
      this.stopTimer();
      this.props.onComplete();
    }
  }

  render() {
    const {
      label,
      waitDuration,
      onCancel,
      cancelButtonClassName,
    } = this.props;
    const { elapsedMs, isPaused } = this.state;

    const progress = Math.min(elapsedMs / waitDuration, 1);
    const secondsLeft = Math.max(
      Math.ceil((waitDuration - elapsedMs) / 1000),
      0,
    );
    const statusText = isPaused
      ? `${label}: paused with ${secondsLeft}s left. Return to this tab to continue.`
      : `${label} in ${secondsLeft}s...`;

    return (
      <div className="wait-section">
        <p className="wait-section__label" role="status">
          {statusText}
        </p>
        <div className="wait-section__bar">
          <span
            className="wait-section__fill"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <button
          ref={this.cancelButtonRef}
          type="button"
          className={cancelButtonClassName}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    );
  }
}

WaitCountdown.defaultProps = {
  waitDuration: MIN_WAIT_DURATION_MS,
  cancelButtonClassName: 'button button--cancel-wait',
  requireFocus: false,
};

WaitCountdown.propTypes = {
  label: PropTypes.string.isRequired,
  waitDuration: PropTypes.number,
  onComplete: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
  cancelButtonClassName: PropTypes.string,
  requireFocus: PropTypes.bool,
};
