import { RouteConstants } from '@fromcode119/core/client';
import { RequestScope } from '../request-scope';
import { ServerApi } from '../server-api/server-api';

/** Whether this request carries a session the api confirms, asked once however many steps of the page need it. */
export class AccountSession {
  /** The framework's own session probe — the same endpoint the client gate treats as authoritative. */
  private static readonly PROBE_PATH = `${RouteConstants.SEGMENTS.AUTH}${RouteConstants.SEGMENTS.ME_PERSON}`;

  /**
   * Fails CLOSED. An unreachable API means the session is unknown, and "unknown" must not resolve to
   * "signed in" on the one surface whose entire job is to be private.
   */
  static readonly confirmed = RequestScope.memo(async (): Promise<{ person: unknown } | null> => {
    const outcome = await ServerApi.serverFetchResponseOutcome(AccountSession.PROBE_PATH);
    if (outcome.isUnreachable) return null;
    const response = outcome.value;
    // The probe sits behind the auth guard: a guest gets 401, so a 200 IS a session. Requiring a person
    // record as well turned away every account that has none yet — an administrator created in the
    // console, on a site where the person is not made on read — and sent them back to the login page
    // after every successful sign-in. The body must still be the probe's own answer (it always carries
    // `person`, null included) — a 200 from anything else in front of the API is not a session.
    if (!response?.ok) return null;
    const body = await response.json().catch(() => null);
    return body && typeof body === 'object' && 'person' in body ? { person: (body as { person: unknown }).person } : null;
  });
}
