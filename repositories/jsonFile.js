// Shared helper for the repositories: reads and writes one JSON array file asynchronously.
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';

export function jsonFile(filePath) {
  const dir = path.dirname(filePath);

  async function save(records) {
    await mkdir(dir, { recursive: true });
    // Write to a temporary file first and then rename it, so a crash never leaves half a file.
    const tmp = `${filePath}.tmp`;
    await writeFile(tmp, JSON.stringify(records, null, 2) + '\n', 'utf8');
    await rename(tmp, filePath);
  }

  async function load() {
    let text;
    try {
      text = await readFile(filePath, 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') {
        // No file yet: start with an empty list and create the file.
        await save([]);
        return [];
      }
      throw err;
    }
    let records;
    try {
      records = JSON.parse(text);
    } catch (err) {
      // Invalid stored JSON is a server problem: the error handler answers 500.
      throw new Error(`Data file ${filePath} is corrupted: ${err.message}`);
    }
    if (!Array.isArray(records)) throw new Error(`Data file ${filePath} must contain an array`);
    return records;
  }

  // Changes run one after another: two requests at the same time cannot overwrite each other's work.
  let queue = Promise.resolve();
  function change(fn) {
    const run = queue.then(async () => {
      const records = await load();
      const result = await fn(records);
      await save(records);
      return result;
    });
    queue = run.catch(() => {}); // a failed change must not block the next one
    return run;
  }

  return { load, save, change };
}
