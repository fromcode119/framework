import { IProgramNativeSiteRecord } from '@/lib/ssr/program/interfaces/program-native-site-record.interface';

/** What `ProgramNativeReport` keeps for the process: each site's record, and why a program was not translated, by token. */
export interface IProgramNativeReportStore {
  sites: Map<string, IProgramNativeSiteRecord>;
  failures: Map<string, string>;
}
