import { Alert } from '@/components/ui/view/alert.client';
import { Button } from '@/components/ui/view/button.client';
import { AdminLink } from '@/components/view/admin-link.client';
import { PageBar } from '@/components/ui/view/page-bar.client';
import { SearchField } from '@/components/ui/view/search-field.client';
import { Tabs } from '@/components/ui/view/tabs.client';
import { ListCard } from '@/components/ui/view/list-card.client';
import { ReactElement } from 'react';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { FrameworkIcons } from '@fromcode119/react';
import { DataTablePagination } from '@/components/ui/view/data-table-pagination.client';
import { PeopleRow } from '@/app/users/people/components/view/people-row.client';
import { PeopleListFilter } from '@/app/users/people/enums/people-list-filter.enum';
import { Loader } from '@/components/ui/view/loader.client';
import { CompactPageHeader } from '@/components/ui/view/compact-page-header.client';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { AdminComponent } from '@/components/view/admin-component.client';
import { state, bound } from '@fromcode119/react-class-components';
import { IPerson } from '@/app/users/people/interfaces/person.interface';
import { AdminClass } from '@/lib/admin-class';
import { PersonSource } from '@/app/users/people/person-source';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { SiteRequiredNotice } from '@/components/view/site-required-notice.client';
import { Input } from '@/components/ui/view/input.client';

export class PeoplePage extends AdminComponent {
  private mounted = false;

  private static readonly PAGE_SIZE = 20;

  @state searchQuery = '';
  @state page = 1;
  @state people: IPerson[] = [];
  @state loading = true;
  /** Which of the counted tabs is open. */
  @state filter: PeopleListFilter = PeopleListFilter.ALL;

  @bound private onFilter(id: string): void {
    this.filter = PeopleListFilter.all().find((filter) => filter.value === id) ?? PeopleListFilter.ALL;
    this.page = 1;
  }

  @bound private onSearch(value: string): void {
    this.searchQuery = value;
    this.page = 1;
  }
  @state grantConfirm: IPerson | null = null;
  @state isGranting = false;
  @state error = '';

  componentDidMount(): void {
    this.mounted = true;
    void this.fetchPeople();
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private async fetchPeople(): Promise<void> {
    try {
      const response = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.PEOPLE);
      const people: IPerson[] = response.docs || [];
      if (!this.mounted) return;
      this.people = people;
    } catch (err) {
      console.error('Failed to fetch people:', err);
    } finally {
      if (this.mounted) this.loading = false;
    }
  }

  private async grantLogin(): Promise<void> {
    const person = this.grantConfirm;
    if (!person) return;
    this.isGranting = true;
    this.error = '';
    try {
      await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.PERSON_CREATE_USER(person.id), {
        email: person.email,
        firstName: person.firstName,
        lastName: person.lastName,
      });
      await this.fetchPeople();
      this.grantConfirm = null;
    } catch (err: any) {
      this.error = String(err?.message || AdminI18n.t('users.failedToCreateLoginAccount'));
    } finally {
      this.isGranting = false;
    }
  }

  private displayName(person: IPerson): string {
    const name = [person.firstName, person.lastName].filter(Boolean).join(' ').trim();
    return person.displayName || name || person.email || AdminI18n.t('users.person', { id: person.id });
  }

  private sourceLabel(p: IPerson): string {
    return PersonSource.label(p.source, this.runtime.plugins?.menuItems);
  }

  private get filteredPeople(): IPerson[] {
    const q = this.searchQuery.toLowerCase();
    const inTab = this.people.filter((p) => this.filter.matches(p));
    const base = !q
      ? inTab
      : inTab.filter((p) =>
          this.displayName(p).toLowerCase().includes(q) || (p.email || '').toLowerCase().includes(q),
        );
    // Sorted by source, then name, so people from one source sit together.
    return [...base].sort((a, b) => {
      const s = this.sourceLabel(a).localeCompare(this.sourceLabel(b));
      return s !== 0 ? s : this.displayName(a).localeCompare(this.displayName(b));
    });
  }


  /** People belong to a site: with none to hold them, the screen says so instead (SiteRequiredNotice). */
  render(): ReactElement {
    return <SiteRequiredNotice subject="people">{this.renderPeople()}</SiteRequiredNotice>;
  }

  private renderPeople(): ReactElement {
    const theme = this.theme;
    const { searchQuery, page, loading, grantConfirm, isGranting, error } = this;
    const limit = PeoplePage.PAGE_SIZE;
    const filtered = this.filteredPeople;
    const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
    const currentPage = Math.min(page, totalPages);
    const pageItems = filtered.slice((currentPage - 1) * limit, currentPage * limit);

    if (loading) {
      return (
        <div className="flex-1 flex items-center justify-center py-20">
          <Loader label={AdminI18n.t('users.loadingPeople')} />
        </div>
      );
    }

    return (
      <div className={`w-full flex flex-col animate-in fade-in duration-500 ${AdminClass.of('settings-page')}`}>
        <CompactPageHeader
          theme={theme}
          title={AdminI18n.t('users.people')}
          subtitle={AdminI18n.t('users.everyoneInTheUnifiedIdentity')}
          actions={(
            <AdminLink href={AdminConstants.ROUTES.USERS.NEW}>
              <Button icon={<FrameworkIcons.Plus size={15} />}>{AdminI18n.t('users.createUser')}</Button>
            </AdminLink>
          )}
        />

        <div className="w-full py-6">
          {error ? <Alert tone="danger" className="mb-3">{error}</Alert> : null}

          <PageBar lead={(
            <Tabs label={AdminI18n.t('users.people')} value={this.filter.value} onChange={this.onFilter}
              tabs={PeopleListFilter.all().map((filter) => ({ id: filter.value, label: AdminI18n.t(filter.labelKey), count: this.people.filter((p) => filter.matches(p)).length }))} />
          )}>
            <SearchField placeholder={AdminI18n.t('users.searchPeopleByNameOr')} value={searchQuery} onChange={this.onSearch} />
          </PageBar>

          {pageItems.length === 0 ? (
            <ListCard empty={AdminI18n.t('users.noPeopleMatchYourQuery')} />
          ) : (
            <div className={AdminClass.of('ext-list')}>
              {pageItems.map((person) => (
                <PeopleRow key={person.id} person={person} name={this.displayName(person)} source={this.sourceLabel(person)}
                  onEdit={() => this.router?.push(AdminConstants.ROUTES.PEOPLE.DETAIL(person.id))}
                  onGrantLogin={() => { this.grantConfirm = person; }} />
              ))}
            </div>
          )}
          <DataTablePagination totalDocs={filtered.length} limit={limit} page={currentPage} onPageChange={(p: number) => { this.page = p; }} />
        </div>

        <ConfirmDialog
          isOpen={!!grantConfirm}
          onClose={() => { this.grantConfirm = null; }}
          onConfirm={() => this.grantLogin()}
          isLoading={isGranting}
          title={AdminI18n.t('users.createLoginAccount2')}
          description={AdminI18n.t('users.thisCreatesALoginAccount', { email: grantConfirm?.email })}
          confirmLabel={AdminI18n.t('users.createAccount')}
        />
      </div>
    );
  }
}
