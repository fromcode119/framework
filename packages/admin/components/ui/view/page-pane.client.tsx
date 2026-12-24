import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { ArrowUpRight, Smartphone, X } from 'lucide-react';
import { AdminClass } from '@/lib/admin-class';

/** A page standing beside what is being said about it, as a sheet of its own: its name, its views, and the way to it. */
export class PagePane extends PureReactor {
  @prop declare title: ReactNode;
  /** The two or three ways to look at it, for example as it is and as it will be. */
  @prop declare views?: Array<{ id: string; label: string }>;
  /** The id of the one it is looked at now. */
  @prop declare active?: string;
  @prop declare onView?: (id: string) => void;
  /** Turns on the switch to the width of a phone. */
  @prop declare onPhone?: () => void;
  @prop declare phone?: boolean;
  @prop declare phoneLabel?: string;
  @prop declare onOpen?: () => void;
  @prop declare openLabel?: string;
  /** The way back where the sheet covers the whole screen. */
  @prop declare onClose?: () => void;
  @prop declare closeLabel?: string;
  /** Said across the sheet: what to do on it right now. */
  @prop declare hint?: ReactNode;
  @prop declare children?: ReactNode;

  render(): ReactNode {
    const name = AdminClass.of('page-pane');
    return (
      <section className={`${name}${this.phone ? ` ${name}--phone` : ''}`}>
        <header className={`${name}__bar`}>
          {this.onClose ? <button type="button" className={`${name}__tool ${name}__close`} aria-label={this.closeLabel} title={this.closeLabel} onClick={this.onClose}><X size={20} /></button> : null}
          <h2 className={`${name}__title`}>{this.title}</h2>
          {this.views?.length ? (
            <div className={`${name}__views`} role="group">
              {this.views.map((view) => <button key={view.id} type="button" aria-pressed={view.id === this.active} onClick={() => this.onView?.(view.id)}>{view.label}</button>)}
            </div>
          ) : null}
          {this.onPhone ? <button type="button" className={`${name}__tool ${name}__phone`} aria-pressed={Boolean(this.phone)} aria-label={this.phoneLabel} title={this.phoneLabel} onClick={this.onPhone}><Smartphone size={20} /></button> : null}
          {this.onOpen ? <button type="button" className={`${name}__tool`} onClick={this.onOpen}><ArrowUpRight size={20} /><span>{this.openLabel}</span></button> : null}
        </header>
        {this.hint ? <p className={`${name}__hint`} role="status">{this.hint}</p> : null}
        <div className={`${name}__page`}>{this.children}</div>
      </section>
    );
  }
}
