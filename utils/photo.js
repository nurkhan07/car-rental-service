// Checks an uploaded photo sent as a data URL ("data:image/jpeg;base64,...").
const MAX_BYTES = 3 * 1024 * 1024; // 3 MB after decoding
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// The first bytes of a file show its real format, whatever the data URL claims.
function realType(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Returns { error } or { buffer, ext }.
export function parsePhoto(dataUrl) {
  if (typeof dataUrl !== 'string') return { error: 'photo must be an image sent as a data URL' };
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return { error: 'photo must be a JPG, PNG or WebP image' };
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) return { error: 'photo is empty' };
  if (buffer.length > MAX_BYTES) return { error: 'photo must be 3 MB or smaller' };
  if (realType(buffer) !== match[1]) return { error: 'photo content is not a valid JPG, PNG or WebP image' };
  return { buffer, ext: EXTENSIONS[match[1]] };
}
