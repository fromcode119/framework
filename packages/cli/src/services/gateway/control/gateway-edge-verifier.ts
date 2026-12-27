import tls from 'tls';
import { NetworkAddressUtils, RouteConstants } from '@fromcode119/core';
import { GatewayControlApi } from '@cli/services/gateway/control/gateway-control-api';

/**
 * Which edge is on the other end of a connection, or null. Two checks, both required:
 *
 * 1. the TLS handshake proved the certificate chains to the platform's edge authority and the peer holds
 *    its key (`socket.authorized`);
 * 2. the api says that certificate is one it issued, not revoked, not run out, and its edge not removed —
 *    the revocation check, made live rather than from a list fetched earlier.
 *
 * A positive answer is kept {@link CACHE_MS}, so a removed edge is cut off within that; a refusal is
 * never kept, so an edge added a moment ago is not refused from a stale answer.
 *
 * WHEN THE API DOES NOT ANSWER (it is restarting, or busy) an edge it vouched for within {@link OUTAGE_MS}
 * is still let in. No answer is not a refusal: every visitor of every site comes through an edge, so taking
 * it for one closed all the sites for as long as the api was away, the pages kept ready included. Removing an
 * edge is done through the api, so nothing is removed meanwhile, and its first answer decides again. An edge
 * it has not vouched for is refused, as before.
 */
export class GatewayEdgeVerifier {
  static readonly CACHE_MS = 10_000;
  static readonly OUTAGE_MS = 15 * 60_000;
  /** How long a connection of an edge already vouched for waits for the api before it is let in without it. */
  static readonly PATIENCE_MS = 500;
  private readonly known = new Map<string, { edge: { id: string; name: string }; at: number }>();
  /** One question per certificate at a time: an edge opens many connections at once. */
  private readonly asking = new Map<string, Promise<{ id: string; name: string } | null | undefined>>();

  constructor(private readonly api: GatewayControlApi, private readonly now: () => number = Date.now) {}

  async edgeOf(socket: tls.TLSSocket, version = ''): Promise<{ id: string; name: string } | null> {
    if (!socket.authorized) return null;
    const peer = socket.getPeerCertificate();
    const serial = String(peer?.serialNumber ?? '').toLowerCase();
    if (!serial) return null;
    const kept = this.known.get(serial);
    const age = kept ? this.now() - kept.at : Infinity;
    if (kept && age < GatewayEdgeVerifier.CACHE_MS) return kept.edge;
    // The identity in the certificate must be the edge the api found for its serial.
    const uri = String(peer.subjectaltname ?? '').split(/,\s*/).find((name) => name.startsWith('URI:')) ?? '';
    const question = this.ask(serial, uri, NetworkAddressUtils.normalize(socket.remoteAddress ?? ''), version);
    if (!kept || age >= GatewayEdgeVerifier.OUTAGE_MS) return (await question) ?? null;
    const answer = await GatewayEdgeVerifier.within(question);
    return answer === undefined ? kept.edge : answer;
  }

  /** The api's answer: the edge, null when it refuses, undefined when it gave none. */
  private ask(serial: string, uri: string, address: string, version: string): Promise<{ id: string; name: string } | null | undefined> {
    const asked = this.asking.get(serial);
    if (asked) return asked;
    const question = this.put(serial, uri, address, version).finally(() => this.asking.delete(serial));
    this.asking.set(serial, question);
    return question;
  }

  private async put(serial: string, uri: string, address: string, version: string): Promise<{ id: string; name: string } | null | undefined> {
    const answer = await this.api.post(RouteConstants.SEGMENTS.INTERNAL_EDGE_VERIFY, { serial, address, version });
    if (answer.status === 0 || answer.status >= 500) return undefined;
    const edge = answer.status === 200 ? answer.body.edge : null;
    if (!edge?.id || !uri.endsWith(`/edge/${edge.id}`)) { this.known.delete(serial); return null; }
    if (this.known.size > 1_000) this.known.clear();
    const found = { id: String(edge.id), name: String(edge.name ?? '') };
    this.known.set(serial, { edge: found, at: this.now() });
    return found;
  }

  private static async within<T>(question: Promise<T>): Promise<T | undefined> {
    let timer: NodeJS.Timeout | undefined;
    const patience = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), GatewayEdgeVerifier.PATIENCE_MS); });
    try { return await Promise.race([question, patience]); } finally { clearTimeout(timer); }
  }
}
