import { ShellBoundary } from '@react/view/shell-boundary';
import { ShellImplementation } from '@react/shell-implementation';

/**
 * The page a share link opens, rendered inside its Suspense boundary. The surface itself is `FileSharePanel` —
 * static on the server, code-split in the browser; see `ShellBoundary` for why the boundary lives on this class.
 * The token in the address is read by the panel itself.
 */
export class FileShareShell extends ShellBoundary {
  /** Filled by `FileSharePanel` on evaluation; the browser bridge swaps in its lazy twin. */
  static readonly implementation = new ShellImplementation();

  protected get shellImplementation(): ShellImplementation {
    return FileShareShell.implementation;
  }
}
