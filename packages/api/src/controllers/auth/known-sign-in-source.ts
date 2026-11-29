import { NetworkAddressUtils } from '@fromcode119/core';
import { AuthSessionRecordService } from '@api/controllers/auth/auth-session-record-service';

/**
 * Whether a sign-in comes from somewhere the account has used before: one earlier session shows this
 * device at this address. Only a sign-in from somewhere new is worth a security email.
 *
 * A session that was logged out still counts, since logging out revokes it. A password change starts
 * the history again. A missing device or address is never a match.
 *
 * A device is its user agent without version numbers, so a browser or system update is not a new
 * device. An address is the IPv4 address, or the IPv6 /64 — inside that block a machine changes its
 * own address on its own.
 */
export class KnownSignInSource {
  static includes(sessions: any[], userAgent: unknown, ipAddress: unknown, passwordChangedAt?: unknown): boolean {
    const device = KnownSignInSource.device(userAgent);
    const address = KnownSignInSource.address(ipAddress);
    if (!device || !address) return false;
    const since = Date.parse(String(passwordChangedAt || '')) || 0;
    return sessions.map((session) => AuthSessionRecordService.normalize(session)).some((session) =>
      KnownSignInSource.device(session.userAgent) === device
      && KnownSignInSource.address(session.ipAddress) === address
      && (!since || Date.parse(session.createdAt) >= since));
  }

  private static device(userAgent: unknown): string {
    return String(userAgent || '').replace(/\d+(?:[._]\d+)*/g, '').trim().toLowerCase();
  }

  private static address(ipAddress: unknown): string {
    return NetworkAddressUtils.subscriber(ipAddress) || NetworkAddressUtils.normalize(ipAddress);
  }
}
