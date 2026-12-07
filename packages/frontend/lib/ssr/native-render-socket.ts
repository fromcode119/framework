import http from 'node:http';

/**
 * One HTTP request to a native render process on its unix socket, the way the template and program hosts
 * talk to theirs. Rejects when the process does not answer within `timeoutMs`.
 */
export class NativeRenderSocket {
  static request(socketPath: string, method: string, route: string, body: string | null, timeoutMs: number): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
      const request = http.request({ socketPath, path: route, method, headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {} }, (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
        response.on('error', reject);
      });
      request.setTimeout(timeoutMs, () => request.destroy(new Error(`no answer in ${timeoutMs} ms`)));
      request.on('error', reject);
      request.end(body ?? undefined);
    });
  }

  /**
   * Whether a health answer came from the process the caller started. The socket path is the same for every
   * start of a generation, so an older process still on it could otherwise answer for the new one.
   */
  static answersAs(answer: { status: number; body: string }, pid: number | null): boolean {
    if (answer.status !== 200) return false;
    try {
      return pid !== null && (JSON.parse(answer.body) as { pid?: unknown }).pid === pid;
    } catch {
      return false;
    }
  }
}
