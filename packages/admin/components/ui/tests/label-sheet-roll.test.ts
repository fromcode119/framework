import { LabelSheet } from '@/components/ui/label-sheet';

/**
 * A label printer prints one label per page of the label's own size, and every printer feeds its roll a
 * little off: the shop sets a correction once and every label is moved by it.
 */
describe('labels on a label printer', () => {
  it('prints one label per page of the label size, with no cut lines and no padding of its own', () => {
    const html = LabelSheet.html(['<b>A</b>', '<b>B</b>'], LabelSheet.roll(29.464, 24.13), 'Labels');
    expect(html).toContain('@page{size:29.464mm 24.13mm;margin:0}');
    expect(html).toContain('.page{width:29.464mm;height:24.13mm;');
    expect(html).toContain('outline:none');
    expect(html).toContain('padding:0mm');
    expect(html.match(/<section class="page">/g)).toHaveLength(2);
  });

  it('moves every label by the printer correction', () => {
    expect(LabelSheet.html(['x'], LabelSheet.roll(30, 20, { xMm: 1.5, yMm: -0.5 }))).toContain('transform:translate(1.5mm,-0.5mm)');
  });

  it('keeps A4 sheets as they were', () => {
    const html = LabelSheet.html(['x'], LabelSheet.LAYOUTS.a4x24);
    expect(html).toContain('@page{size:210mm 297mm;margin:0}');
    expect(html).toContain('padding:2mm 3mm;transform:translate(0mm,0mm)');
  });
});
