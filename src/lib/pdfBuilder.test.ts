import { describe, expect, it } from 'vitest';
import {
  buildPdfFromJpegPages,
  sanitizeExportFilename,
} from '@/lib/pdfBuilder';

describe('pdfBuilder', () => {
  it('sanitizes filenames cleanly including Swedish characters', () => {
    expect(sanitizeExportFilename('Krämig kycklingpasta med örter!', 'pdf')).toBe(
      'kramig-kycklingpasta-med-orter.pdf'
    );
    expect(sanitizeExportFilename('Crème brûlée & blåbär', 'png')).toBe(
      'creme-brulee-blabar.png'
    );
    expect(sanitizeExportFilename('   !!!   ', 'pdf')).toBe('recept.pdf');
    expect(sanitizeExportFilename('a'.repeat(100), 'png').length).toBeLessThanOrEqual(
      64
    );
  });

  it('builds a valid single-page PDF 1.4 with xref table and EOF marker', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const pdf = buildPdfFromJpegPages([
      { bytes: fakeJpeg, widthPx: 1240, heightPx: 1754 },
    ]);
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/Count 1');
    expect(text).toContain('/DCTDecode');
    expect(text).toContain('/Width 1240');
    expect(text).toContain('/Height 1754');
    expect(text).toContain('xref\n0 6\n');
    expect(text).toContain('startxref\n');
    expect(text.endsWith('%%EOF\n')).toBe(true);
  });

  it('builds a valid multi-page PDF 1.4 and throws on empty input', () => {
    expect(() => buildPdfFromJpegPages([])).toThrow();
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const pdf = buildPdfFromJpegPages([
      { bytes: fakeJpeg, widthPx: 100, heightPx: 200 },
      { bytes: fakeJpeg, widthPx: 100, heightPx: 200 },
    ]);
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text).toContain('/Count 2');
    expect(text).toContain('xref\n0 9\n');
    expect(text.endsWith('%%EOF\n')).toBe(true);
  });
});
