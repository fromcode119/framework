import { OAuthErrorCode } from '@api/controllers/oauth/enums/oauth-error-code.enum';

/**
 * A refusal the OAuth endpoints send as `{ error, error_description }` (RFC 6749 §5.2). Thrown by the
 * services and turned into a response by the controller, so every endpoint answers in the one shape a
 * client library parses.
 */
export class OAuthError extends Error {
  constructor(readonly code: OAuthErrorCode, readonly description: string, readonly status = 400) {
    super(description);
  }

  toJSON(): { error: string; error_description: string } {
    return { error: String(this.code.value), error_description: this.description };
  }
}
