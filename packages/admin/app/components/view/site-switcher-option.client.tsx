import { ReactNode } from 'react';
import { PureReactor, bound, prop } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { SiteSwitcherRow } from '@/app/components/view/site-switcher-row';

/** One site to open in the switcher: a line of its own, or a short cell among the paths of one address. */
export class SiteSwitcherOption extends PureReactor {
  @prop declare row: SiteSwitcherRow;
  /** The path to show instead of the whole address, in a cell. */
  @prop declare path?: string;
  @prop declare onSelect: (row: SiteSwitcherRow) => void;

  @bound private open(): void {
    this.onSelect(this.row);
  }

  render(): ReactNode {
    const { row, path } = this;
    return (
      <button type="button" className={`fc-menu-action${path ? ' fc-site-list__path' : ''}`} aria-current={row.selected ? 'true' : undefined} aria-label={path ? row.label : undefined} title={row.title || undefined} onClick={this.open}>
        <span className="fc-menu-action__text"><span className="fc-menu-action__label">{path || row.label}</span></span>
        {path ? null : <span className="fc-dropdown-choice" data-selected={row.selected ? 'true' : 'false'}>{row.selected ? <FrameworkIcons.Check size={15} /> : null}</span>}
      </button>
    );
  }
}
