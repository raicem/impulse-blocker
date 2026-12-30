import React from 'react';
import PropTypes from 'prop-types';

import { MIN_WAIT_DURATION_MS } from '../utils/waitDuration';

export default class WaitCountdown extends React.Component {
  constructor(props) {
    super(props);

    this.state = { progress: 0 };
    this.waitTimer = null;
    this.completed = false;
    this.cancelButtonRef = React.createRef();

    this.updateProgress = this.updateProgress.bind(this);
  }

  componentDidMount() {
    this.startedAt = Date.now();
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
  }

  stopTimer() {
    if (this.waitTimer !== null) {
      clearInterval(this.waitTimer);
      this.waitTimer = null;
    }
  }

  updateProgress() {
    const progress = Math.min(
      (Date.now() - this.startedAt) / this.props.waitDuration,
      1,
    );

    this.setState({ progress });

    if (progress >= 1 && !this.completed) {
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
    const { progress } = this.state;

    const secondsLeft = Math.max(
      Math.ceil(((1 - progress) * waitDuration) / 1000),
      0,
    );

    return (
      <div className="wait-section">
        <p className="wait-section__label" role="status">
          {`${label} in ${secondsLeft}s...`}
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
};

WaitCountdown.propTypes = {
  label: PropTypes.string.isRequired,
  waitDuration: PropTypes.number,
  onComplete: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
  cancelButtonClassName: PropTypes.string,
};
