import { describe, expect, it } from 'vitest';
import { AuthUtils } from '@api/utils/auth';
import { TwoFactorRecoveryCodes } from '@api/controllers/system/two-factor-recovery-codes';

/** Codes are shown as `XXXXX-XXXXX`; sign-in once hashed the dash while issuing did not, so none was accepted. */
describe('recovery codes', () => {
  it('are accepted as shown, without the dash and in lower case', () => {
    const codes = new TwoFactorRecoveryCodes({}, console, {}, () => null);
    const [code] = codes.generateRecoveryCodes(1);
    const stored = codes.hashRecoveryCode(code);
    for (const typed of [code, code.replace('-', ''), ` ${code.toLowerCase()} `]) expect(AuthUtils.hashRecoveryCode(typed)).toBe(stored);
  });
});
