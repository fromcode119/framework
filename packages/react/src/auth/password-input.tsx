import { ReactNode } from 'react';
import { prop, Reactor, state } from '@fromcode119/react-class-components';

/**
 * A password input with a show/hide button inside it, so a person can see what they typed before
 * submitting. Shared by the auth forms and the account Security panel; each caller passes its own
 * class names, so the auth card and the account area keep their own look.
 */
export class PasswordInput extends Reactor {
  @prop declare value: string;
  @prop declare onChange: (value: string) => void;
  @prop declare name?: string;
  @prop declare autoComplete?: string;
  @prop declare placeholder?: string;
  @prop declare inputClassName: string;
  /** Block class: the wrapper is `<block>`, the button `<block>-toggle`. */
  @prop declare block: string;
  @prop declare showLabel: string;
  @prop declare hideLabel: string;

  @state revealed = false;

  private renderIcon(): ReactNode {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {this.revealed ? <line x1="3" y1="3" x2="21" y2="21" /> : null}
      </svg>
    );
  }

  render(): ReactNode {
    const label = this.revealed ? this.hideLabel : this.showLabel;
    return (
      <span className={this.block}>
        <input
          type={this.revealed ? 'text' : 'password'}
          name={this.name}
          value={this.value}
          autoComplete={this.autoComplete}
          placeholder={this.placeholder}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => this.onChange(event.target.value)}
          className={this.inputClassName}
        />
        <button
          type="button"
          className={`${this.block}-toggle`}
          aria-label={label}
          aria-pressed={this.revealed}
          title={label}
          onClick={() => { this.revealed = !this.revealed; }}
        >
          {this.renderIcon()}
        </button>
      </span>
    );
  }
}
