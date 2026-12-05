import type { ResultPoint } from '@zxing/library';

/** The browser's own barcode reader, where it has one. */
type NativeDetector = new () => { detect(source: ImageBitmap): Promise<Array<{ rawValue: string }>> };

/**
 * Reads every barcode and QR code in a still picture — a photo taken with the phone's camera app or one
 * chosen from the gallery — and gives back the text of each, in the order found, each code once.
 *
 * The browser's own reader is used where it exists, since it finds all the codes of a picture in one go.
 * Elsewhere the page's decoder reads one code at a time: each code read is painted over and the picture
 * is read again, until nothing more is found. Nothing leaves the browser.
 */
export class ScanImageReader {
  /** Codes read from one picture at most — a shelf photographed whole stops here. */
  static readonly MOST = 30;
  /** The longer side of the picture is brought down to this many pixels before reading. */
  static readonly SIDE = 1800;

  static async read(picture: Blob): Promise<string[]> {
    const image = await createImageBitmap(picture);
    try {
      const native = await ScanImageReader.native(image);
      return native.length ? native : await ScanImageReader.decoded(image);
    } finally {
      image.close();
    }
  }

  /** The codes in order, blank ones left out and each code once. */
  static unique(texts: string[]): string[] {
    return [...new Set(texts.map((text) => text.trim()).filter(Boolean))].slice(0, ScanImageReader.MOST);
  }

  /**
   * The area to paint over once a code is read, from the points the decoder marked: the corners of a QR
   * code, or two points on the line through a barcode — then the box reaches as far above and below the
   * line as the barcode is long, so the whole height of its bars is covered.
   */
  static box(points: Array<{ x: number; y: number }>, width: number, height: number): { x: number; y: number; w: number; h: number } {
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const left = Math.min(...xs); const right = Math.max(...xs);
    const top = Math.min(...ys); const bottom = Math.max(...ys);
    const across = Math.max(right - left, bottom - top);
    const pad = points.length <= 2 ? across * 0.6 : across * 0.15;
    const x = Math.max(0, left - pad); const y = Math.max(0, top - pad);
    return { x, y, w: Math.min(width, right + pad) - x, h: Math.min(height, bottom + pad) - y };
  }

  private static async native(image: ImageBitmap): Promise<string[]> {
    const Detector = (window as unknown as { BarcodeDetector?: NativeDetector }).BarcodeDetector;
    if (!Detector) return [];
    try {
      return ScanImageReader.unique((await new Detector().detect(image)).map((code) => code.rawValue));
    } catch {
      // A browser that names the reader but cannot run it here: the page's decoder reads the picture instead.
      return [];
    }
  }

  private static async decoded(image: ImageBitmap): Promise<string[]> {
    const { BrowserMultiFormatReader } = await import('@zxing/browser');
    const reader = new BrowserMultiFormatReader();
    const canvas = ScanImageReader.canvas(image);
    const paint = canvas.getContext('2d') as CanvasRenderingContext2D;
    const texts: string[] = [];
    while (texts.length < ScanImageReader.MOST) {
      let result;
      try {
        result = reader.decodeFromCanvas(canvas);
      } catch {
        break; // nothing more in the picture
      }
      texts.push(result.getText());
      const points = (result.getResultPoints() || []).map((point: ResultPoint) => ({ x: point.getX(), y: point.getY() }));
      if (!points.length) break;
      const area = ScanImageReader.box(points, canvas.width, canvas.height);
      paint.fillStyle = '#fff';
      paint.fillRect(area.x, area.y, area.w, area.h);
    }
    return ScanImageReader.unique(texts);
  }

  private static canvas(image: ImageBitmap): HTMLCanvasElement {
    const scale = Math.min(1, ScanImageReader.SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    (canvas.getContext('2d') as CanvasRenderingContext2D).drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
}
