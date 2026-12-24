import { AuthEmailTemplateRenderService } from '@api/controllers/auth/email-templates/auth-email-template-render-service';

/** The email that tells a buyer the site built for them is open. */
export class SiteReadyEmailTemplate {
  static build(data: { appName: string; firstName: string; siteUrl: string; freeUntil: string; locale?: string }): Promise<{ subject: string; text: string; html: string }> {
    return AuthEmailTemplateRenderService.renderEmail('site-ready', data, data.locale);
  }
}
