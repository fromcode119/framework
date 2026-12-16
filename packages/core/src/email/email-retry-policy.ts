/**
 * Which failed sends are worth trying again, and when.
 *
 * Only a failure the mail server or the network calls temporary: a full plan, a refused login burst, a
 * dropped connection. An address that does not exist, or a site that may not send mail, fails at once.
 */
export class EmailRetryPolicy {
  private static readonly MINUTE_MS = 60_000;
  /** Minutes until the next attempt, by attempts made. A full daily plan frees within a day; the last waits cover two. */
  private static readonly WAITS = [5, 15, 60, 120, 240, 360, 360, 720, 720, 720];
  private static readonly NETWORK_CODES = ['ECONNECTION', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'EAI_AGAIN'];

  static isTemporary(error: unknown): boolean {
    const failure = (error ?? {}) as { code?: unknown; responseCode?: unknown; message?: unknown };
    const status = Number(failure.responseCode);
    const message = String(failure.message ?? error ?? '');
    // 5.4.5 is "daily sending limit exceeded": permanent by its number, over when the plan frees.
    if (/\b5\.4\.5\b/.test(message)) return true;
    if (status >= 400 && status < 500) return true;
    if (EmailRetryPolicy.NETWORK_CODES.includes(String(failure.code ?? ''))) return true;
    // Several providers report one joined message, without the codes.
    return !status && (/\b4\d\d[ -]4\.\d+\.\d+/.test(message) || EmailRetryPolicy.NETWORK_CODES.some((code) => message.includes(code)));
  }

  /** When to try again after `attempts` attempts, or null when it is time to give up. */
  static nextAt(attempts: number, now = Date.now()): Date | null {
    const minutes = EmailRetryPolicy.WAITS[attempts - 1];
    return minutes ? new Date(now + minutes * EmailRetryPolicy.MINUTE_MS) : null;
  }
}
