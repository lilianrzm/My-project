/**
 * Prepara una foto para guardarla en el iPad: la reduce a un tamaño razonable
 * (lado mayor de 1600 px, JPEG) para no llenar el almacenamiento.
 * Si el navegador no puede procesarla, se guarda tal cual (si es imagen y no es enorme).
 */
const MAX_SIDE = 1600;
const MAX_RAW_BYTES = 15 * 1024 * 1024;

export async function prepareImage(file: Blob): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Ese archivo no es una imagen.');
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 900 * 1024 && /jpe?g|webp/.test(file.type)) {
      bmp.close();
      return file;
    }
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('sin canvas');
    ctx.fillStyle = '#ffffff'; // fondo blanco para PNG con transparencia
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
    if (out) return out;
  } catch {
    /* se intenta guardar el original */
  }
  if (file.size > MAX_RAW_BYTES) throw new Error('La imagen es demasiado grande y no se pudo reducir.');
  return file;
}
