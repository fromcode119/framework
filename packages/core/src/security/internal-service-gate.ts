import { InternalServiceAuth } from '@core/security/internal-service-auth';
import { InternalServiceSecret } from '@core/security/internal-service-secret';
import { InternalServiceSecretFile } from '@core/security/internal-service-secret-file';

/**
 * The check every `/internal/*` route of the admin and storefront apps runs before doing anything.
 *
 * Two different refusals, because they need two different fixes. A process that holds NO secret
 * answers 503 and says so — the deployment is missing configuration, and the api reports that
 * sentence to the operator. A wrong or missing header answers 403. Both used to be a bare 403, so an
 * install that simply had not shared the secret looked exactly like an attack being turned away.
 */
export class InternalServiceGate {
  /** `null` when the call may proceed; otherwise the response that says why it may not. */
  static refusal(request: Request, app: string, body: Record<string, unknown> = {}): Response | null {
    if (!InternalServiceSecret.resolve()) {
      return Response.json({
        ...body,
        app,
        reason: `${InternalServiceAuth.ENV_KEY} is not available to the ${app} app: it is neither set in its environment nor readable from the api's data/${InternalServiceSecretFile.DIRECTORY}/${InternalServiceSecretFile.FILE_NAME}. Set the same value on the api, admin and frontend services, or mount the api's data/${InternalServiceSecretFile.DIRECTORY} directory read-only.`,
      }, { status: 503 });
    }
    if (!InternalServiceAuth.authorize(request.headers.get(InternalServiceAuth.HEADER))) {
      return Response.json({ ...body, app, reason: 'Not authorized.' }, { status: 403 });
    }
    return null;
  }
}
