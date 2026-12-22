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
  RecordSteps.of(collection, record, items, provided).map((step) => [step.name, step.state, step.date]);

describe('RecordSteps', () => {
  it('takes a date only from the record or the linked record, never from anywhere else', () => {
    expect(read({ createdAt: '2026-01-02', money: 'paid' })).toEqual([['made', 'done', '2026-01-02'], ['paid', 'done', ''], ['papers', 'open', ''], ['sent', 'open', '']]);
  });

  it('does not call a linked record a reached stage when the stage names its own condition', () => {
    const steps = RecordSteps.of(collection, { money: 'awaiting' }, [item('payment', '2026-01-03')], ['payment']);
    expect(steps.find((step) => step.name === 'paid')).toMatchObject({ state: 'open', date: '', href: '/x/y/payment' });
  });

  it('reaches a stage by its linked record alone, on that record\'s day', () => {
    expect(read({}, [item('payment.papers', '2026-01-04')])[2]).toEqual(['papers', 'done', '2026-01-04']);
  });

  it('leaves out what the record or the site does not have', () => {
    expect(read({ delivery: 'none' }, [], []).map(([name]) => name)).toEqual(['made', 'paid']);
  });

  it('ends a stopped record where it stopped', () => {
    expect(read({ createdAt: '2026-01-02', state: 'off' })).toEqual([['made', 'done', '2026-01-02'], ['stopped', 'stopped', '']]);
  });
});
