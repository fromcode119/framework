import { Request } from 'express';

/**
 * The host's settings, reached as the signed-in person.
 *
 * Supplied by the `api` package at runtime (`ai` must not import it). A refused write throws with the
 * words the settings page would show.
 */
export interface ISystemSettingsAccess {
  read(req: Request): Promise<Record<string, unknown>>;
  write(req: Request, values: Record<string, unknown>): Promise<void>;
}
