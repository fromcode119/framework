import { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { Platform } from '@fromcode119/react-class-components';
import { SdkClient, BrowserStateClient, LocalPathUtils, RouteConstants, SystemConstants, SitePathUtils } from '@fromcode119/core/client';
import { PluginComponent } from '@react/view/plugin-component.client';
import { FrameworkTranslations } from '@react/i18n/framework-translations';
import { PasswordInput } from '@react/auth/password-input';

/**
 * Shared base for the framework-default auth forms (login / register / forgot / reset). Owns the
 * framework session mechanism (`SystemAuthClient` for the calls, `SystemAuthSession` for storing the
 * token+user) resolved from the plugin runtime api — the SAME path AccountAuthGate uses — plus the
 * neutral, theme-agnostic markup so every form looks presentable standalone. Styling lives in semantic
 * `fc-auth*` CSS classes shipped as a framework frontend global stylesheet (`app/auth.css`); a branded
 * theme rebrands purely by overriding those classes and never touches this — this is the zero-config default.
 */
export abstract class AuthFormBase<P = Record<string, unknown>, S = Record<string, unknown>>
  extends PluginComponent<P, S> {
  protected readonly browserState = new BrowserStateClient();

  /**
   * False until this browser has taken the form over. The form arrives as server markup first, and a
   * submission in that window is the browser's own: it reloads the page with what was typed and
   * signs nobody in. The submit button stays disabled until then, which also stops Enter.
   */
  protected ready = false;

  componentDidMount(): void {
    this.ready = true;
    this.forceUpdate();
  }

  /** Marks a submit button that is off only because the page is still starting, so it is not drawn as refused. */
  protected get waitingAttributes(): Record<string, string> {
    return this.ready ? {} : { 'data-waiting': '' };
  }

  /** Framework auth calls: login / register / forgotPassword / resetPassword / resendVerification. */
  protected get systemAuth(): any {
    return new SdkClient(this.api).getSystemAuth();
  }

  /** Framework session store: `storeSession(token, user)` — writes the auth cookie + cached user. */
  protected get session(): any {
    return new SdkClient(this.api).getSystemAuthSession();
  }

  /** One of the site's public settings, as the page carries it. */
  protected systemSetting(key: string): unknown {
    return ((this.globalSettings[SystemConstants.PUBLIC_SETTINGS_NAMESPACE] || {}) as Record<string, unknown>)[key];
  }

  /** Translate with an English default so the framework renders complete even with no locale pack. */
  protected tr(key: string, fallback: string, params?: Record<string, any>): string {
    const own = (this.props as { words?: Record<string, string> })?.words?.[key];
    if (own) return Object.entries(params || {}).reduce((text, [name, value]) => text.split(`{{${name}}}`).join(String(value)), own);
    // A route that resolved its document locale (the framework /login) reads the framework copy in that
    // locale on both sides, so the server and the first client render paint the same words.
    const documentLocale = String((this.props as { documentLocale?: string })?.documentLocale || '');
    if (documentLocale) {
      const value = FrameworkTranslations.in(documentLocale, key, params);
      if (value !== key) return value;
    }
    return this.t(key, params, fallback);
  }

  /**
   * The visitor-facing reason a request was refused, in the page's language. The server sends a `code`
   * (`AuthErrorCode`) next to its English `error`; the code is translated as `auth.errors.<code>`. A refusal
   * without a known code shows the form's own translated `fallback` — never the server's English text.
   */
  protected errorMessage(error: any, fallback: string): string {
    const body = error?.response?.data || error?.data || error?.body || error?.payload || {};
    const code = String(body?.code || '').trim();
    if (!code) return fallback;
    const key = `auth.errors.${code}`;
    const translated = this.tr(key, '', body?.params);
    return translated && translated !== key ? translated : fallback;
  }

  /** Where a sign-in continues: a same-site `?next=` path ({@link LocalPathUtils}), else the account page. */
  protected get afterAuthPath(): string {
    return this.requestedNext || RouteConstants.SEGMENTS.ACCOUNT;
  }

  /** The same-site `?next=` path this page was opened with, or empty. */
  protected get requestedNext(): string {
    return Platform.isBrowser ? LocalPathUtils.safe(this.browserState.readQueryParamFromWindow('next')) : '';
  }

  /** The sign-in page, carrying {@link requestedNext} on so the person still lands where they were going. */
  protected get loginHref(): string {
    return this.withNext(RouteConstants.SEGMENTS.LOGIN);
  }

  /**
   * Follow a sign-in link with `next` read NOW. The server renders the page without the address's query,
   * so the `href` it sent is plain `/login`, and hydration does not rewrite an attribute: a link with no
   * click handler of its own would drop `next` on the way to sign-in.
   */
  protected goToLogin(event: ReactMouseEvent): void {
    if (!Platform.isBrowser) return;
    event.preventDefault();
    window.location.assign(SitePathUtils.href(this.loginHref));
  }

  /** `path` with {@link requestedNext} carried on, when there is one. */
  protected withNext(path: string): string {
    const next = this.requestedNext;
    return next ? `${path}${path.includes('?') ? '&' : '?'}next=${encodeURIComponent(next)}` : path;
  }

  /** After a successful sign-in, go to {@link afterAuthPath}. */
  protected navigateAfterAuth(): void {
    if (!Platform.isBrowser) return;
    window.location.assign(SitePathUtils.href(this.afterAuthPath));
  }

  /** Neutral labelled text/password/email field used by every form. */
  protected renderField(
    label: string,
    type: string,
    value: string,
    onChange: (value: string) => void,
    options: { autoComplete?: string; placeholder?: string; name?: string } = {},
  ): ReactNode {
    return (
      <label className="fc-auth__field">
        <span className="fc-auth__label">{label}</span>
        {type === 'password' ? (
          <PasswordInput
            value={value}
            onChange={onChange}
            name={options.name}
            autoComplete={options.autoComplete}
            placeholder={options.placeholder}
            inputClassName="fc-auth__input"
            block="fc-auth__password"
            showLabel={this.tr('auth.showPassword', 'Show password')}
            hideLabel={this.tr('auth.hidePassword', 'Hide password')}
          />
        ) : <input
          type={type}
          name={options.name}
          value={value}
          autoComplete={options.autoComplete}
          placeholder={options.placeholder}
          onChange={(event) => onChange(event.target.value)}
          className="fc-auth__input"
        />}
      </label>
    );
  }
}
