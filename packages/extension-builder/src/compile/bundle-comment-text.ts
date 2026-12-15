/**
 * Keeps a server bundle in the characters V8 stores in ONE byte.
 *
 * A process keeps the text of every file it runs, and V8 stores a text in two bytes a character as soon as ONE of
 * its characters is outside Latin-1. esbuild already escapes such characters in code, but keeps comments as they
 * were written: a dash or a Cyrillic word in a comment made a 6.6 MB bundle take 13.3 MB of memory for as long as
 * the plugin ran. Here they become plain characters, one for one, so every line and column (and the source map)
 * stays where it was.
 *
 * Only comments may change. That is checked, not assumed: with comments left out, both texts must print the same
 * program; a bundle where they do not is kept as it was.
 */
export class BundleCommentText {
  private static readonly BEYOND_LATIN1 = /[^\u0000-ÿ]/g;
  private static readonly PLAIN: Readonly<Record<string, string>> = {
    '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '„': '"', '…': '.', '→': '>',
  };

  static async plain(code: string, esbuild: Pick<typeof import('esbuild'), 'transform'>): Promise<string> {
    const plain = code.replace(BundleCommentText.BEYOND_LATIN1, (character) => BundleCommentText.PLAIN[character] ?? '?');
    if (plain === code) return code;
    const program = async (text: string) => (await esbuild.transform(text, { minifyWhitespace: true, legalComments: 'none', logLevel: 'silent' })).code;
    const [before, after] = await Promise.all([program(code), program(plain)]);
    return before === after ? plain : code;
  }
}
