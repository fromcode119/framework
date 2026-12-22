import { IntegrationConfigFieldType } from '@core/integrations/enums/integration-config-field-type.enum';
import { IIntegrationTypeDefinition } from '@core/integrations/interfaces/integration-type-definition.interface';
import { IIntegrationConfigField } from '@core/integrations/interfaces/integration-config-field.interface';
import { SsoProviderUtils } from '@core/integrations/providers/sso-provider-utils';
import { ApiPathUtils } from '@core/api/api-path-utils';
import { SystemApiPaths } from '@core/constants/system-api-paths.constants';

/**
 * The `sso` integration descriptor: which providers exist, what each needs configured, and how a
 * submitted config is normalised. Behaviour lives in {@link SsoProviderUtils}.
 */
export class SsoIntegrationDefinition {
  private static readonly commonOauthFields: IIntegrationConfigField[] = [
    {
      name: 'clientId',
      label: 'Client ID',
      type: IntegrationConfigFieldType.TEXT,
      required: true,
    },
    {
      name: 'clientSecret',
      label: 'Client Secret',
      type: IntegrationConfigFieldType.PASSWORD,
      required: true,
    },
    {
      name: 'scopes',
      label: 'Scopes',
      type: IntegrationConfigFieldType.TEXT,
      description: 'Space-separated scopes. Example: "openid email profile".',
    },
  ];

  /** The extra endpoint fields a generic OIDC provider needs on top of the common OAuth ones. */
  private static readonly openIdFields: IIntegrationConfigField[] = [
    { name: 'issuer', label: 'Issuer URL', type: IntegrationConfigFieldType.TEXT, required: true },
    { name: 'authorizeUrl', label: 'Authorize URL', type: IntegrationConfigFieldType.TEXT, required: true },
    { name: 'tokenUrl', label: 'Token URL', type: IntegrationConfigFieldType.TEXT, required: true },
    { name: 'userInfoUrl', label: 'UserInfo URL', type: IntegrationConfigFieldType.TEXT, required: false },
  ];

  /**
   * A native mobile app signs in with the provider's own SDK, and the id token it gets back names the
   * APP's client ID (Google: the iOS or Android OAuth client; Apple: the bundle ID), not the web one.
   * Each such ID must be listed, or the token is refused for naming a different application.
   */
  private static readonly appClientIdsField: IIntegrationConfigField = {
    name: SsoProviderUtils.APP_CLIENT_IDS,
    label: 'Mobile app client IDs',
    type: IntegrationConfigFieldType.TEXTAREA,
    description: 'One per line. Sign-in from your iOS or Android app is accepted only for the IDs listed here.',
  };

  /** Which of the site's hosts the provider sends the visitor back to after signing in. */
  private static readonly apiHostField: IIntegrationConfigField = {
    name: SsoProviderUtils.RETURN_ON_API_HOST,
    label: 'Return to the API address',
    type: IntegrationConfigFieldType.BOOLEAN,
    description: 'On: the redirect address below is on this site\'s API host, for example api.example.com. Off, or with no API host on the site: it is on the website itself. Register whichever address is shown.',
  };

  /** One provider entry; the redirect providers differ only by key/label/description and field list. */
  private static provider(key: string, label: string, description: string, extraFields: IIntegrationConfigField[] = []) {
    return {
      key,
      label,
      description,
      fields: [...SsoIntegrationDefinition.commonOauthFields, ...extraFields, SsoIntegrationDefinition.apiHostField],
      // The storefront's "Continue with …" button returns here; the provider refuses any redirect it
      // was not told about.
      setupAddresses: [SsoIntegrationDefinition.redirectAddress(
        key,
        'Redirect URI',
        'Add this address to the allowed redirect URIs of the app you created with the provider.',
      )],
      normalizeConfig: SsoProviderUtils.normalizeSsoConfig,
      create: (config: Record<string, unknown>) => ({
        provider: key,
        ...SsoProviderUtils.normalizeSsoConfig(config),
      }),
    };
  }

  /** The "Redirect URI" a provider must be told about, for the storefront's "Continue with …" button. */
  private static redirectAddress(key: string, label: string, description: string) {
    return {
      label,
      path: ApiPathUtils.versioned(ApiPathUtils.fillPath(SystemApiPaths.ALL.AUTH.SSO_CALLBACK, { provider: key })),
      description,
      apiHostField: SsoProviderUtils.RETURN_ON_API_HOST,
    };
  }

