/** A provider that threw while resolving — surfaced, never fatal. */
export interface IEntityRecordProviderError {
  provider: string;
  message: string;
  /** The part this provider answers for: what is unknown now, which is not the same as empty. */
  part?: string;
}
