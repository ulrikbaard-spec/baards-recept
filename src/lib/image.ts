export interface ProcessedImage {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}

/**
 * Skalar ner en vald bildfil till max `maxEdge` px på längsta sidan och ritar om den
 * via <canvas> för att ta bort all EXIF-/GPS-metadata innan lagring eller uppladdning.
 */
export async function processRecipeImage(
  file: File,
  options?: { maxEdge?: number; quality?: number }
): Promise<ProcessedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Välj en giltig bildfil (JPEG, PNG eller WebP).');
  }

  const maxEdge = options?.maxEdge ?? 1600;
  const quality = options?.quality ?? 0.8;
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Kunde inte läsa in bilden.'));
      el.src = objectUrl;
    });

    const longest = Math.max(img.naturalWidth, img.naturalHeight, 1);
    const ratio = longest > maxEdge ? maxEdge / longest : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * ratio));
    const height = Math.max(1, Math.round(img.naturalHeight * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Webbläsaren kunde inte behandla bilden.');
    }

    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error('Kunde inte komprimera bilden.'));
        },
        'image/jpeg',
        quality
      );
    });

    const dataUrl = canvas.toDataURL('image/jpeg', quality);

    return {
      blob,
      dataUrl,
      width,
      height,
      sizeBytes: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
