import { ApplicationUrlUtils, RuntimeAssetConstants, RuntimeLocationUtils } from '@fromcode119/core/client';

/** Where the console serves its own copy of the code editor (written there by `CodeEditorAssetEmitter`). */
export class CodeEditorAssetUrl {
  /** The version package.json names, handed over by next.config at build time. */
  private static readonly VERSION = process.env.NEXT_PUBLIC_CODE_EDITOR_VERSION ?? '';

  /** Absolute: the editor's background workers run from a blob, which has no address to be relative to. */
  static root(version: string = CodeEditorAssetUrl.VERSION): string {
    const { SEGMENT, EDITOR_SEGMENT, EDITOR_ROOT } = RuntimeAssetConstants;
    const path = RuntimeLocationUtils.toAdminAssetPath(`/${SEGMENT}/${EDITOR_SEGMENT}/${version}/${EDITOR_ROOT}`);
    return ApplicationUrlUtils.joinApiPath(ApplicationUrlUtils.inferBrowserBaseUrl(), path);
  }
}
