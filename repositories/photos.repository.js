// Photos repository: stores car photo files in data/photos.
import { writeFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const PHOTO_DIR = path.join(import.meta.dirname, '..', 'data', 'photos');
const FILE_NAME = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

// Saves the bytes under a new random name and returns the public URL.
export async function save(buffer, ext) {
  await mkdir(PHOTO_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(PHOTO_DIR, name), buffer);
  return `/photos/${name}`;
}

// Deletes a photo by its public URL; a missing file is not an error.
export async function removeByUrl(url) {
  const name = String(url ?? '').replace(/^\/photos\//, '');
  if (!FILE_NAME.test(name)) return;
  try {
    await unlink(path.join(PHOTO_DIR, name));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}
