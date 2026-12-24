import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { EdgeProtection } from '@fromcode119/core';

/**
 * What a person sees after going over the requests-per-minute limit: a page that says so and opens the
 * asked-for one by itself when the wait is over. The words are the operator's (Settings → Security →
 * Edge protection). A program asking for data still gets the machine-readable answer.
 */
export class GatewayBusyPage {
  private static readonly FILE = path.join(__dirname, 'gateway-busy-page.html');

  constructor(private readonly template: string = fs.readFileSync(GatewayBusyPage.FILE, 'utf8')) {}

  /** A page being opened in a browser, not a script's or an app's call. */
  static wanted(req: http.IncomingMessage): boolean {
    return req.method === 'GET' && String(req.headers.accept || '').includes('text/html');
  }

  answer(req: http.IncomingMessage, res: http.ServerResponse, protection: EdgeProtection, wait: number): void {
    const nonce = crypto.randomBytes(12).toString('base64');
    const values: Record<string, string> = {
      title: protection.busyTitle, message: protection.busyMessage, host: String(req.headers.host || ''), wait: String(Math.trunc(wait)), nonce,
    };
    res.writeHead(429, {
      'Content-Type': 'text/html; charset=utf-8',
      'Retry-After': String(wait),
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    });
    res.end(this.template.replace(/\{\{(\w+)\}\}/g, (match, name: string) => (name in values ? GatewayBusyPage.html(values[name]) : match)));
  }

  private static html(value: string): string {
    return String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
  }
}
