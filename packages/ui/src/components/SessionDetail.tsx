import { useState } from 'react';
import type { ScannedSession } from '../types.js';
import { formatRelative, formatDuration } from '../utils/time.js';

interface SessionDetailProps {
  session: ScannedSession | null;
}

/**
 * Right panel: detailed view of a single session.
 *
 * Shows firstMessage, lastPrompt, lastAssistantSnippet, metadata,
 * and a resume command with a copy-to-clipboard button.
 *
 * Why 1.5s "Copied!" feedback: gives user confirmation without a modal.
 */
export function SessionDetail({ session }: SessionDetailProps): JSX.Element {
  const [copied, setCopied] = useState(false);

  if (session === null) {
    return (
      <div className="flex items-center justify-center h-full text-gray-500 text-sm">
        Select a session to view details
      </div>
    );
  }

  const resumeCommand = `claude --resume ${session.sessionId}`;

  function handleCopy(): void {
    navigator.clipboard.writeText(resumeCommand).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => {
      // Clipboard API may be unavailable in some environments
    });
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto p-4 gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <code className="text-xs text-gray-400 font-mono break-all">{session.sessionId}</code>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="text-xs text-gray-500">{formatRelative(session.lastActive)}</span>
          {session.durationMs > 0 && (
            <span className="bg-gray-700 text-gray-300 text-xs px-2 py-0.5 rounded-full">
              {formatDuration(session.durationMs)}
            </span>
          )}
        </div>
      </div>

      {/* First message card */}
      {session.firstMessage && (
        <section>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">
            First message
          </h3>
          <div className="bg-gray-800 border border-gray-700 rounded-md p-3 text-sm text-gray-100 whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
            {session.firstMessage}
          </div>
        </section>
      )}

      {/* Last prompt card */}
      {session.lastPrompt && (
        <section>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">
            Last prompt
          </h3>
          <div className="bg-gray-800 border border-gray-700 rounded-md p-3 text-sm text-gray-100 whitespace-pre-wrap break-words max-h-32 overflow-y-auto">
            {session.lastPrompt}
          </div>
        </section>
      )}

      {/* Last assistant response */}
      {session.lastAssistantSnippet && (
        <section>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">
            Last assistant response
          </h3>
          <pre className="bg-gray-800 border border-gray-700 rounded-md p-3 text-xs text-gray-400 italic whitespace-pre-wrap break-words max-h-32 overflow-y-auto font-mono">
            {session.lastAssistantSnippet}
          </pre>
        </section>
      )}

      {/* Metadata */}
      <section className="flex items-center gap-4 text-xs text-gray-500 flex-wrap">
        {session.startedAt && (
          <span>Started: {new Date(session.startedAt).toLocaleString()}</span>
        )}
        {session.totalOutputTokens !== null && session.totalOutputTokens > 0 && (
          <span>{session.totalOutputTokens.toLocaleString()} tokens</span>
        )}
      </section>

      {/* Resume command */}
      <section>
        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">
          Resume command
        </h3>
        <div className="flex items-center gap-2 bg-gray-800 border border-gray-700 rounded-md px-3 py-2">
          <code className="flex-1 text-xs text-green-400 font-mono break-all">
            {resumeCommand}
          </code>
          <button
            type="button"
            onClick={handleCopy}
            className={[
              'flex-shrink-0 text-xs px-2 py-1 rounded transition-colors',
              copied
                ? 'bg-green-700 text-green-100'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600',
            ].join(' ')}
            aria-label="Copy resume command to clipboard"
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      </section>
    </div>
  );
}
