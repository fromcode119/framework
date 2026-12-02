import type { ChangeEvent, ReactNode } from 'react';
import { PureReactor, bound, prop, state } from '@fromcode119/react-class-components';
import { CircleRecognition, CircleSignInPage } from '@fromcode119/core/client';
import { Checkbox } from '@/components/ui/view/checkbox.client';
import { EditSheet } from '@/components/ui/view/edit-sheet.client';
import { Input } from '@/components/ui/view/input.client';
import { CircleAdmins } from '@/app/sites/circles/circle-admins.client';
import { CircleRecord } from '@/lib/tenants/circle-record';
import type { CircleDraft } from '@/lib/tenants/circle-draft';
import { CircleSignInFields } from '@/app/sites/circles/circle-sign-in-fields.client';
import { SiteRecord } from '@/lib/tenants/site-record';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * One circle in the side drawer: its name and its sites. A site already in another circle is shown,
 * with that circle's name, and cannot be ticked — it has to be taken out there first.
 *
 * The page mounts a new sheet for each circle it opens, so the fields start from that circle.
 */
export class CircleSheet extends PureReactor {
  /** `null` while creating one. */
  @prop declare circle: CircleRecord | null;
  @prop declare circles: CircleRecord[];
  @prop declare sites: SiteRecord[];
  @prop declare isOpen: boolean;
  @prop declare saving: boolean;
  @prop declare error: string;
  @prop declare onClose: () => void;
  @prop declare onSave: (draft: CircleDraft) => void;

  @state private name = '';
  @state private chosen: string[] = [];
  @state private signInPage = String(CircleSignInPage.OWN.value);
  @state private signInSiteId = '';
  @state private recognition = String(CircleRecognition.IMMEDIATE.value);

  componentDidMount(): void {
    this.name = this.circle?.name ?? '';
    this.chosen = this.circle?.siteIds ?? [];
    this.signInPage = this.circle?.signInPage || this.signInPage;
    this.signInSiteId = this.circle?.signInSiteId ?? '';
    this.recognition = this.circle?.recognition || this.recognition;
  }

  @bound private onName(event: ChangeEvent<HTMLInputElement>): void {
    this.name = event.target.value;
  }

  private toggle(id: string, checked: boolean): void {
    this.chosen = checked ? [...this.chosen, id] : this.chosen.filter((entry) => entry !== id);
  }

  /** The sites ticked, in the list's order; the first holds the sign-in until another is chosen. */
  private get chosenSites(): SiteRecord[] {
    return this.sites.filter((site) => this.chosen.includes(site.id));
  }

  private get effectiveSignInSiteId(): string {
    return this.chosen.includes(this.signInSiteId) ? this.signInSiteId : this.chosenSites[0]?.id ?? '';
  }

  @bound private onSignInPage(value: string): void {
    this.signInPage = value;
  }

  @bound private onSignInSite(value: string): void {
    this.signInSiteId = value;
  }

  @bound private onRecognition(value: string): void {
    this.recognition = value;
  }

  @bound private submit(): void {
    this.onSave({
      name: this.name, siteIds: this.chosen,
      signInPage: this.signInPage, signInSiteId: this.effectiveSignInSiteId, recognition: this.recognition,
    });
  }

  private renderSite(site: SiteRecord): ReactNode {
    const holder = this.circles.find((circle) => circle.id !== this.circle?.id && circle.siteIds.includes(site.id));
    return (
      <Checkbox
        key={site.id}
        className="fc-circles__site"
        checked={this.chosen.includes(site.id)}
        disabled={Boolean(holder)}
        onChange={(checked: boolean) => this.toggle(site.id, checked)}
        label={(
          <span className="fc-sites__name">
            <span className="fc-sites__slug">{site.slug}</span>
            <span className="fc-sites__id">{holder ? AdminI18n.t('circles.inCircle', { name: holder.name }) : site.primaryHost}</span>
          </span>
        )}
      />
    );
  }

  render(): ReactNode {
    return (
      <EditSheet
        isOpen={this.isOpen}
        title={this.circle ? AdminI18n.t('circles.editCircle') : AdminI18n.t('circles.newCircle')}
        onClose={this.onClose}
        onSave={this.submit}
        saving={this.saving}
        error={this.error}
      >
        <div className="fc-form-stack">
          <Input label={AdminI18n.t('circles.name')} value={this.name} onChange={this.onName} maxLength={80} autoFocus />
          <fieldset className="fc-circles__sites">
            <legend className="fc-circles__legend">{AdminI18n.t('circles.sites')}</legend>
            {this.sites.map((site) => this.renderSite(site))}
          </fieldset>
          <CircleSignInFields
            sites={this.chosenSites}
            signInPage={this.signInPage}
            signInSiteId={this.effectiveSignInSiteId}
            recognition={this.recognition}
            onSignInPage={this.onSignInPage}
            onSignInSite={this.onSignInSite}
            onRecognition={this.onRecognition}
          />
          {this.circle ? <CircleAdmins circleId={this.circle.id} /> : null}
        </div>
      </EditSheet>
    );
  }
}
