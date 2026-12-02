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

/** Photo de profil : recadrage carré centré, 256 px, JPEG ~85 % (≈ 20–40 Ko) */
export async function toAvatarDataUrl(file: File, size = 256): Promise<string> {
  const src = await new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result as string)
    r.onerror = rej
    r.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = () => rej(new Error('Image illisible : utilisez un fichier JPEG ou PNG.'))
    i.src = src
  })
  const side = Math.min(img.naturalWidth, img.naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size)
  return canvas.toDataURL('image/jpeg', 0.85)
}

/** Photo de chantier : 1280 px maximum, JPEG ~70 % (≈ 150 à 250 Ko), orientation conservée */
export async function toPhotoDataUrl(file: File, max = 1280, quality = 0.7): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choisissez une image (photo)')
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.round(img.naturalWidth * scale)
    const h = Math.round(img.naturalHeight * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas indisponible')
    ctx.drawImage(img, 0, 0, w, h)
    let out = canvas.toDataURL('image/jpeg', quality)
    if (out.length > 440_000) out = canvas.toDataURL('image/jpeg', 0.5)
    return out
  } finally {
    URL.revokeObjectURL(url)
  }
}
