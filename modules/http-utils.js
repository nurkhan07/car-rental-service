// Helpers for sending responses and reading the request body.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

export function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(data));
}

// Every JSON error has the same shape: { "error": "..." }
export function sendError(res, status, message, headers = {}) {
  sendJson(res, status, { error: message }, headers);
}

export function sendNotFoundPage(res) {
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>404 Not Found</title></head>
<body style="font-family: sans-serif; text-align: center; padding-top: 60px;">
  <h1>404 Not Found</h1>
  <p>The page you are looking for does not exist.</p>
  <p><a href="/">Back to Car Rental</a></p>
</body></html>`);
}

export async function sendFile(res, filePath) {
  const content = await readFile(filePath);
  const type = MIME_TYPES[path.extname(filePath)] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  res.end(content);
}

const MAX_BODY_SIZE = 1_000_000; // 1 MB

export class BadRequestError extends Error {}

// Reads the body from the request stream and parses it as JSON.
export async function readJsonBody(req, maxSize = MAX_BODY_SIZE) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > maxSize) throw new BadRequestError('Request body is too large');
  }
  if (raw.trim() === '') throw new BadRequestError('Request body is empty, expected JSON');
  try {
    return JSON.parse(raw);
  } catch {
    throw new BadRequestError('Request body is not valid JSON');
  }
}
