import { describe, expect, it } from 'vitest';
import { EdgeAlerts } from '@core/security/edge/edge-alerts';
import type { IEdgeStopRecord } from '@core/security/edge/interfaces/edge-stop-record.interface';

class MemoryStops {
  rows: IEdgeStopRecord[] = [];
  add(address: string, alertedAt = ''): void {
    this.rows.unshift({
      id: this.rows.length + 1, address, reason: 'scanner_stopped', strikes: 5, refused: 0, hosts: ['shop.test'], paths: ['/.env'],
      stoppedAt: '2026-11-24T08:00:00.000Z', until: '2026-11-24T09:00:00.000Z', releasedAt: '', releasedBy: '', releaseAction: '', alertedAt, active: true,
    });
  }
  async list(): Promise<IEdgeStopRecord[]> { return this.rows.map((row) => ({ ...row })); }
  async markAlerted(ids: readonly number[], at: Date): Promise<void> {
    for (const row of this.rows) if (ids.includes(row.id)) row.alertedAt = at.toISOString();
  }
}

const DAY = EdgeAlerts.WINDOW_MS;

describe('EdgeAlerts', () => {
  it('tells the first stop at once, then at most one message a day naming the stops not told yet', async () => {
    let now = Date.parse('2026-11-24T08:00:00Z');
    const stops = new MemoryStops();
    const sent: Array<{ subject: string; text: string; template: string }> = [];
    const alerts = new EdgeAlerts({}, stops, () => now, async (message, template) => { sent.push({ ...message, template }); });

    stops.add('203.0.113.30');
    await alerts.scannerStopped();
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toContain('203.0.113.30');
    expect(sent[0].template).toBe('edge-scanner-stopped');

    now += 60 * 60_000;
    stops.add('203.0.113.31');
    stops.add('203.0.113.32');
    await alerts.scannerStopped();
    now += 10 * 60 * 60_000;
    await alerts.scannerStopped();
    expect(sent).toHaveLength(1);

    now = Date.parse('2026-11-24T08:00:00Z') + DAY;
    await alerts.scannerStopped();
    expect(sent).toHaveLength(2);
    expect(sent[1].subject).toContain('2 addresses');
    expect(sent[1].text).toContain('203.0.113.31');
    expect(sent[1].text).toContain('24 hours');
    expect(sent[1].text).not.toContain('203.0.113.30');

    await alerts.scannerStopped();
    expect(sent).toHaveLength(2);
  });

  it('remembers across a restart: a fresh instance does not repeat a message sent within the day', async () => {
    const now = Date.parse('2026-11-24T12:00:00Z');
    const stops = new MemoryStops();
    stops.add('203.0.113.40', new Date(now - 60 * 60_000).toISOString());
    stops.add('203.0.113.41');
    const sent: unknown[] = [];
    const restarted = new EdgeAlerts({}, stops, () => now, async (message) => { sent.push(message); });
    await restarted.scannerStopped();
    expect(sent).toHaveLength(0);
  });

  it('always sends a watchdog restart, with its reason', async () => {
    const sent: Array<{ subject: string; text: string }> = [];
    const alerts = new EdgeAlerts({}, new MemoryStops(), () => 0, async (message) => { sent.push(message); });
    await alerts.gatewayRestarted('pool to the frontend stalled', '2026-11-24 01:24:00 UTC');
    await alerts.gatewayRestarted('pool to the frontend stalled', '2026-11-24 01:30:00 UTC');
    expect(sent).toHaveLength(2);
    expect(sent[0].text).toContain('pool to the frontend stalled');
  });

  it('never fails the report when the message cannot be sent', async () => {
    const stops = new MemoryStops();
    stops.add('203.0.113.33');
    const alerts = new EdgeAlerts({}, stops, () => 0, async () => { throw new Error('no mail'); });
    await expect(alerts.scannerStopped()).resolves.toBeUndefined();
  });
});

describe('EdgeAlerts — a template that cannot be rendered', () => {
  it('logs instead of rejecting, so the report that triggered it still succeeds', async () => {
    const stops = new MemoryStops();
    stops.add('203.0.113.34');
    const alerts = new EdgeAlerts({}, stops, () => 0, async () => undefined);
    (EdgeAlerts as any).SCANNER_TEMPLATE = 'no-such-template';
    try {
      await expect(alerts.scannerStopped()).resolves.toBeUndefined();
    } finally {
      (EdgeAlerts as any).SCANNER_TEMPLATE = 'edge-scanner-stopped';
    }
  });
});
