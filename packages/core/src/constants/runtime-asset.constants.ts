/**
 * The public URL segments of the framework's own runtime assets — the storefront runtime bundle
 * (`/fc-runtime/runtime-<hash>.js`) and the per-icon Lucide data modules
 * (`/fc-runtime/icons/<lucide version>/<name>.js`) — served from each Next app's `public/` directory.
 *
 * The ONE place these names live: the frontend build config (output dir), the admin/frontend
 * `headers()` rules (immutable cache), `RouteSegmentUtils` (reserved root segment, so a content page can
 * never shadow them) and the browser-side icon loader (URL) all read this class. Deliberately free
 * of imports so a build-time config loaded by Vite's own config bundler can import it relatively.
 */
export class RuntimeAssetConstants {
  /** Root URL segment, reserved on both apps. */
  static readonly SEGMENT = 'fc-runtime';

  /** Sub-segment under {@link SEGMENT} holding the per-icon data modules, one directory per version. */
  static readonly ICONS_SEGMENT = 'icons';

  /** Sub-segment under {@link SEGMENT} holding the console's code editor, one directory per version. */
  static readonly EDITOR_SEGMENT = 'editor';

  /** The directory inside a version that the editor's own loader calls its root. */
  static readonly EDITOR_ROOT = 'vs';

  /**
   * Base name, beside the icon modules, of the static `lucide-react` namespace module: one named export
   * per icon, each read from the runtime host. The import map points `lucide-react` at it. The file is
   * `<base>.<host tag>.js` (`RuntimeHostModule.taggedFile`): it is served as immutable, and it imports
   * the host by its exact url, so a host change must change the file's url too.
   */
  static readonly LUCIDE_NAMESPACE_BASENAME = 'lucide-react';
}
