import fs from 'fs';
import path from 'path';
import Handlebars from 'handlebars';

/**
 * Loads + compiles the framework's plugin-system email templates from `templates/*`.
 *
 * The repo rule is that rendered output is a template FILE and the code computes DATA only. This is
 * the one place that resolves those files, so the health-notification renderer, the telemetry
 * renderer and anything added later share a single loader instead of each copying the same
 * `readFileSync` + `Handlebars.compile` + candidate-path block.
 *
 * The compiled `dist` copy is preferred (see the `copy:templates` build step) with a `src` fallback
 * so rendering also works when running straight from source.
 *
 * The files directly in `templates/` are English and complete. A folder named for a language holds only
 * what is translated; anything missing there is read in English.
 */
export class PluginEmailTemplateFileService {
  private static cache = new Map<string, HandlebarsTemplateDelegate>();

  /**
   * Render `<base>.<extension>` with `data`. HTML templates escape interpolations; `.txt` templates
   * do not (they are plain text, and escaping would corrupt it).
   */
  static render(base: string, extension: string, data: object, locale = ''): string {
    const fileName = `${base}.${extension}`;
    const language = String(locale).trim().toLowerCase().split('-')[0];
    const cacheKey = `${language}/${fileName}`;
    const cached = PluginEmailTemplateFileService.cache.get(cacheKey);
    if (cached) return cached(data);

    const compiled = Handlebars.compile(
      PluginEmailTemplateFileService.readTemplate(fileName, language),
      { noEscape: !fileName.endsWith('.html') },
    );
    PluginEmailTemplateFileService.cache.set(cacheKey, compiled);
    return compiled(data);
  }

  /** Render the conventional `<base>.{subject.txt,txt,html}` trio in one call, in `locale` where it is translated. */
  static renderEmail(base: string, data: object, locale = ''): { subject: string; text: string; html: string } {
    return {
      subject: PluginEmailTemplateFileService.render(base, 'subject.txt', data, locale).trim(),
      text: PluginEmailTemplateFileService.render(base, 'txt', data, locale),
      html: PluginEmailTemplateFileService.render(base, 'html', data, locale),
    };
  }

  private static readTemplate(fileName: string, language: string): string {
    // Only a plain language code may name a folder.
    const translated = /^[a-z]{2,3}$/.test(language) ? PluginEmailTemplateFileService.candidatePaths(path.join(language, fileName)) : [];
    for (const candidate of [...translated, ...PluginEmailTemplateFileService.candidatePaths(fileName)]) {
      try {
        return fs.readFileSync(candidate, 'utf-8');
      } catch {
        // try the next candidate
      }
    }
    throw new Error(`Plugin email template not found: ${fileName}`);
  }

  private static candidatePaths(fileName: string): string[] {
    return [
      path.join(__dirname, 'templates', fileName),
      path.join(__dirname, '../../../src/plugin/services/templates', fileName),
      path.join(__dirname, '../../../dist/plugin/services/templates', fileName),
    ];
  }
}
