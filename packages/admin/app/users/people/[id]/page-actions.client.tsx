import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { IRecordsHubItem } from '@fromcode119/react';
import { RecordsHubOpenItem } from '@/lib/records-hub-open-item';
import { IPerson } from '@/app/users/people/interfaces/person.interface';
import { bound } from '@fromcode119/react-class-components';
import { PersonEditPageState } from '@/app/users/people/[id]/page-state.client';
import { RecordPanels } from '@/components/record-panel/record-panels';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * What can be done to a person: save, grant them a login, send a reset, reassign their records, and
 * delete them.
 *
 * Deleting is offered only alongside reassignment, because a person's records outlive the person —
 * removing the row without saying where its records go is how a shop loses the owner of its orders.
 */
export abstract class PersonEditPageActions extends PersonEditPageState {
  protected async fetchPerson(): Promise<void> {
    try {
      const res = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.PERSON(this.routeId));
      const person: IPerson = res?.person;
      if (!this.mounted) return;
      this.person = person;
      this.fields = PersonEditPageState.toFields(person);
      this.pending?.mark();
      this.loading = false;
      this.notFound = !person;
      void AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.USERS)
        .then((u: any) => { if (this.mounted) this.users = Array.isArray(u?.docs) ? u.docs : (Array.isArray(u) ? u : []); })
        .catch(() => undefined);
    } catch (err: any) {
      if (!this.mounted) return;
      this.loading = false;
      // A 404 is an ANSWER — there is no such person here — not a failed load. Treated as one, it
      // offered "Retry" for a person who lives in another site, which no retry could ever find.
      if (err?.status === 404) this.notFound = true;
      else this.loadError = err?.message || AdminI18n.t('users.thePersonRecordCouldNot');
    }
  }

  @bound
  async retryLoad(): Promise<void> {
    this.loading = true;
    this.loadError = '';
    await this.fetchPerson();
  }

  /** Written by the page's save bar; the page stays open and shows what was stored. */
  protected async save(): Promise<void> {
    this.saving = true;
    this.error = '';
    try {
      await AdminApi.patch(AdminConstants.ENDPOINTS.SYSTEM.PERSON(this.routeId), this.birthDateDeclared ? { ...this.fields, birthDate: undefined } : this.fields);
      await this.fetchPerson();
    } catch (err: any) {
      this.pending?.failed();
      this.error = String(err?.message || AdminI18n.t('users.failedToSavePerson'));
    } finally {
      this.saving = false;
    }
  }

  protected async grantLogin(): Promise<void> {
    const person = this.person;
    if (!person?.email) return;
    this.granting = true;
    this.error = '';
    try {
      await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.PERSON_CREATE_USER(this.routeId), {
        email: person.email, firstName: person.firstName, lastName: person.lastName,
      });
      await this.fetchPerson();
    } catch (err: any) {
      this.error = String(err?.message || AdminI18n.t('users.failedToCreateLoginAccount'));
    } finally {
      this.granting = false;
    }
  }

  /** Admin-trigger: (re)send the linked user a password-reset / set-password email. */
  protected async sendPasswordReset(): Promise<void> {
    const userId = this.person?.userId;
    if (userId == null || userId === '') return;
    this.sendingReset = true;
    this.error = '';
    this.notice = '';
    try {
      const res: any = await AdminApi.post(AdminConstants.ENDPOINTS.AUTH.ADMIN_SEND_PASSWORD_RESET, { userId });
      this.sendingReset = false;
      this.notice = res?.emailSent === false
        ? AdminI18n.t('users.resetLinkGeneratedButThe')
        : AdminI18n.t('users.passwordResetEmailSentTo', { email: res?.email || this.person?.email || AdminI18n.t('users.theUser') });
    } catch (err: any) {
      this.sendingReset = false;
      this.error = String(err?.message || AdminI18n.t('users.failedToSendPasswordReset'));
    }
  }

  /** Delete this person (the linked login account, if any, is kept). */
  protected async remove(): Promise<void> {
    this.deleting = true;
    this.error = '';
    try {
      await AdminApi.delete(AdminConstants.ENDPOINTS.SYSTEM.PERSON(this.routeId));
      this.router?.push(AdminConstants.ROUTES.PEOPLE.ROOT);
    } catch (err: any) {
      this.deleting = false;
      this.confirmDelete = false;
      this.error = String(err?.message || AdminI18n.t('users.failedToDeletePerson'));
    }
  }

  /** Reassign (or clear, when reassignTo === '__none__') the linked login account. */
  protected async reassign(): Promise<void> {
    const userId = this.reassignTo === '__none__' ? null : this.reassignTo;
    this.reassigning = true;
    this.error = '';
    this.notice = '';
    try {
      await AdminApi.post(`${AdminConstants.ENDPOINTS.SYSTEM.PERSON(this.routeId)}/link-user`, { userId });
      this.reassigning = false;
      this.reassignOpen = false;
      this.notice = userId ? AdminI18n.t('users.loginAccountReassigned') : AdminI18n.t('users.loginAccountUnlinked');
      await this.fetchPerson();
    } catch (err: any) {
      this.reassigning = false;
      this.error = String(err?.message || AdminI18n.t('users.failedToReassignTheLogin'));
    }
  }

  /** Go to a hub record's admin page. */
  protected openRecord(item: IRecordsHubItem): void {
    RecordsHubOpenItem.open(item, (href) => RecordPanels.shared.follow(href, (address) => this.router?.push(address)));
  }

  /** Fetch a hub record's document. Separate from opening it — a record with a PDF has both. */
  protected async downloadRecord(item: IRecordsHubItem): Promise<void> {
    await RecordsHubOpenItem.download(item, (href) => this.router?.push(href));
  }
}
