import fs from 'fs';
import path from 'path';
import Handlebars from 'handlebars';

/** The words and settings a package comes with, from the files in `templates/`. */
export class OwnCopyText {
  static render(name: string, data: Record<string, string>): string {
    return Handlebars.compile(OwnCopyText.read(name), { noEscape: true })(data);
  }

  private static read(name: string): string {
    const found = [path.join(__dirname, 'templates', name), path.join(__dirname, '../../../src/services/own-copy/templates', name)]
      .find((file) => fs.existsSync(file));
    if (!found) throw new Error(`The own-copy template "${name}" is missing.`);
    return fs.readFileSync(found, 'utf8');
  }
}
