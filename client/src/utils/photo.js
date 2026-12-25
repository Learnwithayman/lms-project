// 📎 ITEM 47 step 3 (25 Dec 2026): a photo or PDF from the phone, made ready to send.
// Photos: turned the right way up, long side up to 1600 dots, always saved again as JPG. So they are small on mobile
// internet, iPhone photos (HEIC) become JPG, and the place where the photo was taken is not sent. PDFs stay as they are.
export const MAX_MB = 10;
const LONG_SIDE = 1600;

const loadImage = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('This photo cannot be opened here. Please choose a JPG photo, or take a new one.'));
  img.src = url;
});

const smaller = async (file) => {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, LONG_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // a see-through picture gets a white page, not a black one
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    canvas.width = 0; // gives the memory back at once (old iPhones)
    if (!blob) throw new Error('This photo could not be prepared. Please try again.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
};

// → { blob, isPdf }. The whole file is held in memory, so "Try again" works even if the phone closes the original
export async function prepareFile(file) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  if (!isPdf) return { blob: await smaller(file), isPdf };
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(`This file is bigger than ${MAX_MB} MB.`);
  const data = await file.arrayBuffer().catch(() => { throw new Error('This file could not be read. Please choose it again.'); });
  return { blob: new Blob([data], { type: 'application/pdf' }), isPdf };
}

export const sizeText = (bytes) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
