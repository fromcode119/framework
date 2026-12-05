import { describe, it, expect } from 'vitest';
import { ScanImageReader } from '@/components/ui/scan-image-reader';
import { ScanDialog } from '@/components/ui/view/scan-dialog.client';

describe('reading several codes', () => {
  it('paints over the whole height of a barcode read as a line, and only around a QR code', () => {
    const bar = ScanImageReader.box([{ x: 100, y: 200 }, { x: 300, y: 200 }], 1000, 1000);
    expect(bar.y).toBeLessThanOrEqual(200 - 100);
    expect(bar.y + bar.h).toBeGreaterThanOrEqual(200 + 100);
    expect(bar.x).toBeLessThan(100);
    expect(bar.x + bar.w).toBeGreaterThan(300);

    const qr = ScanImageReader.box([{ x: 10, y: 10 }, { x: 110, y: 10 }, { x: 10, y: 110 }], 120, 120);
    expect(qr).toEqual({ x: 0, y: 0, w: 120, h: 120 });
  });

  it('keeps each code of a picture once, in the order found, and drops blanks', () => {
    expect(ScanImageReader.unique([' 3800000000011', '', '3800000000011', 'BOX20'])).toEqual(['3800000000011', 'BOX20']);
  });

  it('counts a code again only once it has left the camera for a moment', () => {
    const last = { code: '3800000000011', at: 1000 };
    expect(ScanDialog.stillInView(last, '3800000000011', 1000 + ScanDialog.SAME_CODE_MS - 1)).toBe(true);
    expect(ScanDialog.stillInView(last, '3800000000011', 1000 + ScanDialog.SAME_CODE_MS)).toBe(false);
    expect(ScanDialog.stillInView(last, 'BOX20', 1001)).toBe(false);
  });
});
