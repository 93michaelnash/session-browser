import { useState } from 'react';
import { useSessions } from './hooks/useSessions.js';
import { ProjectList } from './components/ProjectList.js';
import { SessionList } from './components/SessionList.js';
import { SessionDetail } from './components/SessionDetail.js';
import { SearchBar } from './components/SearchBar.js';
import type { ScannedSession, ProjectGroup } from './types.js';

/**
 * Root application component — three-panel session browser.
 *
 * Layout:
 *   [ SearchBar (full-width header) ]
 *   [ ProjectList (260px) | SessionList (flex-1) | SessionDetail (400px) ]
 *
 * State:
 *   selectedProjectKey  — which project the user clicked in the left panel
 *   selectedSessionId   — which session the user clicked in the middle panel
 *   search              — raw search input value
 *
 * When search is active: filteredProjects includes all projects matching the
 * search term AND all projects whose sessions match. The middle panel shows
 * sessions from ALL projects that match (ignores selectedProjectKey).
 */
export function App(): JSX.Element {
  const { sessions, projects, loading, error } = useSessions();

  const [selectedProjectKey, setSelectedProjectKey] = useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const query = search.trim().toLowerCase();
  const isSearching = query.length > 0;

  // Derived: projects visible in left panel
  const filteredProjects: ProjectGroup[] = isSearching
    ? projects.filter(
        (p) =>
          p.displayName.toLowerCase().includes(query) ||
          p.cwd.toLowerCase().includes(query) ||
          sessions.some(
            (s) =>
              s.cwdRaw === p.key &&
              (s.firstMessage.toLowerCase().includes(query) ||
                s.lastPrompt.toLowerCase().includes(query))
          )
      )
    : projects;

  // Derived: sessions visible in middle panel
  const visibleSessions: ScannedSession[] = isSearching
    ? sessions.filter(
        (s) =>
          s.firstMessage.toLowerCase().includes(query) ||
          s.lastPrompt.toLowerCase().includes(query) ||
          s.cwd.toLowerCase().includes(query)
      )
    : selectedProjectKey !== null
    ? sessions.filter((s) => s.cwdRaw === selectedProjectKey)
    : [];

  // Derived: selected session object for right panel
  const selectedSession: ScannedSession | null =
    selectedSessionId !== null
      ? (sessions.find((s) => s.sessionId === selectedSessionId) ?? null)
      : null;

  function handleProjectSelect(key: string): void {
    setSelectedProjectKey(key);
    setSelectedSessionId(null); // reset session selection on project change
  }

  // Show full-page loading spinner only on first load
  if (loading && sessions.length === 0) {
    return (
      <div className="flex h-screen bg-gray-900 text-gray-100 items-center justify-center">
        <div className="text-center">
          <div className="text-2xl font-bold mb-2">Session Browser</div>
          <div className="text-gray-400 text-sm">Loading sessions…</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-gray-900 text-gray-100 overflow-hidden">
      {/* Top header bar */}
      <header className="flex-shrink-0 flex items-center gap-4 px-4 py-2 bg-gray-800 border-b border-gray-700">
        <h1 className="text-lg font-bold text-gray-100 flex-shrink-0">Session Browser</h1>
        <div className="flex-1">
          <SearchBar value={search} onChange={setSearch} />
        </div>
      </header>

      {/* Error banner */}
      {error !== null && (
        <div className="flex-shrink-0 bg-red-900 border-b border-red-700 px-4 py-2 text-sm text-red-200">
          Error loading sessions: {error}
        </div>
      )}

      {/* Three-panel layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left panel — project list */}
        <div className="w-64 flex-shrink-0 border-r border-gray-700 overflow-y-auto">
          <ProjectList
            projects={filteredProjects}
            selectedKey={selectedProjectKey}
            onSelect={handleProjectSelect}
          />
        </div>

        {/* Middle panel — session list */}
        <div className="flex-1 min-w-0 border-r border-gray-700 overflow-y-auto bg-gray-800">
          <SessionList
            sessions={visibleSessions}
            selectedId={selectedSessionId}
            onSelect={setSelectedSessionId}
          />
        </div>

        {/* Right panel — session detail */}
        <div className="w-[400px] flex-shrink-0 overflow-y-auto">
          <SessionDetail session={selectedSession} />
        </div>
      </div>
    </div>
  );
}
