import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { UiFieldUtils } from '@/lib/ui';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FieldHelpButton } from '@/components/collection/view/field-help-button.client';
import { FieldLockControl } from '@/components/collection/view/field-lock-control.client';

/**
 * A value the operator may not edit, drawn as a FIELD: the same label row and the same box, at the same
 * height and in the same place as the editable field beside it.
 *
 * A read-only field keeps the structure and spacing of the enabled one and changes only what says
 * "not yours to type in": no shadow, a recessed fill, a lock where the cursor would go (Carbon,
 * read-only states). Drawn as bare text next to boxed inputs, a row of three fields read as two
 * captions and one field, in two sizes — the reader could not tell they were the same kind of thing.
 * Who writes the value is behind the help control; the lock unlocks the record.
 */
export class FieldLockedRow extends PureReactor {
  @prop declare label: string;
  @prop declare value: string;
  @prop declare description?: string;
  @prop declare hideLabel?: boolean;
  @prop declare helpOpen: boolean;
  @prop declare onToggleHelp: () => void;
  /** True when this operator may unlock the record's read-only fields. */
  @prop declare canUnlock: boolean;
  @prop declare onUnlock: () => void;
  /** The description as a line under the name, on a settings row — see `FieldSummary`. */
  @prop declare summary?: ReactNode;
  /**
   * What the box shows in place of `value`, for a value the row cannot name by itself: a related record is
   * stored as its id and named by its title, which its own control reads.
   */
  @prop declare content?: ReactNode;

  render(): ReactNode {
    const text = String(this.value ?? '').trim();
    const description = String(this.description || '').trim();
    return (
      <div className="fc-field-locked">
        {/* With no label (the section's title already names it) the help control goes into the box beside
            the lock: on a row of its own it was a lone ⓘ over the field. */}
        {!this.hideLabel ? (
          <div className="fc-field-head mb-1 min-h-[22px]">
            <div className="flex min-w-0 items-center gap-1">
              <span className={`${UiFieldUtils.TEXT.LABEL} !mb-0`}>{this.label}</span>
              {description && <FieldHelpButton label={this.label} open={this.helpOpen} onToggle={this.onToggleHelp} text={description} />}
            </div>
            {this.summary}
          </div>
        ) : null}
        <div className="fc-locked-value">
          {this.content ?? (
            <span className={`fc-locked-value__text${text ? '' : ' fc-locked-value__text--empty'}`} title={text || undefined}>
              {text || AdminI18n.t('ui.field.notSet')}
            </span>
          )}
          {this.hideLabel && description ? <FieldHelpButton label={this.label} open={this.helpOpen} onToggle={this.onToggleHelp} text={description} /> : null}
          <FieldLockControl label={this.label} canUnlock={this.canUnlock} onUnlock={this.onUnlock} />
        </div>
        {this.helpOpen && description && !this.summary && <p className={UiFieldUtils.TEXT.SUBTEXT}>{description}</p>}
      </div>
    );
  }
}
