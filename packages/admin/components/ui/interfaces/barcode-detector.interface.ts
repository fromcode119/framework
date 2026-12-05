/** The browser's own barcode reader (`window.BarcodeDetector`), where the browser has one. */
export interface IBarcodeDetector {
  detect(source: ImageBitmap): Promise<Array<{ rawValue: string }>>;
}
