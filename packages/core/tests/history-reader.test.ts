import { describe, it, expect, afterEach } from 'vitest';
import { writeFile, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readHistory, indexBySessionId } from '../src/history-reader.js';

describe('readHistory', () => {
  const testDir = join(tmpdir(), `session-browser-history-test-${Date.now()}`);

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  it('returns parsed HistoryEntry array sorted newest-first', async () => {
    await mkdir(testDir, { recursive: true });
    const historyPath = join(testDir, 'history.jsonl');

    const lines = [
      JSON.stringify({ display: 'First prompt', timestamp: 1700000000000, project: 'C:\\code\\proj', sessionId: 'uuid-1' }),
      JSON.stringify({ display: 'Second prompt', timestamp: 1700000002000, project: 'C:\\code\\proj', sessionId: 'uuid-2' }),
      JSON.stringify({ display: 'Third prompt', timestamp: 1700000001000, project: 'C:\\code\\proj', sessionId: 'uuid-3' }),
    ];
    await writeFile(historyPath, lines.join('\n') + '\n', 'utf8');

    const entries = await readHistory(historyPath);

    expect(entries).toHaveLength(3);
    // Sorted newest-first by timestamp
    expect(entries[0].sessionId).toBe('uuid-2'); // timestamp 1700000002000
    expect(entries[1].sessionId).toBe('uuid-3'); // timestamp 1700000001000
    expect(entries[2].sessionId).toBe('uuid-1'); // timestamp 1700000000000
  });

  it('returns correct field values', async () => {
    await mkdir(testDir, { recursive: true });
    const historyPath = join(testDir, 'history.jsonl');

    const line = JSON.stringify({
      display: 'How do I use generics?',
      timestamp: 1700000000000,
      project: 'C:\\code\\my-project',
      sessionId: 'abc-123',
    });
    await writeFile(historyPath, line + '\n', 'utf8');

    const entries = await readHistory(historyPath);
    expect(entries).toHaveLength(1);
    expect(entries[0].display).toBe('How do I use generics?');
    expect(entries[0].timestamp).toBe(1700000000000);
    expect(entries[0].project).toBe('C:\\code\\my-project');
    expect(entries[0].sessionId).toBe('abc-123');
  });

  it('returns empty array when file does not exist', async () => {
    const result = await readHistory(join(testDir, 'nonexistent.jsonl'));
    expect(result).toEqual([]);
  });

  it('skips malformed lines', async () => {
    await mkdir(testDir, { recursive: true });
    const historyPath = join(testDir, 'history.jsonl');

    const lines = [
      'not valid json',
      '{"incomplete": true}',
      JSON.stringify({ display: 'Valid entry', timestamp: 1700000000000, project: 'C:\\proj', sessionId: 'uuid-ok' }),
    ];
    await writeFile(historyPath, lines.join('\n') + '\n', 'utf8');

    const entries = await readHistory(historyPath);
    expect(entries).toHaveLength(1);
    expect(entries[0].sessionId).toBe('uuid-ok');
  });

  it('handles empty file', async () => {
    await mkdir(testDir, { recursive: true });
    const historyPath = join(testDir, 'history.jsonl');
    await writeFile(historyPath, '', 'utf8');

    const entries = await readHistory(historyPath);
    expect(entries).toEqual([]);
  });
});

describe('indexBySessionId', () => {
  it('builds a lookup map from entries', () => {
    const entries = [
      { display: 'First', timestamp: 2000, project: 'proj', sessionId: 'uuid-1' },
      { display: 'Second', timestamp: 1000, project: 'proj', sessionId: 'uuid-2' },
      { display: 'Duplicate (older)', timestamp: 500, project: 'proj', sessionId: 'uuid-1' },
    ];

    const map = indexBySessionId(entries);

    expect(map.size).toBe(2);
    expect(map.get('uuid-1')?.display).toBe('First'); // First entry wins (most recent)
    expect(map.get('uuid-2')?.display).toBe('Second');
    expect(map.has('nonexistent')).toBe(false);
  });
});
