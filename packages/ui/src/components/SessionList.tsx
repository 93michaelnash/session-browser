import type { ScannedSession } from '../types.js';
import { formatRelative, formatDuration } from '../utils/time.js';

interface SessionListProps {
  sessions: ScannedSession[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** Truncate text to maxLen chars with ellipsis. */
function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 1) + '…';
}

/**
 * Middle panel: scrollable list of sessions for the selected project.
 * Sessions are expected pre-sorted by lastActive desc from the API.
 *
 * Each row shows:
 *   - firstMessage truncated to 80 chars (primary content)
 *   - lastPrompt hint truncated to 60 chars (secondary, dimmed)
 *   - relative time right-aligned
 *   - duration (if > 0)
 */
export function SessionList({ sessions, selectedId, onSelect }: SessionListProps): JSX.Element {
  if (sessions.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-gray-500 text-sm px-4">
        Select a project
      </div>
    );
  }

  return (
    <div className="flex flex-col overflow-y-auto h-full">
      {sessions.map((session) => {
        const isSelected = session.sessionId === selectedId;
        const duration = session.durationMs > 0
          ? formatDuration(session.durationMs)
          : null;

        return (
          <button
            key={session.sessionId}
            type="button"
            onClick={() => onSelect(session.sessionId)}
            className={[
              'w-full text-left px-4 py-3 border-b border-gray-700 transition-colors',
              'hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-inset',
              isSelected ? 'bg-blue-900 border-l-2 border-l-blue-500' : 'bg-gray-800',
            ].join(' ')}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-gray-100 text-sm font-medium truncate flex-1 min-w-0">
                {truncate(session.firstMessage || '(no message)', 80)}
              </span>
              <span className="flex-shrink-0 text-xs text-gray-500 whitespace-nowrap">
                {formatRelative(session.lastActive)}
              </span>
            </div>
            <div className="flex items-center justify-between mt-1 gap-2">
              <span className="text-xs text-gray-500 truncate flex-1 min-w-0">
                {truncate(session.lastPrompt || '', 60)}
              </span>
              {duration !== null && (
                <span className="flex-shrink-0 text-xs text-gray-600 whitespace-nowrap">
                  {duration}
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
