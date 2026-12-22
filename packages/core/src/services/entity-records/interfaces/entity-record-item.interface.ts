/** A single record contributed by a provider (one invoice, declaration, order, …). */
export interface IEntityRecordItem {
  /** Stable id, unique within the contributing provider. */
  id: string;
  /** Display bucket, e.g. 'Invoices', 'Declarations', 'Orders'. */
  group: string;
  /** Machine kind for filtering/icons, e.g. '<plugin>:<record>'. */
  kind: string;
  title: string;
  subtitle?: string;
  status?: string;
  /**
   * Opaque trailing label, rendered VERBATIM by the framework at the row's trailing
   * edge. The framework attaches NO meaning to it — the owning plugin decides what it
   * is (a money string it formatted itself, a count, a short status, …). The framework
   * is domain-agnostic and holds no money/currency concept whatsoever.
   */
  trailing?: string;
  /** ISO date used for timeline sorting (newest first). */
  date?: string;
  /**
   * When this record reached the stages it stands for, by the stage's name (`paid`, `invoiced`, `shipped`,
   * `delivered`): shared vocabulary, like the correlation keys. A subject showing its stages
   * (`admin.record.steps`) takes the day from here. An empty day: not reached, or no one recorded when.
   * Given at all, a stage not named is one this record does not stand for (a refund is no payment received).
   */
  dates?: Record<string, string>;
  /**
   * Other correlation keys of the SAME matter this record can state. A subject that knows its order only
   * by id learns the order's number from the order itself, and so reaches what is filed under the number.
   * Only for the one record the subject belongs to — never for a list of similar ones.
   */
  keys?: Record<string, string>;
  /** Admin path to open the record (RuntimeLocationUtils.toAdminPath on the client). */
  href?: string;
  /** API path to download the document (PDF, file, …). */
  downloadUrl?: string;
  /** lucide-react icon name. */
  icon?: string;
  badges?: string[];
  /** The part of the subject this record belongs to; stamped from its provider unless the item names one. */
  part?: string;
}
