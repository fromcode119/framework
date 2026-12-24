import { Request, Response } from 'express';
import { AuthManager } from '@fromcode119/auth';
import { SystemController } from '@api/controllers/system/system-controller';

/**
 * The system settings, for code in this process that acts for a signed-in person.
 *
 * It calls the same handlers the settings page does, with that person's request, so a value is
 * refused, locked, recorded and announced exactly as if they had saved it on the page.
 */
export class SystemSettingsAccess {
  constructor(
    private readonly controller: Pick<SystemController, 'getSettings' | 'updateSettings'>,
    private readonly auth: Pick<AuthManager, 'holdsPermission'>,
  ) {}

  async read(req: Request): Promise<Record<string, unknown>> {
    await this.requirePermission(req);
    return SystemSettingsAccess.answerOf((res) => this.controller.getSettings(req, res));
  }

  async write(req: Request, values: Record<string, unknown>): Promise<void> {
    await this.requirePermission(req);
    const asked = Object.create(req, { body: { value: values } }) as Request;
    await SystemSettingsAccess.answerOf((res) => this.controller.updateSettings(asked, res));
  }

  /** The permission the settings routes ask for: a call from inside the process passes no route. */
  private async requirePermission(req: Request): Promise<void> {
    if (!(await this.auth.holdsPermission(req, ['system:manage']))) throw new Error('This account may not open the settings.');
  }

  /** What the handler answered; a refusal is thrown with the words it gave. */
  private static async answerOf(handler: (res: Response) => Promise<unknown>): Promise<Record<string, unknown>> {
    let status = 200;
    let body: any = {};
    const res = {
      status: (code: number) => { status = code; return res; },
      json: (value: unknown) => { body = value; return res; },
    } as unknown as Response;
    await handler(res);
    if (status >= 400) throw new Error(String(body.message || body.error));
    return body;
  }
}
