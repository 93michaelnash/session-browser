import { describe, it, expect } from 'vitest';
import type { ScannedSession, ProjectGroup, HistoryEntry } from '../src/types.js';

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
