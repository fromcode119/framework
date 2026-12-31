/** A period in calendar days: an edge is `null` (at once / no end), `''` (a date not picked yet) or `YYYY-MM-DD`. */
export interface IPeriodValue {
  start: string | null;
  end: string | null;
}
