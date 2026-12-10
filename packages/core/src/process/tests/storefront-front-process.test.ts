import { afterEach, describe, expect, it } from 'vitest';
import { StorefrontFrontProcess } from '@core/process/storefront-front-process';
import { InternalServiceAuth } from '@core/security/internal-service-auth';
import { FrontendWarmup } from '@core/process/frontend-warmup';

/** Where the native front asks the api for plans: named by the launcher, switched off by one setting. */
describe('StorefrontFrontProcess.planApi', () => {
  const previous = process.env[InternalServiceAuth.ENV_KEY];
  afterEach(() => {
    if (previous === undefined) delete process.env[InternalServiceAuth.ENV_KEY];
    else process.env[InternalServiceAuth.ENV_KEY] = previous;
  });

  it('names the api document-plan route with the internal secret', () => {
    process.env[InternalServiceAuth.ENV_KEY] = 'storefront-front-process-test-secret-0123456789';
    const api = StorefrontFrontProcess.planApi('http://api:3000/', undefined);
    expect(api?.url).toMatch(/^http:\/\/api:3000\/api\/(v\d+\/)?internal\/document-plan$/);
    expect(api?.headers).toEqual(InternalServiceAuth.requestHeaders());
    expect(StorefrontFrontProcess.planApi('http://api:3000', 'api')).not.toBeNull();
  });

  it('asks the storefront alone when switched off, or with no api or no secret', () => {
    process.env[InternalServiceAuth.ENV_KEY] = 'storefront-front-process-test-secret-0123456789';
    expect(StorefrontFrontProcess.planApi('http://api:3000', ' Storefront ')).toBeNull();
    expect(StorefrontFrontProcess.planApi('', undefined)).toBeNull();
    delete process.env[InternalServiceAuth.ENV_KEY];
    expect(StorefrontFrontProcess.planApi('http://api:3000', undefined)).toBeNull();
  });
});

/** The front warms every site itself when the api plans: what it reads, and the wait for the api's secret. */
describe('StorefrontFrontProcess.warmUp and awaitPlanApi', () => {
  const previous = process.env[InternalServiceAuth.ENV_KEY];
  afterEach(() => {
    if (previous === undefined) delete process.env[InternalServiceAuth.ENV_KEY];
    else process.env[InternalServiceAuth.ENV_KEY] = previous;
  });

  it('names the routing map, the site renderers and a site\'s config on the api, with the warm-up\'s own limits', () => {
    process.env[InternalServiceAuth.ENV_KEY] = 'storefront-front-process-test-secret-0123456789';
    const warm = StorefrontFrontProcess.warmUp('http://api:3000/');
    expect(warm.routingUrl).toMatch(/^http:\/\/api:3000\/api\/(v\d+\/)?internal\/routing$/);
    expect(warm.renderersUrl).toMatch(/^http:\/\/api:3000\/api\/(v\d+\/)?internal\/site-renderers$/);
    expect(warm.siteConfigUrl).toMatch(/^http:\/\/api:3000\/api\/(v\d+\/)?system\/frontend$/);
    expect(warm.headers).toEqual(InternalServiceAuth.requestHeaders());
    expect(warm).toMatchObject({ siteTimeoutMs: FrontendWarmup.SITE_TIMEOUT_MS, budgetMs: FrontendWarmup.TOTAL_BUDGET_MS, apiWaitMs: FrontendWarmup.API_WAIT_MS });
  });

  it('waits for the secret the api writes on its first boot, and gives up when the warm-up would', async () => {
    delete process.env[InternalServiceAuth.ENV_KEY];
    let clock = 0;
    const pauses: number[] = [];
    const api = await StorefrontFrontProcess.awaitPlanApi('http://api:3000', () => clock, async (ms) => {
      pauses.push(ms);
      clock += ms;
      if (pauses.length === 3) process.env[InternalServiceAuth.ENV_KEY] = 'storefront-front-process-test-secret-0123456789';
    });
    expect(pauses).toHaveLength(3);
    expect(api?.headers).toEqual(InternalServiceAuth.requestHeaders());
    delete process.env[InternalServiceAuth.ENV_KEY];
    clock = 0;
    expect(await StorefrontFrontProcess.awaitPlanApi('http://api:3000', () => clock, async (ms) => { clock += ms; })).toBeNull();
    expect(clock).toBeGreaterThanOrEqual(FrontendWarmup.API_WAIT_MS);
  });
});
