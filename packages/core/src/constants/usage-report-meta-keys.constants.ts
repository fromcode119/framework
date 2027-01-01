/**
 * The usage report (Settings → General → Usage report). Part of `SystemConstants.META_KEY` — spread into
 * `SystemMetaKeys.ALL` — and split out only for size.
 */
export class UsageReportMetaKeys {
  static readonly ALL = {
    /**
     * The operator's switch. The first-run wizard shows it turned on and stores what was answered there. An
     * installation set up before the wizard asked stays off until its operator turns it on.
     */
    USAGE_REPORT_ENABLED: 'usage_report_enabled',
    /** Set once the operator has answered, in the wizard, the dashboard or Settings: the dashboard then stops asking. */
    USAGE_REPORT_ANSWERED: 'usage_report_answered',
    /** Where the report goes. Blank uses `UsageReportDefaults.ADDRESS`, which the admin states beside the field. */
    USAGE_REPORT_URL: 'usage_report_url',
    /** The random id the report carries, made the first time a report is built. Written by the api. */
    USAGE_REPORT_INSTALL_ID: 'usage_report_install_id',
    /** When the last report was sent and how it went. Written by the api, shown read-only. */
    USAGE_REPORT_STATUS: 'usage_report_status',
  } as const;
}
