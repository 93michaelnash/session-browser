import { open, stat } from 'node:fs/promises';

/**
 * Reads the last `maxBytes` bytes of a file and returns the lines found there.
 * Uses file seeking to avoid reading the entire file for large sessions.
 *
 * Why: Claude session files can be very large; we only need the tail for
 * last-prompt and lastAssistantSnippet extraction.
 */
export async function readTail(
  filePath: string,
  maxBytes: number = 8192,
): Promise<string[]> {
  const fileStat = await stat(filePath);
  const fileSize = fileStat.size;

  if (fileSize === 0) {
    return [];
  }

  const startPos = Math.max(0, fileSize - maxBytes);
  const readSize = fileSize - startPos;

  const fh = await open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(readSize);
    await fh.read(buffer, 0, readSize, startPos);
    const text = buffer.toString('utf8');
    return text
      .split('\n')
      .filter((line) => line.trim().length > 0);
  } finally {
    await fh.close();
  }
}
