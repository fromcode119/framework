import { IProgramNativeSiteReport } from '@/lib/ssr/program/interfaces/program-native-site-report.interface';
import { ProgramNativeReport } from '@/lib/ssr/program/program-native-report';
import { ProgramTranslation } from '@/lib/ssr/program/program-translation';

/**
 * One site's native renderer status as the console shows it: the record its pages left in this process,
 * with what lyite.js cannot run in that generation's program. Null when this process has drawn no page of it.
 */
export class ProgramNativeStatus {
  static forSite(siteId: string): IProgramNativeSiteReport | null {
    const record = ProgramNativeReport.recordOf(siteId);
    if (!record) return null;
    const problems = ProgramTranslation.problemsOf(record.generation);
    return {
      mode: record.mode,
      available: record.available,
      signature: record.generation.signature,
      since: new Date(record.since).toISOString(),
      lastPageAt: new Date(record.lastPageAt).toISOString(),
      problems,
      translationFailure: problems ? null : ProgramNativeReport.translationFailure(record.generation.token),
      served: { ...record.served },
      checks: { ...record.checks },
      lastDifferent: record.lastDifferent,
    };
  }
}
