// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { OverlayLayer } from '@/components/ui/overlay-layer';

/** One press of Escape closed every sheet that was open, with what was typed in the ones below. */
describe('OverlayLayer.answers', () => {
  const press = () => new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
  const open = (layer: OverlayLayer) => {
    const node = document.createElement('div');
    node.setAttribute('data-fc-layer', String(layer.mark(true)));
    // Drawn first on purpose: where it stands in the document says nothing about what is on top.
    document.body.prepend(node);
    return node;
  };

  afterEach(() => { document.body.innerHTML = ''; });

  it('answers only for the one opened last', () => {
    const below = new OverlayLayer();
    const above = new OverlayLayer();
    open(below);
    open(above);
    const event = press();
    expect(below.answers(event)).toBe(false);
    expect(above.answers(event)).toBe(true);
  });

  it('answers a press once, even when the top one is gone before the next listener runs', () => {
    const below = new OverlayLayer();
    const above = new OverlayLayer();
    open(below);
    const top = open(above);
    const event = press();
    expect(above.answers(event)).toBe(true);
    top.remove();
    expect(below.answers(event)).toBe(false);
    expect(below.answers(press())).toBe(true);
  });
});
