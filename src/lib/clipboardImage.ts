const PREFERRED_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

export type ClipboardImageErrorCode = 'no-image' | 'permission' | 'unsupported';

export class ClipboardImageError extends Error {
  code: ClipboardImageErrorCode;

  constructor(code: ClipboardImageErrorCode, message: string) {
    super(message);
    this.name = 'ClipboardImageError';
    this.code = code;
  }
}

export function pickPreferredImageType(types: readonly string[]): string | null {
  const normalized = types.map((t) => t.trim().toLowerCase());
  for (const preferred of PREFERRED_IMAGE_TYPES) {
    const idx = normalized.indexOf(preferred);
    if (idx !== -1) return types[idx];
  }
  const anyImageIdx = normalized.findIndex((t) => t.startsWith('image/'));
  return anyImageIdx !== -1 ? types[anyImageIdx] : null;
}

export function extensionForImageMime(mimeType: string): string {
  const clean = mimeType.trim().toLowerCase().split(';')[0];
  return MIME_EXTENSIONS[clean] ?? 'png';
}

function ensureNamedImageFile(file: File, fallbackMime?: string): File {
  const mime = file.type || fallbackMime || 'image/png';
  if (file.name && file.name.trim()) {
    return file;
  }
  const ext = extensionForImageMime(mime);
  return new File([file], `inklistrad-bild.${ext}`, { type: mime });
}

export function extractImageFromClipboardData(
  data: DataTransfer | null | undefined
): File | null {
  if (!data) return null;

  if (data.items) {
    for (let i = 0; i < data.items.length; i += 1) {
      const item = data.items[i];
      if (item.kind === 'file' && item.type.toLowerCase().startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          return ensureNamedImageFile(file, item.type);
        }
      }
    }
  }

  if (data.files) {
    for (let i = 0; i < data.files.length; i += 1) {
      const file = data.files[i];
      if (file.type.toLowerCase().startsWith('image/')) {
        return ensureNamedImageFile(file, file.type);
      }
    }
  }

  return null;
}

function decodeDataImageUrl(dataUrl: string): File | null {
  const match = dataUrl.match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const [, mime, base64] = match;
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const ext = extensionForImageMime(mime);
    return new File([bytes], `inklistrad-bild.${ext}`, { type: mime });
  } catch {
    return null;
  }
}

export async function readImageFromClipboard(): Promise<File> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.read !== 'function'
  ) {
    throw new ClipboardImageError(
      'unsupported',
      'Webbläsaren stödjer inte direktknapp för urklipp. Använd rutan "Tryck och håll inne här → Klistra in" i stället.'
    );
  }

  let items: ClipboardItem[];
  try {
    // Måste anropas direkt i klick-handlern så iOS Safari behåller användargesten.
    items = await navigator.clipboard.read();
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new ClipboardImageError(
        'permission',
        'Webbläsaren nekade åtkomst till urklipp. Använd rutan "Tryck och håll inne här → Klistra in" nedan i stället.'
      );
    }
    throw new ClipboardImageError(
      'no-image',
      'Kunde inte läsa från urklipp. Kopiera en bild först och försök igen.'
    );
  }

  for (const item of items) {
    const imageType = pickPreferredImageType(item.types);
    if (imageType) {
      const blob = await item.getType(imageType);
      const mime = blob.type || imageType;
      const ext = extensionForImageMime(mime);
      return new File([blob], `inklistrad-bild.${ext}`, { type: mime });
    }

    if (item.types.includes('text/html')) {
      try {
        const htmlBlob = await item.getType('text/html');
        const html = await htmlBlob.text();
        const imgMatch = html.match(/src=["'](data:image\/[^"']+)["']/i);
        if (imgMatch?.[1]) {
          const decoded = decodeDataImageUrl(imgMatch[1]);
          if (decoded) return decoded;
        }
      } catch {
        // Ignorera HTML-tolkningsfel
      }
    }
  }

  throw new ClipboardImageError(
    'no-image',
    'Ingen bild hittades i urklipp. Kopiera en bild först (t.ex. från Bilder eller Safari) och försök igen.'
  );
}
