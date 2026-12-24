/** One value a {@link ChangeCard} shows: as it is, and as it would be. */
export interface IChangeCardRow {
  label: string;
  /** Absent for something new, which has nothing before it. */
  before?: string;
  after: string;
}
