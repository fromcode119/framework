import { afterEach, describe, expect, it } from 'vitest';
import { StorefrontFrontProcess } from '@core/process/storefront-front-process';
import { InternalServiceAuth } from '@core/security/internal-service-auth';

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
