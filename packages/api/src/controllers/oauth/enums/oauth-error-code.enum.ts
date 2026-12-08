import { Enum } from '@fromcode119/react-class-components';

/**
 * The error codes OAuth 2.1 defines (RFC 6749 §4.1.2.1 / §5.2, RFC 7591 §3.2.2, RFC 8707 §2), sent to the
 * client exactly as spelled here — a client branches on the string, so it is carried as a VALUE.
 */
export class OAuthErrorCode extends Enum {
  static readonly INVALID_REQUEST = new OAuthErrorCode('invalid_request');
  static readonly INVALID_CLIENT = new OAuthErrorCode('invalid_client');
  static readonly INVALID_GRANT = new OAuthErrorCode('invalid_grant');
  static readonly UNAUTHORIZED_CLIENT = new OAuthErrorCode('unauthorized_client');
  static readonly UNSUPPORTED_GRANT_TYPE = new OAuthErrorCode('unsupported_grant_type');
  static readonly UNSUPPORTED_RESPONSE_TYPE = new OAuthErrorCode('unsupported_response_type');
  static readonly INVALID_SCOPE = new OAuthErrorCode('invalid_scope');
  static readonly INVALID_TARGET = new OAuthErrorCode('invalid_target');
  static readonly ACCESS_DENIED = new OAuthErrorCode('access_denied');
  static readonly INVALID_REDIRECT_URI = new OAuthErrorCode('invalid_redirect_uri');
  static readonly INVALID_CLIENT_METADATA = new OAuthErrorCode('invalid_client_metadata');
  static readonly SLOW_DOWN = new OAuthErrorCode('slow_down');

  private constructor(value: string) {
    super(value);
  }
}
