import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { ApiPathUtils } from '@core/api/api-path-utils';
import { ProjectPaths } from '@core/config/paths';
import { RouteConstants } from '@core/constants/route.constants';
import { SystemConstants } from '@core/constants/system.constants';
import { SpawnerTrust } from '@core/process/spawner-trust';
import { InternalServiceAuth } from '@core/security/internal-service-auth';
import { InternalServiceSecretFile } from '@core/security/internal-service-secret-file';

/**
 * The storefront server is not TypeScript, so it spells out what the framework defines here: the api paths it asks,
 * the header and file of the internal secret, and what its privileged spawner is configured with. This holds the two
 * together.
 */
describe('the storefront server asks the api what the framework serves', () => {
  const source = (file: string) => readFileSync(path.resolve(__dirname, '../../../../storefront-server/src', file), 'utf8');
  const constant = (text: string, name: string) => new RegExp(`const ${name}: &str = "([^"]*)";`).exec(text)?.[1];

  it('on the same paths', () => {
    const config = source('config.rs');
    expect(constant(config, 'PLAN_PATH')).toBe(ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_DOCUMENT_PLAN));
    expect(constant(config, 'ROUTING_PATH')).toBe(ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_ROUTING));
    expect(constant(config, 'RENDERERS_PATH')).toBe(ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_SITE_RENDERERS));
    expect(constant(config, 'REVISIONS_PATH')).toBe(ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_CONTENT_REVISIONS));
    expect(constant(config, 'OPEN_PAGES_PATH')).toBe(ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_OPEN_PAGES));
    expect(constant(config, 'SITE_CONFIG_PATH')).toBe(ApiPathUtils.versioned(SystemConstants.API_PATH.SYSTEM.FRONTEND));
  });

  it('with the same mark between the sheets of one style element', () => {
    const model = readFileSync(path.join(ProjectPaths.getProjectRoot(), 'packages/document-plan/src/plan/document/theme-head-model.ts'), 'utf8');
    expect(model).toContain(`SHEET_END = '${constant(source('page_css.rs'), 'SHEET_END')}'`);
  });

  it('with the same secret', () => {
    expect(constant(source('internal.rs'), 'HEADER')).toBe(InternalServiceAuth.HEADER);
    expect(constant(source('internal.rs'), 'ENV_KEY')).toBe(InternalServiceAuth.ENV_KEY);
    expect(constant(source('config.rs'), 'SECRET_FILE')).toBe(`${InternalServiceSecretFile.DIRECTORY}/${InternalServiceSecretFile.FILE_NAME}`);
  });

  it('and configures its spawner as the Node spawner is configured', () => {
    const config = source('config.rs');
    const runtime = SystemConstants.PROCESS_ISOLATION.RUNTIME_DIR;
    expect(constant(config, 'RUNTIME_DIR')).toBe(runtime);
    expect(constant(config, 'APP_USER')).toBe(SystemConstants.PROCESS_ISOLATION.RUN_AS_USER);
    const trust = SpawnerTrust.configured(runtime);
    const root = ProjectPaths.getProjectRoot();
    expect(trust.dataRoots.map((dir) => path.relative(root, dir))).toEqual([path.join('data', 'plugins')]);
    expect(trust.cwdRoots).toEqual([root, runtime]);
  });
});
