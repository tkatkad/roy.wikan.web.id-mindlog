import type { CompressedImageResult } from '../types/note';

/**
 * Mengompres gambar di browser menggunakan Canvas API menjadi format WebP
 * dengan ukuran target aman untuk GitHub repo maupun Cloudflare D1 (< 450 KB).
 */
export async function compressImageToWebP(
  file: File,
  options: {
    maxWidth?: number;
    maxBytes?: number;
    initialQuality?: number;
    format?: 'webp' | 'jpeg';
    en?: boolean;
  } = {}
): Promise<CompressedImageResult> {
  const en = Boolean(options.en);
  const maxWidth = options.maxWidth ?? 1440;
  const outputMime = options.format === 'jpeg' ? 'image/jpeg' : 'image/webp';
  const outputExt = outputMime === 'image/jpeg' ? 'jpg' : 'webp';
  const maxBytes = options.maxBytes ?? (outputMime === 'image/jpeg' ? 270 * 1024 : 450 * 1024);
  let quality = options.initialQuality ?? 0.84;

  const bitmap = await createImageBitmap(file);
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
  const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error(
      en
        ? 'Your browser does not support Canvas 2D for image compression.'
        : 'Browser tidak mendukung Canvas 2D untuk kompresi gambar.'
    );
  }
  if (outputMime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
  }
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  bitmap.close();

  const toBlobAsync = (q: number) =>
    new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else
            reject(
              new Error(
                en
                  ? `Failed to convert image to ${outputExt.toUpperCase()}.`
                  : `Gagal mengonversi gambar ke ${outputExt.toUpperCase()}.`
              )
            );
        },
        outputMime,
        q
      );
    });

  let blob = await toBlobAsync(quality);
  while (blob.size > maxBytes && quality > 0.42) {
    quality = Math.max(0.4, quality - 0.12);
    blob = await toBlobAsync(quality);
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(
        new Error(
          en
            ? `Failed to read ${outputExt.toUpperCase()} image data.`
            : `Gagal membaca data gambar ${outputExt.toUpperCase()}.`
        )
      );
    reader.readAsDataURL(blob);
  });

  const base64 = dataUrl.split(',')[1] || '';
  const cleanName = (file.name || 'image')
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .slice(0, 40);
  const filename = `${cleanName || 'img'}-${Date.now().toString(36)}.${outputExt}`;

  return {
    blob,
    base64,
    dataUrl,
    filename,
    mimeType: outputMime,
    width: targetWidth,
    height: targetHeight,
    sizeBytes: blob.size,
    originalSizeBytes: file.size,
  };
}
