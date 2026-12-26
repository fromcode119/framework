import { SitePathUtils } from '@core/utils/site-path-utils';
import { UrlUtils } from '@core/utils/url-utils';
import { ApplicationUrlResolver } from '@core/application-url-resolver';
import { EnvUtils } from '@core/utils/env-utils';

export class ApplicationUrlUtils {
  static readonly API_APP = 'api';

  static readonly ADMIN_APP = 'admin';

  static readonly FRONTEND_APP = 'frontend';

  static readonly DOCKER_INTERNAL_API_BASE_URL = 'http://api:3000';

  static readonly LOCALHOST_PRIMARY_API_BASE_URL = 'http://localhost:3000';

  static readonly LOCALHOST_FALLBACK_API_BASE_URL = 'http://localhost:4000';
  static readonly OWN_PORTS_ENV = 'FROMCODE_OWN_LISTEN_PORTS';

  static normalizeBaseUrlCandidate(
    value: unknown,
    options: { stripApiPath?: boolean } = {},
  ): string {
    return ApplicationUrlResolver.normalizeBaseUrlCandidate(value, options);
  }

  static readEnvironmentBaseUrl(
    envKeys: string[],
    options: { stripApiPath?: boolean } = {},
  ): string {
    return ApplicationUrlResolver.readEnvironmentBaseUrl(envKeys, options);
  }

  /**
   * Wire the DB-backed app URL settings — the ONLY source of an app's public address (see
   * {@link readAppBaseUrlFromEnvironment}); pass `null` to unregister. This reader is deliberately NOT
   * consulted by {@link readAppInternalBaseUrlFromEnvironment}.
   */
  static registerAppUrlSettingsReader(reader: ((app: string) => string | null) | null): void {
    ApplicationUrlResolver.registerAppUrlSettingsReader(reader);
  }

  /**
   * Resolves the base URL configured for an app in admin Settings (never the environment — a domain
   * is not deployment configuration; the name is kept for existing callers), ALWAYS returning a clean base with NO
   * trailing slash, or '' when unresolved. Callers MUST NOT post-process the return (no
   * `.replace(/\/+$/, '')`, no manual slash-joining) — use {@link joinApiPath} to append a
   * path. The empty-string case is the deliberate "no URL configured" contract; callers fall
   * back to a relative path.
   */
  static readAppBaseUrlFromEnvironment(app: string): string {
    return ApplicationUrlResolver.readAppBaseUrlFromEnvironment(app);
  }

  /**
   * The base URL to use when one app of this deployment calls ANOTHER one directly, server to server.
   *
   * Same contract as {@link readAppBaseUrlFromEnvironment} — clean base, no trailing slash, `''` when
   * unresolved — but it prefers the deployment-internal address (`INTERNAL_API_URL`,
   * `INTERNAL_ADMIN_URL`, `INTERNAL_FRONTEND_URL`, which in Docker are the service names) over the
   * app's public URL. The public hostname may not even resolve from inside a container, and routing an
   * internal call out through the edge proxy and back is a slower, less private path to the container
   * next door.
   *
   * **It reads the ENVIRONMENT only — never the DB-backed app URL settings, and that is a security
   * boundary, not an oversight.** A server-to-server call carries `InternalServiceAuth`'s shared
   * secret, so this value decides where a credential is SENT. `readAppBaseUrlFromEnvironment` is
   * setting-first and resolves the frontend from `frontend_url` **or `site_url`** — a content/SEO
   * setting any editor can change in the admin, and one that stays populated on a deployment that runs
   * no frontend at all (api + admin only). Through that path an operator pressing "Restart frontend"
   * would have POSTed the internal secret to whatever host that setting named, outside the
   * deployment. Where an app RUNS is deployment topology; it is declared in the deployment, not in
   * the admin.
   *
   * `''` therefore means "this deployment has not declared where that app is" — callers must report
   * that rather than guess, which is also what makes the control for an app you do not run render as
   * unavailable instead of looking live.
   */
  static readAppInternalBaseUrlFromEnvironment(app: string): string {
    return ApplicationUrlResolver.readAppInternalBaseUrlFromEnvironment(app);
  }

