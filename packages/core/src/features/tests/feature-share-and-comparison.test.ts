import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RequestContextUtils } from '@core/context/request-context';
import { FeatureAccess } from '@core/features/feature-access';
import { FeatureAudience } from '@core/features/feature-audience';
import { FeatureComparison } from '@core/features/feature-comparison';
import { FeatureComparisonMaths } from '@core/features/feature-comparison-maths';
import { FeatureComparisonStore } from '@core/features/feature-comparison-store';
import { FeaturePerson } from '@core/features/feature-person';
import { VisitorPass } from '@core/features/visitor-pass';
import { FeatureTestSite } from '@core/features/tests/feature-test-site';
import { CapabilityProviderRegistry } from '@core/plugin/capabilities/capability-provider-registry';
import { FeaturesContextProxy } from '@core/plugin/context/features';
import { SiteContentRevision } from '@core/tenant/site-content-revision';

const ID = 'plugin:garden:star-map';
const PEOPLE = '_system_feature_comparison_people';
const ids = Array.from({ length: 4000 }, (_value, index) => String(index + 1));

describe('a feature open to a part of everybody', () => {
  let site: FeatureTestSite;
  let access: FeatureAccess;
  let comparisons: FeatureComparisonStore;
  const share = (percent: string) => access.rules.save(access.catalog.find(ID)!, FeatureAudience.from({ kind: 'share', members: [percent] }));
  const openTo = async (people: readonly string[]) => {
    const open = await Promise.all(people.map((id) => access.isOpen(ID, id)));
    return people.filter((_id, index) => open[index]);
  };
  const asVisitor = <T>(visitorPass: string, work: () => Promise<T>): Promise<T> => RequestContextUtils.storage.run({ visitorPass } as never, work);

  beforeEach(() => {
    SiteContentRevision.bump(null);
    site = new FeatureTestSite();
    site.install('garden', [{ key: 'star-map', name: 'Star map', starts: 'nobody' }]);
    site.install('counter', []);
    access = new FeatureAccess(site as never);
    comparisons = new FeatureComparisonStore(site.db);
  });
  afterEach(() => CapabilityProviderRegistry.reset());

  it('opens it to about as many as the share says, always the same people, and only adds people as it grows', async () => {
    await share('10');
    const first = await openTo(ids);
    expect(first.length).toBeGreaterThan(320);
    expect(first.length).toBeLessThan(480);
    expect(await openTo(ids)).toEqual(first);
    await share('50');
    const grown = new Set(await openTo(ids));
    expect(first.every((id) => grown.has(id))).toBe(true);
  });

  it('asks a signed-out visitor for their pass, and shows the usual site to whoever has none', async () => {
    await share('99');
    expect(await access.isOpen(ID, null)).toBe(false);
    expect(await asVisitor(VisitorPass.create(), () => access.hasParts())).toBe(true);
    const open = await Promise.all(Array.from({ length: 50 }, () => asVisitor(VisitorPass.create(), () => access.isOpen(ID, null))));
    expect(open.filter(Boolean).length).toBeGreaterThan(40);
  });

  it('reads only a pass this site made: one that was made up, changed or unsigned is nobody', async () => {
    const passes = new VisitorPass(site as never);
    const onSite = <T>(work: () => Promise<T>): Promise<T> => RequestContextUtils.storage.run({ tenantId: '5' } as never, work);
    const held = await onSite(() => passes.issue());
    const [pass, signature] = held.split('.');
    const read = (value: string) => onSite(() => passes.read({ [VisitorPass.COOKIE]: value }));
    expect(await read(held)).toBe(pass);
    for (const made of ['me', pass, `${VisitorPass.create()}.${signature}`, `${pass}.${'0'.repeat(64)}`]) expect(await read(made)).toBe('');
  });

  it('takes no share that is not a part', () => {
    for (const member of ['0', '100', '-5', '12.5', 'some']) expect(FeatureAudience.from({ kind: 'share', members: [member] }).isComplete).toBe(false);
  });

  it('counts each person once in the half they see, and the goal only for whoever reached it', async () => {
    const id = await comparisons.start(ID, { id: 'counter:order', label: 'Order' }, 100);
    await access.rules.save(access.catalog.find(ID)!, FeatureAudience.comparison(id));
    for (const person of ids.slice(0, 200)) await comparisons.seen(FeaturePerson.of(person));
    await comparisons.seen(FeaturePerson.of('1'));
    const [running] = await comparisons.all();
    const before = await comparisons.totals(running);
    expect(before.with.people + before.without.people).toBe(200);
    expect(before.with.people).toBe((await openTo(ids.slice(0, 200))).length);

    const features = FeaturesContextProxy.createFeaturesProxy(site.plugins.get('counter'), site as never);
    await features.reached('order', '1');
    await features.reached('order', '1');
    await features.reached('letter', '2');
    await features.reached('order', '3999');
    const after = await comparisons.totals(running);
    expect(after.with.reached + after.without.reached).toBe(1);
    expect(after[FeatureComparison.sideOf(id, FeaturePerson.of('1')) as 'with' | 'without'].reached).toBe(1);
  });

  it('gives a guest\'s goal to the visitor who made the request, whichever account it was recorded for', async () => {
    const id = await comparisons.start(ID, { id: 'counter:order', label: 'Order' }, 100);
    const pass = VisitorPass.create();
    await asVisitor(pass, () => comparisons.seen(FeaturePerson.of(null)));
    const features = FeaturesContextProxy.createFeaturesProxy(site.plugins.get('counter'), site as never);
    await asVisitor(pass, () => features.reached('order', '77'));
    expect(site.rows(PEOPLE).filter((row) => row.comparison_id === id).map((row) => row.reached)).toEqual(['1']);
  });

  it('keeps nothing of who the people were, and forgets them once it has its answer', async () => {
    await comparisons.start(ID, { id: 'counter:order', label: 'Order' }, 1);
    await comparisons.seen(FeaturePerson.of('41'));
    expect(JSON.stringify(site.rows(PEOPLE))).not.toContain('account:41');
    const [running] = await comparisons.all();
    const totals = await comparisons.totals(running);
    await comparisons.settle(running, totals);
    expect(site.rows(PEOPLE)).toHaveLength(0);
    await comparisons.seen(FeaturePerson.of('42'));
    expect(site.rows(PEOPLE)).toHaveLength(0);
    expect(await comparisons.totals((await comparisons.all())[0])).toEqual(totals);
    await comparisons.end(ID);
    expect(await comparisons.all()).toEqual([]);
  });
});

