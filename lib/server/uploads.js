// Shared checks for images uploaded by owners (server only).
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024

export const IMAGE_TYPES = {
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  'image/webp': { ext: 'webp', magic: (b) => b.slice(0, 4).toString('ascii') === 'RIFF' && b.slice(8, 12).toString('ascii') === 'WEBP' },
}

/** { buffer, mime, ext } or { error } — checks the real file bytes, not just the name. */
export function parseImageDataUrl(dataUrl, maxBytes = MAX_IMAGE_BYTES) {
  const m = typeof dataUrl === 'string' ? dataUrl.match(/^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/) : null
  const type = m && IMAGE_TYPES[m[1]]
  if (!type) return { error: 'Only JPG, PNG or WebP images are supported.' }
  const buffer = Buffer.from(m[2], 'base64')
  if (buffer.length < 100) return { error: 'The image appears to be empty.' }
  if (buffer.length > maxBytes) return { error: `The image is too large. Please choose one under ${Math.round(maxBytes / 1048576)} MB.` }
  if (!type.magic(buffer)) return { error: 'The file is not a valid image.' }
  return { buffer, mime: m[1], ext: type.ext }
}

/** A tokenised Firebase Storage download URL (works with the local emulator too). */
export function storageDownloadUrl(bucketName, path, token) {
  const emulator = process.env.FIREBASE_STORAGE_EMULATOR_HOST
  const base = emulator ? `http://${emulator}` : 'https://firebasestorage.googleapis.com'
  return `${base}/v0/b/${bucketName}/o/${encodeURIComponent(path)}?alt=media&token=${token}`
}
