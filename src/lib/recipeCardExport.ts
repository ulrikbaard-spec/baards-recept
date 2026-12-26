import { buildPdfFromJpegPages, type JpegPageInput } from '@/lib/pdfBuilder';
import {
  convertTemperatureInText,
  formatScaledIngredient,
  type UnitSystem,
} from '@/lib/units';
import type { RecipeIngredient, RecipeStep } from '@/types/recipe';

export interface RecipeCardExportInput {
  title: string;
  householdName: string;
  category: string;
  tags: string[];
  servings: number;
  originalServings: number;
  prepMinutes: number | null;
  cookMinutes: number | null;
  unitSystem: UnitSystem;
  isTranslated?: boolean;
  imageUrl: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  notes: string | null;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}

const COLORS = {
  bg: '#F7F3EC',
  surface: '#FFFDF9',
  surface2: '#EFE8DC',
  ink: '#241D18',
  muted: '#6F6256',
  line: '#E4DACB',
  acc: '#B4472A',
  accSoft: '#F4E4DC',
  accInk: '#FFFDF9',
} as const;

const SERIF = `'Newsreader', Georgia, 'Times New Roman', serif`;
const SANS = `'Figtree', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForFonts(): Promise<void> {
  try {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await Promise.race([document.fonts.ready, delay(1200)]);
    }
  } catch {
    // Fortsätt med fallback-typsnitt
  }
}

function getInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'BR';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function loadImageForCanvas(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => {
      resolve(null);
    }, 4000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
        current = '';
      }

      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        // Bryt mycket långa ord (t.ex. URL:er)
        let part = '';
        for (const ch of word) {
          if (ctx.measureText(part + ch).width > maxWidth && part) {
            lines.push(part);
            part = ch;
          } else {
            part += ch;
          }
        }
        current = part;
      }
    }

    if (current) lines.push(current);
  }

  return lines;
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();

  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / Math.max(1, h);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

function drawMonogramBanner(
  ctx: CanvasRenderingContext2D,
  title: string,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.clip();

  const grad = ctx.createRadialGradient(
    x + w * 0.5,
    y + h * 0.45,
    20,
    x + w * 0.5,
    y + h * 0.5,
    Math.max(w, h) * 0.7
  );
  grad.addColorStop(0, COLORS.surface);
  grad.addColorStop(1, COLORS.surface2);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  const circleR = Math.min(h * 0.34, 68);
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, circleR, 0, Math.PI * 2);
  ctx.strokeStyle = '#CFC3B1';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.font = `italic 500 ${Math.round(circleR * 0.72)}px ${SERIF}`;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(getInitials(title), x + w / 2, y + h / 2 + 2);
  ctx.restore();
}

interface LayoutBlock {
  kind:
    | 'header'
    | 'ingredientsHeader'
    | 'ingredientGroup'
    | 'ingredientRow'
    | 'stepsHeader'
    | 'stepRow'
    | 'notes'
    | 'source';
  height: number;
  keepWithNext?: boolean;
  draw: (ctx: CanvasRenderingContext2D, x: number, y: number) => void;
}

function buildLayoutBlocks(
  measureCtx: CanvasRenderingContext2D,
  input: RecipeCardExportInput,
  contentWidth: number,
  heroImg: HTMLImageElement | null,
  scale: number
): LayoutBlock[] {
  const blocks: LayoutBlock[] = [];
  const s = (n: number) => Math.round(n * scale);

  // 1. Header-block
  const brandFont = `700 ${s(16)}px ${SANS}`;
  const pillFont = `700 ${s(16)}px ${SANS}`;
  const titleFont = `500 ${s(52)}px ${SERIF}`;
  const metaFont = `500 ${s(20)}px ${SANS}`;

  measureCtx.font = titleFont;
  const titleLines = wrapTextLines(measureCtx, input.title.trim(), contentWidth);

  const totalMinutes =
    (input.prepMinutes ?? 0) + (input.cookMinutes ?? 0) || null;
  const metaParts: string[] = [
    `${input.servings} ${input.servings === 1 ? 'portion' : 'portioner'}`,
  ];
  if (input.prepMinutes !== null) metaParts.push(`Förb. ${input.prepMinutes} min`);
  if (input.cookMinutes !== null) metaParts.push(`Tillagning ${input.cookMinutes} min`);
  if (totalMinutes !== null) metaParts.push(`Totalt ${totalMinutes} min`);
  if (input.servings !== input.originalServings) {
    metaParts.push(`Skalat från ${input.originalServings} port`);
  }
  if (input.isTranslated) {
    metaParts.push('Svensk översättning');
  }
  const metaLine = metaParts.join('  ·  ');

  measureCtx.font = metaFont;
  const metaLines = wrapTextLines(measureCtx, metaLine, contentWidth);

  const heroHeight = heroImg ? s(400) : s(200);
  const titleLineH = s(60);
  const metaLineH = s(28);
  const pillRowH = s(38);
  const brandH = s(26);

  const headerHeight =
    brandH +
    s(14) +
    pillRowH +
    s(20) +
    titleLines.length * titleLineH +
    s(16) +
    metaLines.length * metaLineH +
    s(26) +
    heroHeight +
    s(34);

  blocks.push({
    kind: 'header',
    height: headerHeight,
    draw: (ctx, x, y) => {
      let curY = y;

      // Kokboksnamn (versaler)
      ctx.font = brandFont;
      ctx.fillStyle = COLORS.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(input.householdName.toUpperCase(), x, curY);
      curY += brandH + s(14);

      // Kategori + taggar som pills
      ctx.font = pillFont;
      let pillX = x;
      const pills = [
        { label: input.category, primary: true },
        ...input.tags.slice(0, 4).map((t) => ({ label: t, primary: false })),
      ];
      for (const pill of pills) {
        const textW = ctx.measureText(pill.label).width;
        const pw = textW + s(28);
        if (pillX + pw > x + contentWidth) break;
        drawRoundedRect(ctx, pillX, curY, pw, pillRowH, pillRowH / 2);
        if (pill.primary) {
          ctx.fillStyle = COLORS.accSoft;
          ctx.fill();
          ctx.fillStyle = COLORS.acc;
        } else {
          ctx.strokeStyle = COLORS.line;
          ctx.lineWidth = Math.max(1.5, scale * 1.5);
          ctx.stroke();
          ctx.fillStyle = COLORS.muted;
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(pill.label, pillX + s(14), curY + pillRowH / 2 + 1);
        pillX += pw + s(10);
      }
      curY += pillRowH + s(20);

      // Titel
      ctx.font = titleFont;
      ctx.fillStyle = COLORS.ink;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (const line of titleLines) {
        ctx.fillText(line, x, curY);
        curY += titleLineH;
      }
      curY += s(16);

      // Metadata-rad
      ctx.font = metaFont;
      ctx.fillStyle = COLORS.muted;
      for (const line of metaLines) {
        ctx.fillText(line, x, curY);
        curY += metaLineH;
      }
      curY += s(26);

      // Hero-foto eller monogram
      if (heroImg) {
        drawImageCover(ctx, heroImg, x, curY, contentWidth, heroHeight, s(22));
      } else {
        drawMonogramBanner(
          ctx,
          input.title,
          x,
          curY,
          contentWidth,
          heroHeight,
          s(22)
        );
      }
    },
  });

  // 2. Ingredienser
  if (input.ingredients.length > 0) {
    const secTitleFont = `500 ${s(34)}px ${SERIF}`;
    const groupFont = `700 ${s(16)}px ${SANS}`;
    const amtFont = `700 ${s(22)}px ${SANS}`;
    const itemFont = `400 ${s(22)}px ${SANS}`;
    const amtColW = s(175);
    const itemColW = contentWidth - amtColW - s(20);
    const rowLineH = s(30);

    blocks.push({
      kind: 'ingredientsHeader',
      height: s(58),
      keepWithNext: true,
      draw: (ctx, x, y) => {
        ctx.font = secTitleFont;
        ctx.fillStyle = COLORS.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('Ingredienser', x, y);

        ctx.strokeStyle = COLORS.line;
        ctx.lineWidth = Math.max(1.5, scale * 1.5);
        ctx.beginPath();
        ctx.moveTo(x, y + s(46));
        ctx.lineTo(x + contentWidth, y + s(46));
        ctx.stroke();
      },
    });

    let lastGroup: string | null = null;
    for (let idx = 0; idx < input.ingredients.length; idx += 1) {
      const ing = input.ingredients[idx];
      const groupTitle = ing.group_name?.trim() || null;
      if (groupTitle && groupTitle !== lastGroup) {
        blocks.push({
          kind: 'ingredientGroup',
          height: s(38),
          keepWithNext: true,
          draw: (ctx, x, y) => {
            ctx.font = groupFont;
            ctx.fillStyle = COLORS.acc;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'bottom';
            ctx.fillText(groupTitle.toUpperCase(), x, y + s(30));
          },
        });
      }
      lastGroup = groupTitle;

      const fmt = formatScaledIngredient(
        ing,
        input.originalServings,
        input.servings,
        input.unitSystem
      );
      const amountLabel = [
        fmt.amountText ? `${fmt.approx ? '≈' : ''}${fmt.amountText}` : '',
        fmt.unitText,
      ]
        .filter(Boolean)
        .join(' ') || '–';
      const itemLabel = ing.note?.trim()
        ? `${ing.item.trim()}, ${ing.note.trim()}`
        : ing.item.trim();

      measureCtx.font = itemFont;
      const itemLines = wrapTextLines(measureCtx, itemLabel, itemColW);
      const rowH = Math.max(rowLineH, itemLines.length * rowLineH) + s(16);

      blocks.push({
        kind: 'ingredientRow',
        height: rowH,
        draw: (ctx, x, y) => {
          ctx.font = amtFont;
          ctx.fillStyle = COLORS.ink;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(amountLabel, x, y + s(8));

          ctx.font = itemFont;
          ctx.fillStyle = COLORS.ink;
          let ly = y + s(8);
          for (const line of itemLines) {
            ctx.fillText(line, x + amtColW + s(20), ly);
            ly += rowLineH;
          }

          ctx.strokeStyle = COLORS.line;
          ctx.lineWidth = Math.max(1, scale);
          ctx.beginPath();
          ctx.moveTo(x, y + rowH - 1);
          ctx.lineTo(x + contentWidth, y + rowH - 1);
          ctx.stroke();
        },
      });
    }
  }

  // 3. Gör så här
  if (input.steps.length > 0) {
    const secTitleFont = `500 ${s(34)}px ${SERIF}`;
    const noteInfoFont = `500 ${s(17)}px ${SANS}`;
    const stepNumFont = `700 ${s(18)}px ${SANS}`;
    const stepFont = `400 ${s(22)}px ${SANS}`;
    const badgeFont = `600 ${s(16)}px ${SANS}`;
    const badgeR = s(19);
    const textXOffset = badgeR * 2 + s(20);
    const stepTextW = contentWidth - textXOffset;
    const stepLineH = s(33);
    const scaledWarning = input.servings !== input.originalServings;

    blocks.push({
      kind: 'stepsHeader',
      height: scaledWarning ? s(106) : s(78),
      keepWithNext: true,
      draw: (ctx, x, y) => {
        ctx.font = secTitleFont;
        ctx.fillStyle = COLORS.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('Gör så här', x, y + s(22));

        ctx.strokeStyle = COLORS.line;
        ctx.lineWidth = Math.max(1.5, scale * 1.5);
        ctx.beginPath();
        ctx.moveTo(x, y + s(66));
        ctx.lineTo(x + contentWidth, y + s(66));
        ctx.stroke();

        if (scaledWarning) {
          ctx.font = noteInfoFont;
          ctx.fillStyle = COLORS.acc;
          ctx.fillText(
            `OBS: Eventuella mängder i stegen avser ${input.originalServings} portioner.`,
            x,
            y + s(76)
          );
        }
      },
    });

    for (const step of input.steps) {
      const converted = convertTemperatureInText(
        step.instruction.trim(),
        input.unitSystem
      );
      measureCtx.font = stepFont;
      const lines = wrapTextLines(measureCtx, converted, stepTextW);
      const hasDuration =
        typeof step.duration_minutes === 'number' && step.duration_minutes > 0;
      const h =
        Math.max(badgeR * 2, lines.length * stepLineH) +
        (hasDuration ? s(36) : 0) +
        s(24);

      blocks.push({
        kind: 'stepRow',
        height: h,
        draw: (ctx, x, y) => {
          const topY = y + s(6);
          // Steg-cirkel
          ctx.beginPath();
          ctx.arc(x + badgeR, topY + badgeR, badgeR, 0, Math.PI * 2);
          ctx.fillStyle = COLORS.accSoft;
          ctx.fill();
          ctx.font = stepNumFont;
          ctx.fillStyle = COLORS.acc;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(step.step_number), x + badgeR, topY + badgeR + 1);

          // Stegtext
          ctx.font = stepFont;
          ctx.fillStyle = COLORS.ink;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          let ly = topY;
          for (const line of lines) {
            ctx.fillText(line, x + textXOffset, ly);
            ly += stepLineH;
          }

          if (hasDuration) {
            const label = `ca ${step.duration_minutes} min`;
            ctx.font = badgeFont;
            const bw = ctx.measureText(label).width + s(22);
            const bh = s(28);
            const by = Math.max(ly, topY + badgeR * 2) + s(6);
            drawRoundedRect(ctx, x + textXOffset, by, bw, bh, bh / 2);
            ctx.fillStyle = COLORS.surface2;
            ctx.fill();
            ctx.fillStyle = COLORS.muted;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, x + textXOffset + s(11), by + bh / 2 + 1);
          }
        },
      });
    }
  }

  // 4. Anteckningar
  if (input.notes?.trim()) {
    const labelFont = `700 ${s(18)}px ${SANS}`;
    const bodyFont = `400 ${s(20)}px ${SANS}`;
    const lineH = s(29);
    const pad = s(26);
    measureCtx.font = bodyFont;
    const lines = wrapTextLines(
      measureCtx,
      input.notes.trim(),
      contentWidth - pad * 2
    );
    const boxH = pad + s(30) + lines.length * lineH + pad;

    blocks.push({
      kind: 'notes',
      height: boxH + s(26),
      draw: (ctx, x, y) => {
        const by = y + s(14);
        drawRoundedRect(ctx, x, by, contentWidth, boxH, s(18));
        ctx.fillStyle = COLORS.surface;
        ctx.fill();
        ctx.strokeStyle = COLORS.line;
        ctx.lineWidth = Math.max(1.5, scale * 1.5);
        ctx.stroke();

        ctx.font = labelFont;
        ctx.fillStyle = COLORS.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('Anteckningar', x + pad, by + pad);

        ctx.font = bodyFont;
        ctx.fillStyle = COLORS.muted;
        let ly = by + pad + s(30);
        for (const line of lines) {
          ctx.fillText(line, x + pad, ly);
          ly += lineH;
        }
      },
    });
  }

  // 5. Källa
  const sourceLabel = input.sourceName?.trim() || input.sourceUrl?.trim();
  if (sourceLabel) {
    const srcFont = `500 ${s(17)}px ${SANS}`;
    const text = `Källa: ${input.sourceUrl?.trim() ? `${input.sourceName ? `${input.sourceName} — ` : ''}${input.sourceUrl.trim()}` : sourceLabel}`;
    measureCtx.font = srcFont;
    const lines = wrapTextLines(measureCtx, text, contentWidth);
    const lineH = s(24);
    blocks.push({
      kind: 'source',
      height: s(18) + lines.length * lineH + s(10),
      draw: (ctx, x, y) => {
        ctx.font = srcFont;
        ctx.fillStyle = COLORS.muted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        let ly = y + s(18);
        for (const line of lines) {
          ctx.fillText(line, x, ly);
          ly += lineH;
        }
      },
    });
  }

  return blocks;
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  marginX: number,
  householdName: string,
  pageInfo: string | null,
  scale: number
): void {
  const s = (n: number) => Math.round(n * scale);
  const footY = height - s(40);
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = Math.max(1, scale);
  ctx.beginPath();
  ctx.moveTo(marginX, footY - s(16));
  ctx.lineTo(width - marginX, footY - s(16));
  ctx.stroke();

  ctx.font = `600 ${s(16)}px ${SANS}`;
  ctx.fillStyle = COLORS.muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Baards recept · ${householdName}`, marginX, footY);

  if (pageInfo) {
    ctx.textAlign = 'right';
    ctx.fillText(pageInfo, width - marginX, footY);
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg',
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Kunde inte skapa filen från receptkortet.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

export async function renderRecipeImageBlob(
  input: RecipeCardExportInput
): Promise<Blob> {
  await waitForFonts();
  const heroImg = await loadImageForCanvas(input.imageUrl);

  const width = 1080;
  const marginX = 56;
  const topPad = 56;
  const footerSpace = 90;
  const contentWidth = width - marginX * 2;

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) throw new Error('Canvas saknas i webbläsaren.');

  const blocks = buildLayoutBlocks(measureCtx, input, contentWidth, heroImg, 1);
  const contentHeight = blocks.reduce((sum, b) => sum + b.height, 0);
  const height = Math.max(900, Math.min(5600, topPad + contentHeight + footerSpace));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kunde inte rita receptkortet.');

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, width, height);

  let y = topPad;
  for (const block of blocks) {
    if (y + block.height > height - footerSpace + 10) break;
    block.draw(ctx, marginX, y);
    y += block.height;
  }

  drawFooter(ctx, width, height, marginX, input.householdName, null, 1);
  return canvasToBlob(canvas, 'image/png');
}

