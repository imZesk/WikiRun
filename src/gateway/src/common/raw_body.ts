import { PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import type { Request } from 'express';

/** Room for multipart boundaries and part headers on top of the file itself. */
export const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

/**
 * Reads a multipart/form-data request body into memory (uploads only; the global JSON parser
 * ignores multipart). Anything over the limit is never buffered and ends in a 413.
 */
export async function read_multipart_body(
  req: Request,
  max_file_bytes: number,
): Promise<{ buffer: Buffer; content_type: string }> {
  const content_type = req.headers['content-type'] ?? '';
  if (!/^multipart\/form-data;\s*boundary=/i.test(content_type)) {
    throw new UnsupportedMediaTypeException('Upload must be multipart/form-data with a "file" field');
  }
  const limit = max_file_bytes + MULTIPART_OVERHEAD_BYTES;
  const too_large = () => new PayloadTooLargeException(`File too large (max ${Math.floor(max_file_bytes / (1024 * 1024))} MB)`);
  // Oversized bodies are drained (discarded) up to DRAIN_CAP so the client can read the 413;
  // beyond that the connection is simply dropped.
  const drain_cap = limit * 4;
  const declared = Number.parseInt(String(req.headers['content-length'] ?? ''), 10);
  if (Number.isFinite(declared) && declared > drain_cap) {
    req.destroy();
    throw too_large();
  }

  const chunks: Buffer[] = [];
  let total = 0;
  let oversized = Number.isFinite(declared) && declared > limit;
  await new Promise<void>((resolve, reject) => {
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > limit) {
        oversized = true;
        chunks.length = 0;
        if (total > drain_cap) {
          req.destroy();
          resolve();
        }
        return;
      }
      if (!oversized) chunks.push(chunk);
    });
    req.on('end', () => resolve());
    req.on('error', (error) => (oversized ? resolve() : reject(error)));
  });
  if (oversized) throw too_large();
  return { buffer: Buffer.concat(chunks), content_type };
}
