// Photos module: checks uploaded car photos and stores them in data/photos.
import { writeFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const PHOTO_DIR = path.join(import.meta.dirname, '..', 'data', 'photos');
const MAX_BYTES = 3 * 1024 * 1024; // 3 MB after decoding
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const FILE_NAME = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

// The first bytes of a file show its real format, whatever the data URL claims.
function realType(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Takes a data URL ("data:image/jpeg;base64,...") and returns { error } or { buffer, ext }.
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

// Saves the photo under a new random name and returns its public URL.
export async function savePhoto({ buffer, ext }) {
  await mkdir(PHOTO_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(PHOTO_DIR, name), buffer);
  return `/photos/${name}`;
}

// Deletes an old photo file; a missing file is not an error.
export async function deletePhoto(url) {
  const file = photoFilePath(String(url ?? '').replace(/^\/photos\//, ''));
  if (!file) return;
  try {
    await unlink(file);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

// Only names created by savePhoto are accepted, so "../" tricks cannot reach other files.
export function photoFilePath(name) {
  return FILE_NAME.test(name) ? path.join(PHOTO_DIR, name) : null;
}