  /**
   * Joins a resolved app base URL with a path using exactly one slash between them, and
   * returns a leading-slash relative path when the base is empty (matching the framework's
   * "empty base = relative" contract). Pure and tiny — the canonical way to append a path to
   * any {@link readAppBaseUrlFromEnvironment} / {@link inferBrowserBaseUrl} return.
   *
   * @example
   * ApplicationUrlUtils.joinApiPath('https://api.example.com', 'v1/orders') // 'https://api.example.com/v1/orders'
   * ApplicationUrlUtils.joinApiPath('', '/v1/orders')                       // '/v1/orders'
   */
  static joinApiPath(base: string, path: string): string {
    const cleanBase = UrlUtils.trimTrailingSlash(String(base ?? '').trim());
    const cleanPath = String(path ?? '').trim().replace(/^\/+/, '');
    if (!cleanBase) {
      return `/${cleanPath}`;
    }
    return cleanPath ? `${cleanBase}/${cleanPath}` : cleanBase;
  }

  static readAppBasePathFromEnvironment(app: string): string {
    return ApplicationUrlResolver.readAppBasePathFromEnvironment(app);
  }

  /**
   * Where a SERVER process reaches the api, in order: the deployment's internal address
   * (`INTERNAL_API_URL`), the api URL configured in Settings, then the container service and loopback.
   */
  static getServerApiBaseUrlCandidates(): string[] {
    const values = [
      ApplicationUrlUtils.readAppInternalBaseUrlFromEnvironment(ApplicationUrlUtils.API_APP),
      ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.API_APP),
      ApplicationUrlUtils.DOCKER_INTERNAL_API_BASE_URL,
      ApplicationUrlUtils.LOCALHOST_PRIMARY_API_BASE_URL,
      ApplicationUrlUtils.LOCALHOST_FALLBACK_API_BASE_URL,
    ];

