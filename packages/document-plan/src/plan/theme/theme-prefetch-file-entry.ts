/**
 * One `ui.prefetchFiles` entry of a theme: the blocks of `block` type name a file of the theme in `field`, and
 * that file's text is read server-side, so the block can draw it in the first response instead of loading it
 * in the browser after the page starts.
 *
 * `field` is a path into the block's data; a list on the way is walked item by item, so `files.file` names
 * the `file` of every item of the block's `files`.
 *
 * @example theme.json
 * ```json
 * "ui": { "prefetchFiles": [{ "block": "code", "field": "file" }] }
 * ```
 */
export class ThemePrefetchFileEntry {
  declare block: string;
  declare field: string;
}
