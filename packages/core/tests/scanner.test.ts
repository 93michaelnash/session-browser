import { describe, it, expect, afterEach } from 'vitest';
import { writeFile, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { ScannedSession, ProjectGroup, HistoryEntry } from '../src/types.js';
import { readTail } from '../src/tail-reader.js';
import { parseJsonlLines } from '../src/parser.js';
import { decodeCwd, getDisplayName } from '../src/cwd-decoder.js';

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

describe('parseJsonlLines', () => {
  const syntheticJsonl = [
    JSON.stringify({ type: 'system', cwd: '/home/user/project', timestamp: '2026-01-01T00:00:00Z' }),
    JSON.stringify({
      type: 'user',
      message: { content: [{ type: 'text', text: 'Hello, can you help me with TypeScript?' }] },
      timestamp: '2026-01-01T00:01:00Z',
    }),
    JSON.stringify({
      type: 'assistant',
      message: {
        content: [{ type: 'text', text: 'Of course! I would be happy to help with TypeScript.' }],
        usage: { input_tokens: 20, output_tokens: 15 },
      },
      timestamp: '2026-01-01T00:01:05Z',
    }),
    JSON.stringify({
      type: 'user',
      message: { content: [{ type: 'text', text: 'How do I use generics?' }] },
      timestamp: '2026-01-01T00:02:00Z',
    }),
    JSON.stringify({
      type: 'assistant',
      message: {
        content: [{ type: 'text', text: 'Generics allow you to write reusable code.' }],
        usage: { input_tokens: 10, output_tokens: 25 },
      },
      timestamp: '2026-01-01T00:02:10Z',
    }),
    JSON.stringify({ type: 'last-prompt', lastPrompt: 'How do I use generics?', sessionId: 'test-uuid-123' }),
  ];

  it('extracts firstMessage from first user record', () => {
    const result = parseJsonlLines(syntheticJsonl);
    expect(result.firstMessage).toBe('Hello, can you help me with TypeScript?');
  });

  it('extracts lastPrompt from last-prompt record', () => {
    const result = parseJsonlLines(syntheticJsonl);
    expect(result.lastPrompt).toBe('How do I use generics?');
  });

  it('extracts lastAssistantSnippet from last assistant record', () => {
    const result = parseJsonlLines(syntheticJsonl);
    expect(result.lastAssistantSnippet).toBe('Generics allow you to write reusable code.');
  });

  it('extracts startedAt from first record with timestamp', () => {
    const result = parseJsonlLines(syntheticJsonl);
    expect(result.startedAt).toBe('2026-01-01T00:00:00Z');
  });

  it('extracts cwd from first record with cwd field', () => {
    const result = parseJsonlLines(syntheticJsonl);
    expect(result.cwd).toBe('/home/user/project');
  });

  it('sums totalOutputTokens from all assistant records', () => {
    const result = parseJsonlLines(syntheticJsonl);
    expect(result.totalOutputTokens).toBe(40); // 15 + 25
  });

  it('truncates firstMessage to 200 chars', () => {
    const longText = 'A'.repeat(300);
    const lines = [
      JSON.stringify({
        type: 'user',
        message: { content: [{ type: 'text', text: longText }] },
        timestamp: '2026-01-01T00:00:00Z',
      }),
    ];
    const result = parseJsonlLines(lines);
    expect(result.firstMessage).toHaveLength(200);
  });

  it('returns nulls/empty strings for empty input', () => {
    const result = parseJsonlLines([]);
    expect(result.firstMessage).toBe('');
    expect(result.lastPrompt).toBe('');
    expect(result.lastAssistantSnippet).toBe('');
    expect(result.startedAt).toBeNull();
    expect(result.cwd).toBeNull();
    expect(result.totalOutputTokens).toBeNull();
  });

  it('skips malformed JSON lines', () => {
    const lines = [
      'not valid json',
      JSON.stringify({ type: 'last-prompt', lastPrompt: 'valid prompt', sessionId: 'x' }),
    ];
    const result = parseJsonlLines(lines);
    expect(result.lastPrompt).toBe('valid prompt');
  });
});

describe('decodeCwd', () => {
  it('converts Windows encoded dir name to Windows path', () => {
    // The encoding replaces ALL of :, \, / with -. So decoding is lossy.
    // C:\Users\micha encodes to C--Users-micha (C: → C-, \→-; each - after C-- is a \)
    expect(decodeCwd('C--Users-micha')).toBe('C:\\Users\\micha');
  });

  it('converts another Windows path', () => {
    // C:\code\conductor encodes to C--code-conductor
    expect(decodeCwd('C--code-conductor')).toBe('C:\\code\\conductor');
  });

  it('handles empty string', () => {
    expect(decodeCwd('')).toBe('');
  });

  it('handles Unix-style encoded path', () => {
    // For non-Windows paths without drive letter pattern
    expect(decodeCwd('home-user-project')).toBe('/home/user/project');
  });
});

describe('getDisplayName', () => {
  it('returns basename of a decoded Windows path', () => {
    expect(getDisplayName('C:\\code\\session-browser')).toBe('session-browser');
  });

  it('returns basename of a Unix path', () => {
    expect(getDisplayName('/home/user/my-project')).toBe('my-project');
  });

  it('returns the full path when basename is empty', () => {
    expect(getDisplayName('C:\\')).toBe('C:\\');
  });
});
