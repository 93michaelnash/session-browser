import { readdir, readFile, stat } from 'node:fs/promises';
import { join, basename } from 'node:path';
import type { ScannedSession } from './types.js';
import { parseJsonlLines } from './parser.js';
import { decodeCwd } from './cwd-decoder.js';

const DEFAULT_MAX_RESULTS = 500;
/** Skip JSONL files larger than 10MB to avoid hanging on large sessions */
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export interface ScanOptions {
  maxResults?: number;
}

/**
 * Scans a Claude projects directory for all session JSONL files.
 *
 * Why: Claude stores each conversation as a UUID-named JSONL file under
 * `~/.claude/projects/<encoded-cwd>/`. This function discovers all sessions
 * sorted by most recently active, with a cap to avoid memory issues.
 *
 * Algorithm adapted from conductor's ClaudeJsonlWatcher.scan().
 */
export async function scanSessions(
  claudeProjectsDir: string,
  opts?: ScanOptions,
): Promise<ScannedSession[]> {
  const maxResults = opts?.maxResults ?? DEFAULT_MAX_RESULTS;

  // Step 1: Enumerate encoded-cwd subdirectories
  let cwdDirs: string[];
  try {
    cwdDirs = await readdir(claudeProjectsDir);
  } catch (err) {
    const nodeErr = err as NodeJS.ErrnoException;
    if (nodeErr.code === 'ENOENT') return [];
    throw err;
  }

  // Step 2: Collect all JSONL files with their mtimes
  interface FileEntry {
    filePath: string;
    cwdRaw: string;
    mtime: Date;
  }

  const fileEntries: FileEntry[] = [];

  for (const cwdDir of cwdDirs) {
    const cwdDirPath = join(claudeProjectsDir, cwdDir);
    let files: string[];
    try {
      const dirStat = await stat(cwdDirPath);
      if (!dirStat.isDirectory()) continue;
      files = await readdir(cwdDirPath);
    } catch {
      continue;
    }

    const jsonlFiles = files.filter((f) => f.endsWith('.jsonl'));
    if (jsonlFiles.length === 0) continue;

    for (const jsonlFile of jsonlFiles) {
      const filePath = join(cwdDirPath, jsonlFile);
      try {
        const fileStat = await stat(filePath);
        fileEntries.push({
          filePath,
          cwdRaw: cwdDir,
          mtime: fileStat.mtime,
        });
      } catch {
        // Skip files we can't stat
      }
    }
  }

  // Step 3: Sort by mtime descending, cap at maxResults
  fileEntries.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
  const capped = fileEntries.slice(0, maxResults);

  // Step 4: Parse each file into a ScannedSession
  const sessions: ScannedSession[] = [];

  for (const entry of capped) {
    try {
      const fileStat = await stat(entry.filePath);
      if (fileStat.size > MAX_FILE_SIZE_BYTES) {
        // File too large — build a partial session without token count
        const session = buildPartialSession(entry.filePath, entry.cwdRaw, entry.mtime, []);
        sessions.push(session);
        continue;
      }

      const content = await readFile(entry.filePath, 'utf8');
      const lines = content.split('\n').filter((l) => l.trim().length > 0);
      const parsed = parseJsonlLines(lines);

      const lastActive = parsed.lastPrompt
        ? entry.mtime.toISOString() // Use mtime as lastActive; last-prompt doesn't have a timestamp
        : entry.mtime.toISOString();

      const startedAt = parsed.startedAt;
      const durationMs = startedAt
        ? Math.max(0, entry.mtime.getTime() - Date.parse(startedAt))
        : 0;

      // sessionId is the filename without extension
      const sessionId = basename(entry.filePath, '.jsonl');

      // cwd: prefer explicit cwd from file contents, fall back to decoded dir name
      const cwd = parsed.cwd ?? decodeCwd(entry.cwdRaw);

      sessions.push({
        sessionId,
        cwdRaw: entry.cwdRaw,
        cwd,
        startedAt,
        lastActive,
        firstMessage: parsed.firstMessage,
        lastPrompt: parsed.lastPrompt,
        lastAssistantSnippet: parsed.lastAssistantSnippet,
        durationMs,
        totalOutputTokens: parsed.totalOutputTokens,
      });
    } catch {
      // Skip malformed files entirely
    }
  }

  return sessions;
}

function buildPartialSession(
  filePath: string,
  cwdRaw: string,
  mtime: Date,
  _lines: string[],
): ScannedSession {
  return {
    sessionId: basename(filePath, '.jsonl'),
    cwdRaw,
    cwd: decodeCwd(cwdRaw),
    startedAt: null,
    lastActive: mtime.toISOString(),
    firstMessage: '',
    lastPrompt: '',
    lastAssistantSnippet: '',
    durationMs: 0,
    totalOutputTokens: null,
  };
}
