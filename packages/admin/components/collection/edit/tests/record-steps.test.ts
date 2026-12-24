import { describe, expect, it } from 'vitest';
import { RecordSteps } from '@/components/collection/edit/record-steps';

const collection = {
  fields: [{ name: 'state', type: 'select', options: [{ label: 'Called off', value: 'off' }] }],
  admin: { record: {
    steps: [
      { name: 'made', label: 'Made', field: 'createdAt' },
      { name: 'paid', label: 'Paid', when: { field: 'money', in: ['paid'] }, part: 'payment' },
      { name: 'papers', label: 'Papers', part: 'payment.papers' },
      { name: 'sent', label: 'Sent', field: 'sentAt', only: { field: 'delivery', notIn: ['none'] } },
    ],
    stopped: { field: 'state', in: ['off'] },
  } },
};
const item = (part: string, date: string) => ({ id: part, group: 'g', kind: 'k', title: 't', part, date, href: `/x/y/${part}` });
const read = (record: any, items: any[] = [], provided: string[] = ['payment', 'payment.papers']) =>
  RecordSteps.of(collection, record, items, provided).map((step) => [step.name, step.stopped ? 'stopped' : step.done ? 'done' : 'open', step.date]);

describe('RecordSteps', () => {
  it('takes a date only from the record or the linked record, never from anywhere else', () => {
    expect(read({ createdAt: '2026-01-02', money: 'paid' })).toEqual([['made', 'done', '2026-01-02'], ['paid', 'done', ''], ['papers', 'open', ''], ['sent', 'open', '']]);
  });

  it('asks every condition of a stage, inside a structured field too, however it was stored', () => {
    const parcels = { admin: { record: { steps: [{ name: 'sent', label: 'Sent', field: 'sentAt', only: [{ field: 'delivery', notIn: ['none'] }, { field: 'address.type', notIn: ['virtual'] }] }] } } };
    const shown = (record: any) => RecordSteps.of(parcels, record, [], []).length;
    expect([shown({ address: { type: 'office' } }), shown({}), shown({ address: { type: 'virtual' } }), shown({ address: '{"type":"virtual"}' }), shown({ delivery: 'none' })]).toEqual([1, 1, 0, 0, 0]);
  });

  it('does not call a linked record a reached stage when the stage names its own condition', () => {
    const steps = RecordSteps.of(collection, { money: 'awaiting' }, [item('payment', '2026-01-03')], ['payment']);
    expect(steps.find((step) => step.name === 'paid')).toMatchObject({ done: false, date: '', href: '/x/y/payment' });
  });

  it('reaches a stage by its linked record alone, on that record\'s day', () => {
    expect(read({}, [item('payment.papers', '2026-01-04')])[2]).toEqual(['papers', 'done', '2026-01-04']);
  });

  it('takes the day a linked record gives for the stage, and does not count one that gives none', () => {
    const payment = { ...item('payment', '2026-01-03'), dates: { paid: '2026-01-05' } };
    expect(read({ money: 'paid' }, [payment])[1]).toEqual(['paid', 'done', '2026-01-05']);
    // Part of the money arrived: the record itself says it is not paid.
    expect(read({ money: 'partly' }, [payment])[1]).toEqual(['paid', 'open', '']);
    expect(read({}, [{ ...item('payment.papers', '2026-01-04'), dates: { papers: '' } }])[2]).toEqual(['papers', 'open', '']);
  });

  it('does not open a record that says it stands for other stages', () => {
    const refund = { ...item('payment', '2026-01-01'), dates: {} };
    const steps = RecordSteps.of(collection, {}, [refund, { ...item('payment', '2026-01-03'), href: '/x/y/9', dates: { paid: '' } }], ['payment']);
    expect(steps.find((step) => step.name === 'paid')?.href).toBe('/x/y/9');
  });

  it('leaves out what the record or the site does not have', () => {
    expect(read({ delivery: 'none' }, [], []).map(([name]) => name)).toEqual(['made', 'paid']);
  });

  it('puts reached stages in the order of their days, and keeps the declared order within one day', () => {
    expect(read({ createdAt: '2026-01-02', sentAt: '2026-01-04' }, [item('payment.papers', '2026-01-05')]).map(([name]) => name)).toEqual(['made', 'paid', 'sent', 'papers']);
    expect(read({ createdAt: '2026-01-02T10:00:00Z', sentAt: '2026-01-05T08:00:00Z' }, [item('payment.papers', '2026-01-05T09:00:00Z')]).map(([name]) => name)).toEqual(['made', 'paid', 'papers', 'sent']);
  });

  it('ends a stopped record where it stopped', () => {
    expect(read({ createdAt: '2026-01-02', state: 'off' })).toEqual([['made', 'done', '2026-01-02'], ['stopped', 'stopped', '']]);
  });
});
