import { describe, expect, it } from 'vitest';
import { CustomerConsole } from '@core/tenant/customer-console';
import { TenantRecord } from '@core/tenant/tenant-record';

const site = (id: string, circle: string, app = '') => TenantRecord.from({
  id, slug: id, primary_host: `${id}.test`, state: 'active', kind: 'site', circle_id: circle,
  host_aliases: JSON.stringify(app ? [app] : []), host_roles: JSON.stringify(app ? { [app]: 'customer-console' } : {}),
});

describe('CustomerConsole', () => {
  const ie = site('ie', 'c1', 'app.ie.test');
  const de = site('de', 'c1');
  const uk = site('uk', '', 'app.uk.test');
  const alone = site('alone', '');
  const all = [ie, de, uk, alone];

  it('gives a site without a console the one its circle has', () => {
    expect(all.map((entry) => CustomerConsole.hostIn(entry, all))).toEqual(['app.ie.test', 'app.ie.test', 'app.uk.test', '']);
  });

  it('serves the customers of every site that uses it, whichever is asked', () => {
    expect(CustomerConsole.sellersIn(ie, all)).toEqual(['ie', 'de']);
    expect(CustomerConsole.sellersIn(de, all)).toEqual(['de', 'ie']);
    expect(CustomerConsole.sellersIn(uk, all)).toEqual(['uk']);
  });

  it('takes none of several, because nothing says which', () => {
    const two = [...all, site('fr', 'c1', 'app.fr.test')];
    expect(CustomerConsole.hostIn(de, two)).toBe('');
    expect(CustomerConsole.sellersIn(ie, two)).toEqual(['ie']);
  });
});
