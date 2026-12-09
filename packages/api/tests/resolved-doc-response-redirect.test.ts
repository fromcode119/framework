import { ResolvedDocResponseService } from '@api/services/resolved-doc-response-service';

describe('ResolvedDocResponseService redirects', () => {
  const resolved = (redirect: unknown) => ResolvedDocResponseService.normalizeResult({ type: 'redirect', plugin: '', doc: null, redirect });

  it('keeps a rule that says the path is gone, so the storefront can answer 410', () => {
    expect(resolved({ target: '', permanent: true, gone: true })?.redirect).toEqual({ target: '', permanent: true, gone: true });
  });

  it('keeps a redirect to a target, permanent only when the rule says so', () => {
    expect(resolved({ target: '/shop', permanent: true })?.redirect).toEqual({ target: '/shop', permanent: true });
    expect(resolved({ target: '/shop', permanent: false })?.redirect).toEqual({ target: '/shop', permanent: false });
  });

  it('drops a redirect that names neither a target nor gone', () => {
    expect(resolved({ target: '', permanent: true })?.redirect).toBeUndefined();
  });
});
