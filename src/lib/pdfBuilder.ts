export interface JpegPageInput {
  bytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;

export function sanitizeExportFilename(
  title: string,
  ext: 'pdf' | 'png'
): string {
  const slug = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const safeBase = slug || 'recept';
  return `${safeBase}.${ext}`;
}

function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function buildPdfFromJpegPages(
  pages: readonly JpegPageInput[]
): Uint8Array {
  if (pages.length === 0) {
    throw new Error('Kan inte skapa PDF utan sidor.');
  }

  const encoder = new TextEncoder();
  const encode = (str: string) => encoder.encode(str);

  const chunks: Uint8Array[] = [];
  let cursor = 0;
  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    cursor += bytes.length;
  };
  const pushAscii = (str: string) => push(encode(str));

  const offsets: number[] = [0]; // objekt 0 (free head)
  const recordObj = (objNum: number) => {
    offsets[objNum] = cursor;
  };

  pushAscii('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const pageObjectIds: number[] = [];
  for (let i = 0; i < pages.length; i += 1) {
    pageObjectIds.push(5 + i * 3);
  }

  // 1: Catalog
  recordObj(1);
  pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  recordObj(2);
  const kids = pageObjectIds.map((id) => `${id} 0 R`).join(' ');
  pushAscii(
    `2 0 obj\n<< /Type /Pages /Kids [ ${kids} ] /Count ${pages.length} >>\nendobj\n`
  );

  // Per page: imgObj, contentObj, pageObj
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    const imgId = 3 + i * 3;
    const contentId = 4 + i * 3;
    const pageId = 5 + i * 3;

    // Image XObject
    recordObj(imgId);
    pushAscii(
      `${imgId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${Math.round(page.widthPx)} /Height ${Math.round(page.heightPx)} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`
    );
    push(page.bytes);
    pushAscii('\nendstream\nendobj\n');

    // Content stream (scale image to full A4 page)
    const contentStream = `q\n${A4_WIDTH_PT} 0 0 ${A4_HEIGHT_PT} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = encode(contentStream);
    recordObj(contentId);
    pushAscii(
      `${contentId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`
    );
    push(contentBytes);
    pushAscii('endstream\nendobj\n');

    // Page object
    recordObj(pageId);
    pushAscii(
      `${pageId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH_PT} ${A4_HEIGHT_PT}] ` +
        `/Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
  }

  const totalObjects = 2 + pages.length * 3 + 1; // +1 for obj 0
  const xrefOffset = cursor;
  pushAscii(`xref\n0 ${totalObjects}\n`);
  pushAscii('0000000000 65535 f \n');
  for (let id = 1; id < totalObjects; id += 1) {
    const padded = String(offsets[id] ?? 0).padStart(10, '0');
    pushAscii(`${padded} 00000 n \n`);
  }

  pushAscii(
    `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  return concatBytes(chunks);
}
