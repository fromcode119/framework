import { describe, expect, it } from 'vitest';
import { MediaSvgSanitizer } from '@media/media-svg-sanitizer';

describe('MediaSvgSanitizer', () => {
  it('removes a script written with a namespace prefix', () => {
    const out = MediaSvgSanitizer.sanitize('<svg xmlns:x="http://www.w3.org/2000/svg"><x:script>alert(1)</x:script><x:script href="a.js"/><path d="M0 0"/></svg>');
    expect(out).not.toMatch(/script|alert/i);
    expect(out).toContain('<path d="M0 0"/>');
  });

  it('removes prefixed foreign content and a script address behind any prefix', () => {
    const out = MediaSvgSanitizer.sanitize('<svg><x:foreignObject><b>hi</b></x:foreignObject><a l:href="javascript:alert(1)">t</a><use xlink:href="#ok"/></svg>');
    expect(out).not.toMatch(/foreignObject|javascript/i);
    expect(out).toContain('xlink:href="#ok"');
  });
});
