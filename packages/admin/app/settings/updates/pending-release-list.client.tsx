import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { ReleaseNotesPoints } from '@/app/settings/updates/release-notes-points';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * What every version between this installation and the newest one changed.
 *
 * "Install v0.2.16" asked an operator to agree to a number. Being one release behind is a different
 * decision from being five, and the reason to take a release is in what it says it fixed.
 *
 * The text is that version's section of the project's CHANGELOG.md (or, failing that, its release
 * commit's message). A release that said nothing in either place says so — there is no generated
 * summary, because an invented changelog is a claim about code that nobody made.
 */
export class PendingReleaseList extends PureReactor {
  @prop declare releases: Array<{ version: string; notes: string }>;

  render(): ReactNode {
    const single = this.releases.length === 1;
    const whatsNew = AdminI18n.t('settings.updates.status.whatsNew');
    return this.releases.map((release) => {
      const points = ReleaseNotesPoints.of(release.notes);
      return (
        <div key={release.version} className="fc-status-card__release">
          <h3 className="fc-status-card__points-title">{single ? whatsNew : `${whatsNew}: ${release.version}`}</h3>
          <ul className="fc-status-card__points">
            {points.length ? points.map((point, index) => <li key={index}>{point}</li>) : <li>{AdminI18n.t('settings.updates.noNotesWereWrittenFor')}</li>}
          </ul>
        </div>
      );
    });
  }
}
