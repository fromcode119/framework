import { beforeAll, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { NavItemView } from '@/app/components/view/sidebar-nav-item-view.client';

beforeAll(() => { (Element.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = () => {}; });

const pages = [{ path: '/plugins/installed', label: 'Installed' }, { path: '/jobs', label: 'Jobs' }];
const row = (props: Record<string, unknown>) => <NavItemView icon={null} label="Platform" href="/plugins/installed" subItems={pages} expands {...props as any} />;
const toggle = () => screen.getByRole('button', { name: /Platform/ });

describe('a menu row that opens a list', () => {
  it('opens in place, without leading to another page', () => {
    render(row({ rawPathname: '/orders', mount: '/admin/platform' }));
    expect(screen.queryByText('Jobs')).toBeNull();
    fireEvent.click(toggle());
    expect(screen.getByText('Jobs')).toBeInTheDocument();
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
  });

  it('shuts while one of its pages is open, and opens again on the next page', () => {
    const { rerender } = render(row({ rawPathname: '/jobs', active: true }));
    fireEvent.click(toggle());
    expect(screen.queryByText('Jobs')).toBeNull();
    rerender(row({ rawPathname: '/plugins/installed', active: true }));
    expect(screen.getByText('Jobs')).toBeInTheDocument();
  });
});
