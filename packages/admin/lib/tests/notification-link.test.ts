// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { AdminPathUtils } from '@/lib/admin-path';
import { NotificationLink } from '@/lib/notification-link';

describe('NotificationLink', () => {
  const at = (base: string) => vi.spyOn(AdminPathUtils, 'basePath').mockReturnValue(base);

  it('opens the console address an alert closes with, and leaves it out of the words', () => {
    at('/admin');
    const said = NotificationLink.of({ body: 'New review\nBy Ana\n\nOpen it: /admin/social/moderation?x=1' });
    expect([said.link, said.body]).toEqual(['/social/moderation?x=1', 'New review\nBy Ana']);
    expect(NotificationLink.of({ body: `Hi\n${window.location.origin}/admin/orders/7` }).link).toBe('/orders/7');
  });

  it('leaves any other address, and a declared link, as they are', () => {
    at('/admin');
    expect(NotificationLink.of({ body: 'Look: https://example.com/admin/orders' })).toMatchObject({ link: '', body: 'Look: https://example.com/admin/orders' });
    expect(NotificationLink.of({ body: 'Look: /shop' }).link).toBe('');
    expect(NotificationLink.of({ link: '/my', body: 'Text' })).toMatchObject({ link: '/my', body: 'Text' });
  });

  it('leaves the address out of the words when the alert declares the same page', () => {
    at('');
    expect(NotificationLink.of({ link: '/orders/7', body: 'Sold\nOpen: https://other.example/orders/7' })).toMatchObject({ link: '/orders/7', body: 'Sold' });
  });

  it('never leads to another site through an address written like a path', () => {
    at('');
    for (const link of ['//evil.example/x', '/\\evil.example/x', '/.//evil.example/x', '/x/..//evil.example/x', '/\t/evil.example/x']) expect(NotificationLink.of({ link, body: 'Text' }).link).toBe('');
    expect(NotificationLink.of({ body: 'Open: /admin//evil.example/x' }).link).toBe('');
  });

  it('opens a standard-mount address in a console served at the root', () => {
    at('');
    expect(NotificationLink.of({ body: 'New review\nOpen: /admin/social/moderation' })).toMatchObject({ link: '/social/moderation', body: 'New review' });
    expect(NotificationLink.of({ body: 'Look: /shop' }).link).toBe('');
  });
});
