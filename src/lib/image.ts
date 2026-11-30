/**
 * Ré-encode une image en PNG « couleurs réelles + transparence » (RGBA).
 *
 * Le moteur PDF (@react-pdf) interprète mal certains PNG (palette de couleurs + transparence,
 * PNG entrelacés…) : l'image sortait dédoublée et écrasée. On normalise donc toute image
 * avant de l'intégrer à un PDF, et dès l'envoi d'un cachet dans les paramètres.
 */
export async function toRgbaPng(src: string, maxWidth = 1200): Promise<string> {
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  await img.decode()
  const scale = Math.min(1, maxWidth / img.naturalWidth)
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas indisponible')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, w, h)
  return canvas.toDataURL('image/png')
}
