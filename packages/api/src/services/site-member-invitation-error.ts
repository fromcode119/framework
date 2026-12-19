/**
 * Raised when an address that already has an account cannot be added from a site's Team page. The
 * users controller answers it with a 409 carrying `code`; nothing else catches it.
 */
export class SiteMemberInvitationError extends Error {
  static readonly ALREADY_MEMBER = 'already_member';
  static readonly ACCOUNT_NOT_SHARED = 'account_managed_by_platform';

  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'SiteMemberInvitationError';
  }

  static alreadyMember(): SiteMemberInvitationError {
    return new SiteMemberInvitationError(SiteMemberInvitationError.ALREADY_MEMBER,
      'This person is already on the team. Change their role from the list instead.');
  }

  static notShared(): SiteMemberInvitationError {
    return new SiteMemberInvitationError(SiteMemberInvitationError.ACCOUNT_NOT_SHARED,
      'This address belongs to an account that only the platform administrator can add to a site.');
  }
}
