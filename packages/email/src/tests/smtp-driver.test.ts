import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { SMTPDriver } from '@email/drivers/smtp';

/** A minimal SMTP listener that records the envelope sender (`MAIL FROM`) of each message. */
class EnvelopeRecorder {
  readonly senders: string[] = [];
  connections = 0;
  /** Answers the next this many MAIL FROM with 421 and hangs up, as a provider does with an idle connection. */
  closing = 0;
  private refusal = '421 4.7.0 Connection expired, try reconnecting';

  private server = net.createServer((socket) => {
    this.connections += 1;
    let inData = false;
    socket.write('220 localhost ESMTP\r\n');
    socket.on('data', (chunk) => {
      for (const line of chunk.toString().split('\r\n').filter(Boolean)) {
        if (inData) {
          if (line === '.') { inData = false; socket.write('250 OK\r\n'); }
          continue;
        }
        const command = line.toUpperCase();
        if (command.startsWith('EHLO') || command.startsWith('HELO')) socket.write('250 localhost\r\n');
        else if (command.startsWith('MAIL FROM') && this.closing > 0) { this.closing -= 1; socket.end(`${this.refusal}\r\n`); }
        else if (command.startsWith('MAIL FROM')) { this.senders.push(line.slice(10).replace(/[<>]/g, '').split(' ')[0]); socket.write('250 OK\r\n'); }
        else if (command.startsWith('RCPT TO')) socket.write('250 OK\r\n');
        else if (command === 'DATA') { inData = true; socket.write('354 go\r\n'); }
        else if (command === 'QUIT') { socket.end('221 bye\r\n'); }
        else socket.write('250 OK\r\n');
      }
    });
  });

  async listen(): Promise<number> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    return (this.server.address() as net.AddressInfo).port;
  }

  refuseWith(reply: string): void {
    this.refusal = reply;
  }

  close(): void {
    this.server.close();
  }
}

describe('SMTPDriver sender', () => {
  let recorder: EnvelopeRecorder;

  afterEach(() => recorder?.close());

  it('sends as the configured From, not the Reply-To, when the caller names no sender', async () => {
    recorder = new EnvelopeRecorder();
    const port = await recorder.listen();
    const driver = new SMTPDriver({ host: '127.0.0.1', port, secure: false, ignoreTLS: true, from: '"Shop" <notifications@example.com>' } as any);

    await driver.send({ to: 'owner@example.com', subject: 'New submission', text: 'x', headers: { 'Reply-To': 'visitor@example.org' } });

    expect(recorder.senders).toEqual(['notifications@example.com']);
  });

  it('keeps an explicit sender from the caller', async () => {
    recorder = new EnvelopeRecorder();
    const port = await recorder.listen();
    const driver = new SMTPDriver({ host: '127.0.0.1', port, secure: false, ignoreTLS: true, from: 'notifications@example.com' } as any);

    await driver.send({ from: 'auth@example.com', to: 'owner@example.com', subject: 'Reset', text: 'x' });

    expect(recorder.senders).toEqual(['auth@example.com']);
  });

  it('reuses one connection for many messages instead of logging in for each', async () => {
    recorder = new EnvelopeRecorder();
    const port = await recorder.listen();
    const driver = new SMTPDriver({ host: '127.0.0.1', port, secure: false, ignoreTLS: true, from: 'notifications@example.com' } as any);

    for (let i = 0; i < 10; i += 1) {
      await driver.send({ to: `reader${i}@example.com`, subject: 'Campaign', text: 'x' });
    }

    expect(recorder.senders).toHaveLength(10);
    expect(recorder.connections).toBe(1);
  });

  it('sends again on a new connection when the provider has closed the idle one', async () => {
    recorder = new EnvelopeRecorder();
    const port = await recorder.listen();
    const driver = new SMTPDriver({ host: '127.0.0.1', port, secure: false, ignoreTLS: true, from: 'notifications@example.com' } as any);
    await driver.send({ to: 'first@example.com', subject: 'First', text: 'x' });

    recorder.closing = 1;
    await driver.send({ to: 'second@example.com', subject: 'Second', text: 'x' });

    expect(recorder.senders).toHaveLength(2);
    expect(recorder.connections).toBe(2);
  });

  it('gives up when every new connection is closed too', async () => {
    recorder = new EnvelopeRecorder();
    const port = await recorder.listen();
    const driver = new SMTPDriver({ host: '127.0.0.1', port, secure: false, ignoreTLS: true, from: 'notifications@example.com' } as any);

    recorder.closing = 10;
    await expect(driver.send({ to: 'reader@example.com', subject: 'x', text: 'x' })).rejects.toMatchObject({ responseCode: 421 });

    expect(recorder.connections).toBe(3);
  });

  it('does not send again after any other refusal', async () => {
    recorder = new EnvelopeRecorder();
    const port = await recorder.listen();
    const driver = new SMTPDriver({ host: '127.0.0.1', port, secure: false, ignoreTLS: true, from: 'notifications@example.com' } as any);

    recorder.refuseWith('550 5.4.5 Daily sending limit exceeded');
    recorder.closing = 1;
    await expect(driver.send({ to: 'reader@example.com', subject: 'x', text: 'x' })).rejects.toMatchObject({ responseCode: 550 });

    expect(recorder.connections).toBe(1);
  });
});
