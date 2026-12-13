import React from 'react';
import PropTypes from 'prop-types';
import MessageTypes from '../../enums/messages';
import { openOptionsPage } from '../../utils/functions';

export default class DomainButton extends React.Component {
  constructor(props) {
    super(props);

    this.state = {
      domain: '',
      isBlocked: false,
      isValidUrl: false,
      parentDomain: null,
    };

    this.handleDomainClicked = this.handleDomainClicked.bind(this);
  }

  async componentDidMount() {
    this.mounted = true;
    const activeTabUrl = await browser.runtime.sendMessage({
      type: MessageTypes.GET_CURRENT_DOMAIN,
    });

    if (activeTabUrl !== false && this.mounted) {
      await this.refreshDomainState(activeTabUrl);
    }
  }

  componentWillUnmount() {
    this.mounted = false;
  }

  async refreshDomainState(domain) {
    const matchingDomains = await browser.runtime.sendMessage({
      type: MessageTypes.GET_MATCHING_BLOCKED_DOMAINS,
      domain,
    });
    if (!this.mounted) {
      return;
    }
    this.setState({
      domain,
      isValidUrl: true,
      isBlocked: matchingDomains.length > 0,
      parentDomain: matchingDomains.find((blockedDomain) => blockedDomain !== domain) || null,
    });
  }

  handleDomainClicked() {
    if (this.state.isBlocked === true) {
      const allowDomain = () => this.updateDomainInBlockedList({
        type: MessageTypes.START_ALLOWING_DOMAIN,
        domain: this.state.domain,
      });

      if (this.props.onAllowDomain) {
        this.props.onAllowDomain(this.state.domain, allowDomain);
      } else {
        allowDomain();
      }
    }

    if (this.state.isBlocked === false) {
      this.updateDomainInBlockedList({
        type: MessageTypes.START_BLOCKING_DOMAIN,
        domain: this.state.domain,
      });
    }
  }

  updateDomainInBlockedList({ type, domain }) {
    return browser.runtime
      .sendMessage({
        type,
        domain,
      })
      .then(() => this.refreshDomainState(domain));
  }

  render() {
    if (this.state.parentDomain) {
      return (
        <div className="add-domain-section">
          <button className="button button-manage" onClick={openOptionsPage}>
            Manage block of
            {' '}
            {this.state.parentDomain}
          </button>
        </div>
      );
    }
    return (
      <div className="add-domain-section">
        {this.state.isValidUrl && (
          <button
            className={`button ${
              this.state.isBlocked ? 'button-remove' : 'button-add'
            }`}
            onClick={this.handleDomainClicked}
          >
            {this.state.isBlocked ? 'Allow' : 'Block'}
            {' '}
            {this.state.domain}
          </button>
        )}
      </div>
    );
  }
}

DomainButton.defaultProps = {
  onAllowDomain: null,
};

DomainButton.propTypes = {
  onAllowDomain: PropTypes.func,
};
