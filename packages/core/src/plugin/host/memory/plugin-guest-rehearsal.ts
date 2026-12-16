import http from 'http';
import { RequestHandler } from 'express';

/**
 * A request a plugin's process makes to itself once its memory is set aside (`PluginGuestUnusedMemory`): what
 * receiving and answering one needs is then in RAM when somebody asks. No plugin code runs for it.
 */
export class PluginGuestRehearsal {
  static readonly PATH = '/__fc/rehearsal';

  /** First in the process's app: answers the rehearsal, and says that every other request is use. */
  static middleware(noteUse: () => void): RequestHandler {
    return (req, res, next) => {
      if (req.path === PluginGuestRehearsal.PATH) {
        res.json({ rehearsed: true });
        return;
      }
      noteUse();
      next();
    };
  }

  /** Never fails: without an answer the first real request only takes a little longer. */
  static async run(socketPath: string): Promise<void> {
    await new Promise<void>((resolve) => {
      http.get({ socketPath, path: PluginGuestRehearsal.PATH }, (response) => {
        response.resume();
        response.on('close', () => resolve());
      }).on('error', () => resolve());
    });
  }
}
