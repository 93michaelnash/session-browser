import { useState, useEffect, useCallback } from 'react';
import type { ScannedSession, ProjectGroup } from '../types.js';
import { useSSE } from './useSSE.js';

interface SessionsState {
  sessions: ScannedSession[];
  projects: ProjectGroup[];
  loading: boolean;
  error: string | null;
}

interface UseSessionsResult extends SessionsState {
  refresh: () => void;
}

interface ApiResponse {
  sessions: ScannedSession[];
  projects: ProjectGroup[];
}

/**
 * Fetches session + project data from /api/sessions.
 * Automatically refreshes whenever the server broadcasts a sessions-updated SSE event.
 *
 * Why useCallback for refresh: avoids infinite effect loops when callers
 * pass refresh as a dependency; stable reference is critical here.
 */
export function useSessions(): UseSessionsResult {
  const [state, setState] = useState<SessionsState>({
    sessions: [],
    projects: [],
    loading: true,
    error: null,
  });

  const fetchSessions = useCallback((): void => {
    setState((prev) => ({ ...prev, loading: true, error: null }));

    fetch('/api/sessions')
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Server returned ${res.status}`);
        }
        return res.json() as Promise<ApiResponse>;
      })
      .then((data) => {
        setState({
          sessions: data.sessions,
          projects: data.projects,
          loading: false,
          error: null,
        });
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setState((prev) => ({
          ...prev,
          loading: false,
          error: message,
        }));
      });
  }, []);

  // Initial fetch on mount
  useEffect(() => {
    fetchSessions();
  }, [fetchSessions]);

  // Re-fetch when the server notifies us of changes
  useSSE('/api/events', (type) => {
    if (type === 'sessions-updated') {
      fetchSessions();
    }
  });

  return {
    sessions: state.sessions,
    projects: state.projects,
    loading: state.loading,
    error: state.error,
    refresh: fetchSessions,
  };
}
