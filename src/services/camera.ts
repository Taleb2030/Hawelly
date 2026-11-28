// الكاميرا والمعرض (02 §9): ملف خدمة منفصل حتى يُستبدل لاحقاً بـ @capacitor/camera بدون تغيير الشاشات.

export type ImageSource = 'camera' | 'gallery';

/** يفتح الكاميرا أو المعرض. يرجع [] إذا ألغى المستخدم. */
export function pickImages(source: ImageSource, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (source === 'camera') input.setAttribute('capture', 'environment');
    input.multiple = multiple && source === 'gallery';
    input.style.display = 'none';
    let done = false;
    const finish = (files: File[]) => {
      if (done) return;
      done = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* نجرب <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * ضغط الصورة في المتصفح قبل الرفع (02 §6.2): أقصى عرض 1600px، جودة 0.8، JPEG.
 * إذا تعذّر فك الصورة (مثلاً HEIC في Chrome) تُرفع كما هي.
 */
export async function compressImage(file: File, maxWidth = 1600, quality = 0.8): Promise<{ blob: Blob; type: string; ext: string }> {
  try {
    const img = await decode(file);
    const scale = Math.min(1, maxWidth / img.width);
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img.source, 0, 0, w, h);
    img.close?.();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
    if (!blob) throw new Error('toBlob failed');
    return { blob, type: 'image/jpeg', ext: 'jpg' };
  } catch {
    const ext = (file.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    return { blob: file, type: file.type || 'image/jpeg', ext };
  }
}
