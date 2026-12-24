import { ReactNode } from 'react';
import { Reactor, prop } from '@fromcode119/react-class-components';
import { AccountClass } from '@react/account/account-class';
import { AccountSummaryStore } from '@react/account/account-summary-store';

/** A menu entry's count from its contributor, when it has one; nothing otherwise. */
export class AccountNavCount extends Reactor {
  @prop declare section: string;

  componentDidMount(): void {
    this.subscribe((onChange) => AccountSummaryStore.subscribe(onChange));
  }

  render(): ReactNode {
    const count = AccountSummaryStore.section(this.section)?.count;
    return count ? <span className={AccountClass.of('navcount')}>{count}</span> : null;
  }
}
