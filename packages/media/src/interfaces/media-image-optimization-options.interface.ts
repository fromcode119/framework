export interface IMediaImageOptimizationOptions {
  maxWidth?: number;
  maxHeight?: number;
  withoutEnlargement?: boolean;
  jpegQuality?: number;
  pngCompressionLevel?: number;
  /** Reduce a PNG to 256 colours: right for a page, wrong for an original. One already reduced stays so. */
  pngFewColours?: boolean;
  webpQuality?: number;
}
