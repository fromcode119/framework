import { describe, expect, it } from 'vitest';
import { AuthUtils } from '@api/utils/auth';

describe('AuthUtils.isValidEmail', () => {
  it.each(['dave@hargreave.co.uk', 'o.brien+site@mail.example.ie', 'иван@пример.бг', 'a@xn--e1afmkfd.xn--90ais'])('takes %s', (email) => {
    expect(AuthUtils.isValidEmail(email)).toBe(true);
  });

  it.each(['dave@hargreave,co.uk', 'dave@hargreave', 'dave@.com', 'dave@-x.com', 'da ve@x.com', 'dave@x..com', 'a@b@c.com', ''])('refuses "%s"', (email) => {
    expect(AuthUtils.isValidEmail(email)).toBe(false);
  });
});
