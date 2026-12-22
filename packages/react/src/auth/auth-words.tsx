import { ReactNode } from 'react';
import { Context as ReactorContext, PureReactor, prop } from '@fromcode119/react-class-components';

/**
 * A site's own words for the sign-in pages: what stands inside reads each key given here instead of the
 * framework's copy, so a theme can offer the headings and lines of those pages as settings. A key left out,
 * or left blank, keeps the framework's words.
 */
export class AuthWords extends PureReactor {
  static readonly context = new ReactorContext<Record<string, string>>({}).raw;

  /** By translation key, for example `auth.login.title`. */
  @prop declare words: Record<string, string>;

  @prop declare children?: ReactNode;

  render(): ReactNode {
    return <AuthWords.context.Provider value={this.words}>{this.children}</AuthWords.context.Provider>;
  }
}
