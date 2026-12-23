import { ReactNode } from 'react';
import { Input } from '@/components/ui/view/input.client';
import { Label } from '@/components/ui/view/label.client';
import { DateTimePicker } from '@/components/ui/date-time-picker/view/index.client';
import { AdminComponent } from '@/components/view/admin-component.client';
import { IPerson } from '@/app/users/people/interfaces/person.interface';
import { IPersonEditPageFields } from '@/app/users/people/[id]/interfaces/person-edit-page-fields.interface';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { PendingSave } from '@/lib/settings/pending-save';

/**
 * The person being edited, as a list of FIELDS rather than a fixed form.
 *
 * The base of this page's chain — the loads and writes, then the markup.
 *
 * The fields come from the collection's own schema, so a field added to People appears here without
 * this screen naming it; a hand-listed form would silently stop showing new ones.
 */
export abstract class PersonEditPageState extends AdminComponent {
  @prop declare params: Promise<{ id: string }>;

  @state routeId = '';
  @state person: IPerson | null = null;
  @state fields: IPersonEditPageFields = { firstName: '', lastName: '', displayName: '', email: '', phone: '', birthDate: '' };
  @state loading = true;
  @state saving = false;
  @state granting = false;
  @state sendingReset = false;
  @state notice = '';
  @state error = '';
  @state notFound = false;
  /** Set when the person request FAILED. Distinct from `notFound`, which means the server answered
   *  and the record does not exist — a failed request must never be reported as "does not exist". */
  @state loadError = '';
  @state users: Array<{ id: number; email?: string; username?: string }> = [];
  @state confirmDelete = false;
  @state deleting = false;
  @state reassignOpen = false;
  @state reassignTo = '';
  @state reassigning = false;

  /**
   * The site declares the birth date as one of its person fields: it is then shown and saved there, once,
   * and not a second time among the names and contacts.
   */
  @state birthDateDeclared = false;

  @bound protected fieldsDeclared(keys: string[]): void {
    this.birthDateDeclared = keys.includes('birthDate');
  }

  protected mounted = false;
  /** The identity fields as the page's save bar sees them. */
  protected pending: PendingSave | null = null;

  protected static toFields(person: IPerson | null): IPersonEditPageFields {
    return {
      firstName: String(person?.firstName ?? ''),
      lastName: String(person?.lastName ?? ''),
      displayName: String(person?.displayName ?? ''),
      email: String(person?.email ?? ''),
      phone: String(person?.phone ?? ''),
      birthDate: String(person?.birthDate ?? ''),
    };
  }

  protected set<K extends keyof IPersonEditPageFields>(key: K, value: string): void {
    this.fields = { ...this.fields, [key]: value };
  }

  protected field(label: string, key: keyof IPersonEditPageFields, type = 'text', locked = false): ReactNode {
    return <Input label={label} type={type} value={this.fields[key]} disabled={this.saving || locked} onChange={(e) => this.set(key, e.target.value)} />;
  }

  /** A calendar day, picked with the console's own picker. */
  protected dayField(label: string, key: keyof IPersonEditPageFields): ReactNode {
    return (
      <div className="fc-field-stack w-full">
        <Label>{label}</Label>
        <DateTimePicker value={this.fields[key]} showTime={false} disabled={this.saving} onChange={(next: string | null) => this.set(key, next || '')} />
      </div>
    );
  }
}