    return ApplicationUrlResolver.unique(values.map((value) => ApplicationUrlUtils.normalizeBaseUrlCandidate(value, { stripApiPath: true })))
      .filter((value) => !ApplicationUrlUtils.isOwnLoopbackAddress(value));
  }

  /**
   * The admin and the storefront are launched on the same port numbers the api uses in a container
   * (3000). A loopback guess on one of those ports reaches THIS process, not the api — each request it
   * serves then fetches itself again, and the process drowns in its own calls. The launcher records the
   * ports it listens on so those guesses are skipped.
   */
  static recordOwnPorts(ports: number[]): void {
    process.env[ApplicationUrlUtils.OWN_PORTS_ENV] = ports.filter((port) => Number.isFinite(port) && port > 0).join(',');
  }

  static isOwnLoopbackAddress(value: string): boolean {
    const ownPorts = String(process.env[ApplicationUrlUtils.OWN_PORTS_ENV] || '').split(',').filter(Boolean);
    if (!ownPorts.length) return false;
    const parsed = ApplicationUrlUtils.parseAbsoluteUrl(value);
    if (!parsed || !ApplicationUrlUtils.isLoopbackCandidate(parsed)) return false;
    const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    return ownPorts.includes(port);
  }

  static derivePlatformDomain(...values: Array<unknown>): string {
    for (const value of values) {
      const parsed = value instanceof URL ? value : ApplicationUrlUtils.parseAbsoluteUrl(value);
      if (!parsed) {
        continue;
      }

      const hostname = parsed.hostname.toLowerCase();
      if (ApplicationUrlUtils.isLoopbackCandidate(parsed)) {
        return hostname;
      }

      const role = ApplicationUrlUtils.detectHostRole(parsed);
      if (role && hostname.startsWith(`${role}.`)) {
        return hostname.slice(role.length + 1);
      }

      return hostname;
    }

    return '';
  }

  /**
   * Infers the browser-side base URL for an app, ALWAYS returning a clean base with NO
   * trailing slash, or '' (server/no-window or unresolved). Callers MUST NOT post-process the
   * return (no `.replace(/\/+$/, '')`, no manual slash-joining) — use {@link joinApiPath} to
   * append a path; an empty base is the deliberate "fall back to a relative URL" contract.
   */
  static inferBrowserBaseUrl(targetApp?: string): string {
    if (EnvUtils.isServer()) {
      return '';
    }

    // A site shown under a path of another site's address calls everything under that path.
    const sitePath = SitePathUtils.current();
    if (sitePath) return `${window.location.origin}${sitePath}`;
    const currentBaseUrl = ApplicationUrlUtils.normalizeBaseUrlCandidate(window.location?.origin || '');
    if (!currentBaseUrl || !targetApp) {
      return UrlUtils.trimTrailingSlash(currentBaseUrl);
    }

    if (ApplicationUrlUtils.isLoopbackCandidate(currentBaseUrl)) {
      return UrlUtils.trimTrailingSlash(currentBaseUrl);
    }

    const parsed = ApplicationUrlUtils.parseAbsoluteUrl(currentBaseUrl);
    if (!parsed) {
      return UrlUtils.trimTrailingSlash(currentBaseUrl);
    }

    const currentApp = ApplicationUrlUtils.detectHostRole(parsed);
    if (!currentApp || currentApp === targetApp) {
      return UrlUtils.trimTrailingSlash(currentBaseUrl);
    }

    const nextHostname = parsed.hostname.replace(
      new RegExp(`^${currentApp}(?=\\.|$)`, 'i'),
      String(targetApp || '').trim().toLowerCase(),
    );
    if (!nextHostname || nextHostname === parsed.hostname) {
      return UrlUtils.trimTrailingSlash(currentBaseUrl);
    }

    return UrlUtils.trimTrailingSlash(
      `${parsed.protocol}//${nextHostname}${parsed.port ? `:${parsed.port}` : ''}${parsed.pathname || ''}`,
    );
  }

  static translateBaseUrlToApp(value: unknown, targetApp: string): string {
    const parsed = ApplicationUrlUtils.parseAbsoluteUrl(value);
    if (!parsed) {
      return '';
    }

    const normalizedTargetApp = String(targetApp || '').trim().toLowerCase();
    const normalizedBaseUrl = ApplicationUrlUtils.normalizeBaseUrlCandidate(parsed);
    if (!normalizedTargetApp || ApplicationUrlUtils.isLoopbackCandidate(parsed)) {
      return normalizedBaseUrl;
    }

    const currentApp = ApplicationUrlUtils.detectHostRole(parsed);
    if (!currentApp || currentApp === normalizedTargetApp) {
      return normalizedBaseUrl;
    }

    const nextHostname = parsed.hostname.replace(
      new RegExp(`^${currentApp}(?=\\.|$)`, 'i'),
      normalizedTargetApp,
    );
    if (!nextHostname || nextHostname === parsed.hostname) {
      return normalizedBaseUrl;
    }

    return UrlUtils.trimTrailingSlash(
      `${parsed.protocol}//${nextHostname}${parsed.port ? `:${parsed.port}` : ''}${parsed.pathname || ''}`,
    );
  }

  static detectHostRole(value: URL | unknown): string {
    return ApplicationUrlResolver.detectHostRole(value);
  }

  static hasHostRole(value: URL | unknown, role: string): boolean {
    return ApplicationUrlUtils.detectHostRole(value) === String(role || '').trim().toLowerCase();
  }

  static isLoopbackCandidate(value: URL | unknown): boolean {
    return ApplicationUrlResolver.isLoopbackCandidate(value);
  }

  static parseAbsoluteUrl(value: unknown): URL | null {
    return ApplicationUrlResolver.parseAbsoluteUrl(value);
  }

  static deriveBasePathFromUrl(value: unknown, defaultPath = ''): string {
    return ApplicationUrlResolver.deriveBasePathFromUrl(value, defaultPath);
  }

  static normalizePathPrefix(value: unknown): string {
    return ApplicationUrlResolver.normalizePathPrefix(value);
  }
}