export async function renderRecipePdfBlob(
  input: RecipeCardExportInput
): Promise<Blob> {
  await waitForFonts();
  const heroImg = await loadImageForCanvas(input.imageUrl);

  // A4 at ~150 DPI for crisp typography & compact file size
  const pageWidth = 1240;
  const pageHeight = 1754;
  const marginX = 76;
  const topPad = 76;
  const footerSpace = 86;
  const contentWidth = pageWidth - marginX * 2;
  const maxContentY = pageHeight - footerSpace;
  const scale = 1.05;

  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) throw new Error('Canvas saknas i webbläsaren.');

  const blocks = buildLayoutBlocks(
    measureCtx,
    input,
    contentWidth,
    heroImg,
    scale
  );

  const pages: LayoutBlock[][] = [];
  let current: LayoutBlock[] = [];
  let currentY = topPad;

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    const nextBlock = blocks[i + 1];
    const requiredH =
      block.keepWithNext && nextBlock
        ? block.height + nextBlock.height
        : block.height;

    if (current.length > 0 && currentY + requiredH > maxContentY) {
      pages.push(current);
      current = [];
      currentY = topPad;
    }

    current.push(block);
    currentY += block.height;
  }
  if (current.length > 0) {
    pages.push(current);
  }

  const jpegPages: JpegPageInput[] = [];
  for (let pIdx = 0; pIdx < pages.length; pIdx += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = pageWidth;
    canvas.height = pageHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Kunde inte rita PDF-sidan.');

    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, pageWidth, pageHeight);

    let y = topPad;
    for (const block of pages[pIdx]) {
      block.draw(ctx, marginX, y);
      y += block.height;
    }

    drawFooter(
      ctx,
      pageWidth,
      pageHeight,
      marginX,
      input.householdName,
      `Sida ${pIdx + 1} av ${pages.length}`,
      scale
    );

    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
    const bytes = new Uint8Array(await jpegBlob.arrayBuffer());
    jpegPages.push({ bytes, widthPx: pageWidth, heightPx: pageHeight });
  }

  const pdfBytes = buildPdfFromJpegPages(jpegPages);
  const pdfCopy = new Uint8Array(pdfBytes.byteLength);
  pdfCopy.set(pdfBytes);
  return new Blob([pdfCopy.buffer], { type: 'application/pdf' });
}
