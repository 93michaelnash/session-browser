/**
 * Tests for useSessions hook.
 *
 * Strategy: mock fetch globally, render hook via renderHook from
 * @testing-library/react, assert that sessions are populated after
 * the fetch resolves.
 *
 * useSSE opens an EventSource which doesn't exist in jsdom — we mock it
 * to be a no-op so it doesn't throw.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ScannedSession, ProjectGroup } from '../../types.js';
import { useSessions } from '../useSessions.js';

// ---------- fixtures ----------

const mockSession: ScannedSession = {
  sessionId: 'aaaa-1111',
  cwdRaw: 'C--code--my-project',
  cwd: 'C:\\code\\my-project',
  startedAt: '2026-01-01T00:00:00Z',
  lastActive: '2026-01-01T01:00:00Z',
  firstMessage: 'Hello world',
  lastPrompt: 'Fix the bug',
  lastAssistantSnippet: 'Sure, I fixed it.',
  durationMs: 3600000,
  totalOutputTokens: 500,
};

const mockProject: ProjectGroup = {
  key: 'C--code--my-project',
  displayName: 'my-project',
  cwd: 'C:\\code\\my-project',
  sessionCount: 1,
  lastActive: '2026-01-01T01:00:00Z',
};

const apiResponse = {
  sessions: [mockSession],
  projects: [mockProject],
};

// ---------- setup ----------

beforeEach(() => {
  // Mock EventSource so useSSE doesn't throw in jsdom
  const MockEventSource = vi.fn(() => ({
    onmessage: null as ((e: MessageEvent) => void) | null,
    onerror: null as ((e: Event) => void) | null,
    close: vi.fn(),
  }));
  vi.stubGlobal('EventSource', MockEventSource);

  // Mock fetch to return our fixture data
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(apiResponse),
      })
    )
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------- tests ----------

describe('useSessions', () => {
  it('fetches and returns sessions and projects', async () => {
    const { result } = renderHook(() => useSessions());

    // Initially loading
    expect(result.current.loading).toBe(true);

    // After fetch resolves
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.sessions).toHaveLength(1);
    expect(result.current.sessions[0].sessionId).toBe('aaaa-1111');
    expect(result.current.projects).toHaveLength(1);
    expect(result.current.projects[0].displayName).toBe('my-project');
    expect(result.current.error).toBeNull();
  });

  it('exposes a refresh function', async () => {
    const { result } = renderHook(() => useSessions());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(typeof result.current.refresh).toBe('function');
  });

  it('sets error when fetch fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('Network error')))
    );

    const { result } = renderHook(() => useSessions());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toBe('Network error');
    expect(result.current.sessions).toHaveLength(0);
  });
});
