import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ClipboardImageError,
  extensionForImageMime,
  extractImageFromClipboardData,
  pickPreferredImageType,
  readImageFromClipboard,
} from '@/lib/clipboardImage';

describe('pickPreferredImageType & extensionForImageMime', () => {
  it('prefers png, then jpeg, then webp, then any image/*', () => {
    expect(pickPreferredImageType(['text/plain', 'image/webp', 'image/png'])).toBe(
      'image/png'
    );
    expect(pickPreferredImageType(['image/webp', 'image/jpeg'])).toBe('image/jpeg');
    expect(pickPreferredImageType(['text/html', 'image/heic'])).toBe('image/heic');
    expect(pickPreferredImageType(['text/plain', 'text/html'])).toBeNull();
  });

  it('maps image mime types to file extensions', () => {
    expect(extensionForImageMime('image/jpeg')).toBe('jpg');
    expect(extensionForImageMime('image/png')).toBe('png');
    expect(extensionForImageMime('image/webp')).toBe('webp');
    expect(extensionForImageMime('image/heic')).toBe('heic');
  });
});

describe('extractImageFromClipboardData', () => {
  it('extracts image files from DataTransfer.items and ignores plain text', () => {
    const pngFile = new File(['abc'], 'foto.png', { type: 'image/png' });
    const withItems = {
      items: [
        { kind: 'string', type: 'text/plain', getAsFile: () => null },
        { kind: 'file', type: 'image/png', getAsFile: () => pngFile },
      ],
      files: [],
    } as unknown as DataTransfer;

    expect(extractImageFromClipboardData(withItems)).toBe(pngFile);

    const textOnly = {
      items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }],
      files: [],
    } as unknown as DataTransfer;

    expect(extractImageFromClipboardData(textOnly)).toBeNull();
  });

  it('falls back to DataTransfer.files for iOS Safari paste events', () => {
    const unnamed = new File(['xyz'], '', { type: 'image/jpeg' });
    const withFiles = {
      items: [],
      files: [unnamed],
    } as unknown as DataTransfer;

    const extracted = extractImageFromClipboardData(withFiles);
    expect(extracted).not.toBeNull();
    expect(extracted?.type).toBe('image/jpeg');
    expect(extracted?.name).toBe('inklistrad-bild.jpg');
  });
});

describe('readImageFromClipboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads PNG image blobs from navigator.clipboard.read()', async () => {
    const blob = new Blob(['pngdata'], { type: 'image/png' });
    const mockRead = vi.fn().mockResolvedValue([
      {
        types: ['text/plain', 'image/png'],
        getType: vi.fn().mockResolvedValue(blob),
      },
    ]);
    vi.stubGlobal('navigator', { clipboard: { read: mockRead } });

    const file = await readImageFromClipboard();
    expect(file.name).toBe('inklistrad-bild.png');
    expect(file.type).toBe('image/png');
  });

  it('throws no-image when clipboard has only text', async () => {
    const mockRead = vi.fn().mockResolvedValue([
      {
        types: ['text/plain'],
        getType: vi.fn(),
      },
    ]);
    vi.stubGlobal('navigator', { clipboard: { read: mockRead } });

    await expect(readImageFromClipboard()).rejects.toMatchObject({
      name: 'ClipboardImageError',
      code: 'no-image',
    });
  });

  it('throws permission error when clipboard read is denied', async () => {
    const denied = new Error('Permission denied');
    denied.name = 'NotAllowedError';
    vi.stubGlobal('navigator', {
      clipboard: { read: vi.fn().mockRejectedValue(denied) },
    });

    try {
      await readImageFromClipboard();
      expect.unreachable('Expected error');
    } catch (err) {
      expect(err).toBeInstanceOf(ClipboardImageError);
      expect((err as ClipboardImageError).code).toBe('permission');
    }
  });
});
