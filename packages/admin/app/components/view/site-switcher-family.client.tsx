import { ReactNode } from 'react';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { SiteFamily } from '@/lib/tenants/site-family';

/** A main site that holds others: how many can be opened there, and the way in to them. */
export class SiteSwitcherFamily extends PureReactor {
  @prop declare family: SiteFamily;
  @prop declare onOpen: (family: SiteFamily) => void;

  @bound private open(): void {
    this.onOpen(this.family);
  }

  render(): ReactNode {
    return (
      <button type="button" className="fc-menu-action" data-site-family={this.family.main.id} onClick={this.open}>
        <span className="fc-menu-action__text"><span className="fc-menu-action__label">{this.family.main.place}</span></span>
        <span className="fc-menu-action__end fc-site-list__more">{this.family.size}<FrameworkIcons.ChevronRight size={15} /></span>
      </button>
    );
  }
}
