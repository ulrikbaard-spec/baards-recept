/**
 * Extraherar en representativ JPEG-stillbild (max 1280px) ur en vald videofil
 * så recept från Reels/skärminspelningar får ett omslagsfoto automatiskt.
 */
export async function extractVideoThumbnail(
  file: File
): Promise<{ blob: Blob; dataUrl: string } | null> {
  if (typeof document === 'undefined' || !file.type.startsWith('video/')) {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('timeout')), 6000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('video error'));
      };
    });

    const targetTime =
      Number.isFinite(video.duration) && video.duration > 0.2
        ? Math.min(1.5, video.duration * 0.25)
        : 0;

    if (targetTime > 0) {
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 3000);
        video.onseeked = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        video.currentTime = targetTime;
      });
    }

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;

    const maxEdge = 1280;
    const ratio = Math.max(vw, vh) > maxEdge ? maxEdge / Math.max(vw, vh) : 1;
    const width = Math.max(1, Math.round(vw * ratio));
    const height = Math.max(1, Math.round(vh * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(video, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((res) => resolve(res), 'image/jpeg', 0.8)
    );
    if (!blob) return null;

    return {
      blob,
      dataUrl: canvas.toDataURL('image/jpeg', 0.8),
    };
  } catch {
    return null;
  } finally {
    video.src = '';
    URL.revokeObjectURL(objectUrl);
  }
}