  /**
   * Sign in with Apple, two ways. The iOS app gets Apple's identity token on the device and posts it to
   * `/auth/sso/login`: that needs only the bundle ID Apple names in the token. The website's "Continue
   * with Apple" button is a redirect sign-in: it needs a Services ID, and Apple's client secret is a token
   * the site signs with a private key from Apple, named by the team and key IDs. Leaving the website
   * fields empty keeps the button away.
   */
  private static readonly apple = {
    key: 'apple',
    label: 'Sign in with Apple',
    description: 'Sign in with Apple from your iOS app and, with a Services ID and key, on your website.',
    fields: [
      {
        name: 'clientId',
        label: 'Bundle ID',
        type: IntegrationConfigFieldType.TEXT,
        description: 'Your iOS app\'s bundle ID, for example com.example.app. Apple names it in every sign-in token from the app. Empty: no sign-in from an app.',
      },
      SsoIntegrationDefinition.appClientIdsField,
      {
        name: 'servicesId',
        label: 'Services ID (website)',
        type: IntegrationConfigFieldType.TEXT,
        description: 'The identifier of the Services ID you created for the website in Apple Developer, for example com.example.web. Empty: no "Continue with Apple" button on the site.',
      },
      {
        name: 'teamId',
        label: 'Team ID',
        type: IntegrationConfigFieldType.TEXT,
        description: 'Your Apple Developer team ID, ten characters, shown at the top right of the Apple Developer account.',
      },
      {
        name: 'keyId',
        label: 'Key ID',
        type: IntegrationConfigFieldType.TEXT,
        description: 'The ID of the key with Sign in with Apple enabled, from Certificates, Identifiers & Profiles, Keys.',
      },
      {
        name: 'privateKey',
        label: 'Private key (.p8)',
        type: IntegrationConfigFieldType.PASSWORD,
        description: 'The .p8 file Apple let you download once for that key.',
        acceptFile: ['.p8'],
      },
      {
        name: SsoProviderUtils.RETURN_ON_API_HOST,
        label: 'Return to the API address',
        type: IntegrationConfigFieldType.BOOLEAN,
        description: 'On: the Return URL below is on this site\'s API host. Off, or with no API host on the site: it is on the website itself.',
      },
    ],
    setupAddresses: [SsoIntegrationDefinition.redirectAddress(
      'apple',
      'Return URL',
      'Add this address to the Return URLs of the Services ID, and the site\'s domain to its Domains.',
    )],
    normalizeConfig: SsoProviderUtils.normalizeSsoConfig,
    create: (config: Record<string, unknown>) => ({
      provider: 'apple',
      ...SsoProviderUtils.normalizeSsoConfig(config),
    }),
  };

  /** Google hands the web client out as a JSON file; reading it saves copying two long values by hand. */
  private static readonly google = {
    ...SsoIntegrationDefinition.provider('google', 'Google OAuth', 'Sign in with Google accounts.', [SsoIntegrationDefinition.appClientIdsField]),
    settingsFile: {
      label: 'File from Google (fills Client ID and Client Secret)',
      accept: ['.json'],
      values: { clientId: 'web.client_id', clientSecret: 'web.client_secret' },
    },
  };

  static readonly definition: IIntegrationTypeDefinition<Record<string, unknown>> = {
    key: 'sso',
    label: 'Federated Login (SSO)',
    description: 'OAuth/OpenID provider credentials used for customer/admin single sign-on.',
    defaultProvider: 'google',
    // A site offers every sign-in provider it has switched on — one button each. Without this, saving one
    // provider switched every other one off, so a site could never offer more than one.
    allowMultipleActiveProviders: true,
    resolveFromEnv: SsoProviderUtils.resolveSsoFromEnv,
    providers: [
      SsoIntegrationDefinition.google,
      SsoIntegrationDefinition.apple,
      SsoIntegrationDefinition.provider('facebook', 'Facebook Login', 'Sign in with Facebook accounts. Client ID and Client Secret are the App ID and App secret of your app at developers.facebook.com. Facebook does not confirm email addresses, so a new person also presses a link we email them, once.'),
      SsoIntegrationDefinition.provider('microsoft', 'Microsoft OAuth', 'Sign in with Microsoft/Azure AD accounts.'),
      SsoIntegrationDefinition.provider('github', 'GitHub OAuth', 'Sign in with GitHub accounts.'),
      SsoIntegrationDefinition.provider(
        'openid',
        'Generic OpenID Connect',
        'Custom OpenID Connect provider (self-hosted/enterprise).',
        SsoIntegrationDefinition.openIdFields,
      ),
    ],
  };
}
