import { describe, it, expect, afterEach } from 'vitest';
import { writeFile, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { ScannedSession, ProjectGroup, HistoryEntry } from '../src/types.js';
import { readTail } from '../src/tail-reader.js';

describe('types are importable', () => {
  it('ScannedSession type is usable', () => {
    const session: ScannedSession = {
      sessionId: 'test-uuid',
      cwdRaw: 'C--code--test',
      cwd: 'C:\\code\\test',
      startedAt: '2026-01-01T00:00:00Z',
      lastActive: '2026-01-01T01:00:00Z',
      firstMessage: 'Hello',
      lastPrompt: 'Last prompt',
      lastAssistantSnippet: 'Assistant response',
      durationMs: 3600000,
      totalOutputTokens: 100,
    };
    expect(session.sessionId).toBe('test-uuid');
  });

  it('ProjectGroup type is usable', () => {
    const group: ProjectGroup = {
      key: 'C--code--test',
      displayName: 'test',
      cwd: 'C:\\code\\test',
      sessionCount: 1,
      lastActive: '2026-01-01T01:00:00Z',
    };
    expect(group.key).toBe('C--code--test');
  });

  it('HistoryEntry type is usable', () => {
    const entry: HistoryEntry = {
      display: 'Some prompt text',
      timestamp: 1700000000000,
      project: 'C:\\code\\test',
      sessionId: 'test-uuid',
    };
    expect(entry.sessionId).toBe('test-uuid');
  });
});

describe('readTail', () => {
  const testDir = join(tmpdir(), `session-browser-test-${Date.now()}`);

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it('extracts last N lines from a file', async () => {
    await mkdir(testDir, { recursive: true });
    const lines = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`);
    const filePath = join(testDir, 'test.jsonl');
    await writeFile(filePath, lines.join('\n') + '\n', 'utf8');

    // Read with a small maxBytes that only covers the last few lines
    // Each line is about 7 chars, so 30 bytes covers ~4 lines
    const result = await readTail(filePath, 30);
    expect(result.length).toBeGreaterThan(0);
    expect(result.length).toBeLessThan(10);
    // The last line should be present
    expect(result[result.length - 1]).toBe('line 10');
  });

  it('returns all lines when maxBytes exceeds file size', async () => {
    await mkdir(testDir, { recursive: true });
    const filePath = join(testDir, 'small.jsonl');
    await writeFile(filePath, 'line 1\nline 2\nline 3\n', 'utf8');

    const result = await readTail(filePath, 8192);
    expect(result).toHaveLength(3);
    expect(result[0]).toBe('line 1');
    expect(result[2]).toBe('line 3');
  });

  it('returns empty array for empty file', async () => {
    await mkdir(testDir, { recursive: true });
    const filePath = join(testDir, 'empty.jsonl');
    await writeFile(filePath, '', 'utf8');

    const result = await readTail(filePath);
    expect(result).toHaveLength(0);
  });
});
