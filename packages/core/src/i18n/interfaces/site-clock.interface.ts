/** How a site writes a moment in time: its timezone, its 12- or 24-hour clock, and the language and country it writes dates in. */
export interface ISiteClock {
  /** IANA timezone (Settings → General → System Timezone), e.g. `Europe/Sofia`. */
  timeZone: string;
  /** `h12` or `h23`, from Settings → General → Time format and the site's language. */
  hourCycle: Intl.DateTimeFormatOptions['hourCycle'];
  /** Language tag for `Intl`: the site's language as its country writes it (`en-GB`); '' when no language is set. */
  language: string;
}
