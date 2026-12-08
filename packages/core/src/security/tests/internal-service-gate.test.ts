import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BootstrapSecretsService } from '@core/security/bootstrap-secrets-service';
import { InternalServiceAuth } from '@core/security/internal-service-auth';
import { InternalServiceSecret } from '@core/security/internal-service-secret';
import { InternalServiceSecretFile } from '@core/security/internal-service-secret-file';
import { InternalServiceGate } from '@core/security/internal-service-gate';

/**
 * The admin and storefront take the internal secret from the environment first, otherwise from the
 * one file the api shares it through — never from `secrets.json`, which holds every other secret. An
 * install with neither must say so (503), not answer 403 as if the caller were wrong.
 */
describe('InternalServiceSecret / InternalServiceGate', () => {
  let dir: string;

  const call = (secret: string | null) =>
    new Request('http://frontend/internal/ssr-status', { headers: secret === null ? {} : { [InternalServiceAuth.HEADER]: secret } });

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-internal-secret-'));
    for (const key of ['JWT_SECRET', 'INTEGRATION_SECRET_KEY', 'INTERNAL_SERVICE_SECRET', 'SECRET_KEY']) vi.stubEnv(key, '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('the api shares a GENERATED secret alone, owner-only, and nothing else of secrets.json', () => {
    BootstrapSecretsService.ensure(dir);
    const file = InternalServiceSecretFile.pathIn(dir);

    expect(fs.readFileSync(file, 'utf8').trim()).toBe(process.env.INTERNAL_SERVICE_SECRET);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(fs.readdirSync(path.dirname(file))).toEqual([InternalServiceSecretFile.FILE_NAME]);
  });

  it('the api never writes a secret the environment supplied', () => {
    vi.stubEnv('INTERNAL_SERVICE_SECRET', 'set-by-the-operator');
    BootstrapSecretsService.ensure(dir);

    expect(fs.existsSync(InternalServiceSecretFile.pathIn(dir))).toBe(false);
  });

  it('keeps the environment value when one is set, whatever the file holds', () => {
    vi.stubEnv('INTERNAL_SERVICE_SECRET', 'from-the-environment');
    InternalServiceSecretFile.write(dir, 'from-the-file');

    expect(InternalServiceSecret.resolve(dir)).toBe(true);
    expect(InternalServiceAuth.secret()).toBe('from-the-environment');
  });

  it('takes the shared value from the file when the environment has none', () => {
    InternalServiceSecretFile.write(dir, 'from-the-file');

    expect(InternalServiceSecret.resolve(dir)).toBe(true);
    expect(InternalServiceAuth.secret()).toBe('from-the-file');
  });

  it('reports no secret when there is neither, and creates nothing', () => {
    expect(InternalServiceSecret.resolve(dir)).toBe(false);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('picks the file up on a later call when the api writes it after this app started', () => {
    expect(InternalServiceSecret.resolve(dir)).toBe(false);
    InternalServiceSecretFile.write(dir, 'written-later');
    expect(InternalServiceSecret.resolve(dir)).toBe(true);
  });

  it('answers 503 naming the missing secret when this app has none, 403 for a wrong one, and lets the right one through', async () => {
    vi.spyOn(InternalServiceSecret, 'resolve').mockImplementation(() => InternalServiceAuth.isConfigured());

    const unconfigured = InternalServiceGate.refusal(call('anything'), 'frontend');
    expect(unconfigured?.status).toBe(503);
    expect((await unconfigured!.json()).reason).toContain(InternalServiceAuth.ENV_KEY);

    vi.stubEnv('INTERNAL_SERVICE_SECRET', 'right');
    expect(InternalServiceGate.refusal(call('wrong'), 'frontend')?.status).toBe(403);
    expect(InternalServiceGate.refusal(call(null), 'frontend')?.status).toBe(403);
    expect(InternalServiceGate.refusal(call('right'), 'frontend')).toBeNull();
  });
});
