import { AuthEmailTemplateRenderService } from '@api/controllers/auth/email-templates/auth-email-template-render-service';
import { IAuthEmailCommonData } from '@api/controllers/auth/interfaces/auth-email-common-data.interface';

export class SignInCodeEmailTemplate {
  static build(options: IAuthEmailCommonData & { code: string; minutes: number }): Promise<{ subject: string; text: string; html: string }> {
    return AuthEmailTemplateRenderService.renderEmail('sign-in-code', options, options.locale);
  }
}