describe('what a comparison says', () => {
  const side = (people: number, reached: number) => ({ people, reached });

  it('needs more people for a smaller difference and for a rarer goal', () => {
    const needed = FeatureComparisonMaths.DIFFERENCES.map((difference) => FeatureComparisonMaths.needed(0.02, difference));
    expect(needed[0]).toBeGreaterThan(7400);
    expect(needed[0]).toBeLessThan(7900);
    expect(needed[1]).toBeGreaterThan(needed[0]);
    expect(needed[2]).toBeGreaterThan(needed[1]);
    expect(FeatureComparisonMaths.needed(0, 50)).toBe(0);
    expect(FeatureComparisonMaths.needed(0.9, 50)).toBeGreaterThan(0);
  });

  it('names nobody before there are enough people, however large the difference looks', () => {
    expect(FeatureComparisonMaths.verdict({ with: side(500, 60), without: side(500, 10) }, 7700).value).toBe('waiting');
  });

  it('names the better half when chance would not explain it, and neither when it would', () => {
    expect(FeatureComparisonMaths.verdict({ with: side(3874, 124), without: side(3861, 77) }, 7700).value).toBe('with');
    expect(FeatureComparisonMaths.verdict({ with: side(3861, 77), without: side(3874, 124) }, 7700).value).toBe('without');
    expect(FeatureComparisonMaths.verdict({ with: side(3874, 82), without: side(3861, 77) }, 7700).value).toBe('neither');
    expect(FeatureComparisonMaths.verdict({ with: side(3874, 0), without: side(3861, 0) }, 7700).value).toBe('neither');
  });
});
