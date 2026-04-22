import { describe, it, expect, afterEach } from 'vitest';
import { writeFile, rm, mkdir, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { ScannedSession, ProjectGroup, HistoryEntry } from '../src/types.js';
import { readTail } from '../src/tail-reader.js';
import { parseJsonlLines } from '../src/parser.js';
import { decodeCwd, getDisplayName } from '../src/cwd-decoder.js';
import { scanSessions } from '../src/scanner.js';
import { groupByProject } from '../src/grouping.js';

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

describe('scanSessions', () => {
  const testBase = join(tmpdir(), `session-browser-scan-${Date.now()}`);

  afterEach(async () => {
    await rm(testBase, { recursive: true, force: true });
  });

  it('returns sorted sessions from a temp directory', async () => {
    // Create two project subdirectories with one JSONL each
    const proj1Dir = join(testBase, 'C--code-project-one');
    const proj2Dir = join(testBase, 'C--code-project-two');
    await mkdir(proj1Dir, { recursive: true });
    await mkdir(proj2Dir, { recursive: true });

    const session1Lines = [
      JSON.stringify({
        type: 'user',
        message: { content: [{ type: 'text', text: 'First session message' }] },
        timestamp: '2026-01-01T00:00:00Z',
      }),
      JSON.stringify({ type: 'last-prompt', lastPrompt: 'First session message', sessionId: 'uuid-1' }),
    ];

    const session2Lines = [
      JSON.stringify({
        type: 'user',
        message: { content: [{ type: 'text', text: 'Second session message — more recent' }] },
        timestamp: '2026-01-02T00:00:00Z',
      }),
      JSON.stringify({ type: 'last-prompt', lastPrompt: 'Second session message', sessionId: 'uuid-2' }),
    ];

    const file1 = join(proj1Dir, 'uuid-1.jsonl');
    const file2 = join(proj2Dir, 'uuid-2.jsonl');
    await writeFile(file1, session1Lines.join('\n') + '\n', 'utf8');
    await writeFile(file2, session2Lines.join('\n') + '\n', 'utf8');

    // Set file2 mtime newer than file1
    const now = new Date();
    const older = new Date(now.getTime() - 5000);
    await utimes(file1, older, older);
    await utimes(file2, now, now);

    const sessions = await scanSessions(testBase);

    expect(sessions).toHaveLength(2);
    // Sorted by mtime descending — file2 (newer) should come first
    expect(sessions[0].firstMessage).toBe('Second session message — more recent');
    expect(sessions[1].firstMessage).toBe('First session message');
  });

  it('returns empty array when directory does not exist', async () => {
    const result = await scanSessions('/nonexistent/path/does/not/exist');
    expect(result).toEqual([]);
  });

  it('respects maxResults option', async () => {
    // Create 3 sessions
    for (let i = 0; i < 3; i++) {
      const dir = join(testBase, `C--code-project-${i}`);
      await mkdir(dir, { recursive: true });
      await writeFile(
        join(dir, `uuid-${i}.jsonl`),
        JSON.stringify({ type: 'user', message: { content: [{ type: 'text', text: `Session ${i}` }] }, timestamp: '2026-01-01T00:00:00Z' }) + '\n',
        'utf8',
      );
    }

    const sessions = await scanSessions(testBase, { maxResults: 2 });
    expect(sessions).toHaveLength(2);
  });

  it('skips directories with no JSONL files', async () => {
    const emptyDir = join(testBase, 'C--code-empty-project');
    await mkdir(emptyDir, { recursive: true });
    await writeFile(join(emptyDir, 'readme.txt'), 'not a jsonl file', 'utf8');

    const sessions = await scanSessions(testBase);
    expect(sessions).toHaveLength(0);
  });
});

describe('groupByProject', () => {
  const makeSession = (
    cwdRaw: string,
    cwd: string,
    sessionId: string,
    lastActive: string,
  ): ScannedSession => ({
    sessionId,
    cwdRaw,
    cwd,
    startedAt: '2026-01-01T00:00:00Z',
    lastActive,
    firstMessage: 'hello',
    lastPrompt: 'last',
    lastAssistantSnippet: 'response',
    durationMs: 1000,
    totalOutputTokens: 10,
  });

  it('groups sessions and computes lastActive correctly', () => {
    const sessions: ScannedSession[] = [
      makeSession('C--code-project-one', 'C:\\code\\project-one', 'uuid-1', '2026-01-01T10:00:00Z'),
      makeSession('C--code-project-one', 'C:\\code\\project-one', 'uuid-2', '2026-01-01T08:00:00Z'),
      makeSession('C--code-project-two', 'C:\\code\\project-two', 'uuid-3', '2026-01-01T12:00:00Z'),
      makeSession('C--code-project-two', 'C:\\code\\project-two', 'uuid-4', '2026-01-01T06:00:00Z'),
    ];

    const groups = groupByProject(sessions);

    // Two distinct projects
    expect(groups).toHaveLength(2);

    // Sorted by lastActive descending: project-two (12:00) before project-one (10:00)
    expect(groups[0].key).toBe('C--code-project-two');
    expect(groups[1].key).toBe('C--code-project-one');

    // Session counts
    expect(groups[0].sessionCount).toBe(2);
    expect(groups[1].sessionCount).toBe(2);

    // lastActive is the max of each group
    expect(groups[0].lastActive).toBe('2026-01-01T12:00:00Z');
    expect(groups[1].lastActive).toBe('2026-01-01T10:00:00Z');

    // displayName is derived from cwd basename
    expect(groups[0].displayName).toBe('project-two');
    expect(groups[1].displayName).toBe('project-one');
  });

  it('returns empty array for empty sessions', () => {
    expect(groupByProject([])).toEqual([]);
  });

  it('handles single session', () => {
    const sessions: ScannedSession[] = [
      makeSession('C--code-solo', 'C:\\code\\solo', 'uuid-solo', '2026-01-01T00:00:00Z'),
    ];
    const groups = groupByProject(sessions);
    expect(groups).toHaveLength(1);
    expect(groups[0].sessionCount).toBe(1);
    expect(groups[0].displayName).toBe('solo');
  });
});
