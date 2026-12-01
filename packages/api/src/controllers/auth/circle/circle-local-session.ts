/** A site session presented on that site: who it is, and whether it already hangs from the circle. */
export class CircleLocalSession {
  constructor(
    readonly userId: string,
    readonly tokenId: string,
    readonly circleSessionId: string,
    readonly expiresAt: Date,
  ) {}
}
