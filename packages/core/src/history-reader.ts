import { readFile } from 'node:fs/promises';
import type { HistoryEntry } from './types.js';

/**
 * Reads the Claude global history file (~/.claude/history.jsonl) and returns
 * parsed entries sorted newest-first.
 *
 * Why: history.jsonl is a global prompt index that lets us associate sessions
 * with their most recent prompts and look up session metadata across projects.
 *
 * Format per line: { display: string, timestamp: number (ms epoch), project: string, sessionId: string }
 *
 * ENOENT is treated as empty history (normal for fresh installs).
 */
export async function readHistory(historyPath: string): Promise<HistoryEntry[]> {
  let content: string;
  try {
    content = await readFile(historyPath, 'utf8');
  } catch (err) {
    const nodeErr = err as NodeJS.ErrnoException;
    if (nodeErr.code === 'ENOENT') return [];
    throw err;
  }

  const entries: HistoryEntry[] = [];

  const lines = content.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      // Validate required fields
      if (
        typeof obj.display === 'string' &&
        typeof obj.timestamp === 'number' &&
        typeof obj.project === 'string' &&
        typeof obj.sessionId === 'string'
      ) {
        entries.push({
          display: obj.display,
          timestamp: obj.timestamp,
          project: obj.project,
          sessionId: obj.sessionId,
        });
      }
    } catch {
      // Skip malformed lines
    }
  }

  // Sort newest-first (timestamp is ms epoch, higher = newer)
  entries.sort((a, b) => b.timestamp - a.timestamp);

  return entries;
}

/**
 * Builds a lookup map from sessionId to HistoryEntry for O(1) access.
 *
 * Note: only the first entry per sessionId is kept (most recent, since
 * input is expected to be sorted newest-first).
 */
export function indexBySessionId(entries: HistoryEntry[]): Map<string, HistoryEntry> {
  const map = new Map<string, HistoryEntry>();
  for (const entry of entries) {
    if (!map.has(entry.sessionId)) {
      map.set(entry.sessionId, entry);
    }
  }
  return map;
}
