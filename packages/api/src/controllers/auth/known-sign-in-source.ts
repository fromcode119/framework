import { NetworkAddressUtils } from '@fromcode119/core';
import { AuthSessionRecordService } from '@api/controllers/auth/auth-session-record-service';

/**
 * Whether a sign-in comes from somewhere the account has used before: a device AND an address that its
 * earlier sessions already show. Only a sign-in from somewhere new is worth a security email.
 *
 * A device is its user agent without version numbers, so a browser or system update is not a new
 * device. An address is the IPv4 address, or the IPv6 /64 — inside that block a machine changes its
 * own address on its own.
 */
export class KnownSignInSource {
  static includes(sessions: any[], userAgent: unknown, ipAddress: unknown): boolean {
    const device = KnownSignInSource.device(userAgent);
    const address = KnownSignInSource.address(ipAddress);
    const earlier = sessions.map((session) => AuthSessionRecordService.normalize(session));
    return earlier.some((session) => KnownSignInSource.device(session.userAgent) === device)
      && earlier.some((session) => KnownSignInSource.address(session.ipAddress) === address);
  }

  private static device(userAgent: unknown): string {
    return String(userAgent || '').replace(/\d+(?:[._]\d+)*/g, '').trim().toLowerCase();
  }

  private static address(ipAddress: unknown): string {
    return NetworkAddressUtils.subscriber(ipAddress) || NetworkAddressUtils.normalize(ipAddress);
  }
}
