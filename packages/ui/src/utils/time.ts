/**
 * Time formatting utilities for the session browser UI.
 *
 * Why standalone: avoids re-computing expensive Intl objects in every render;
 * also lets tests import these functions without React overhead.
 */

/**
 * Format a timestamp (ISO string or ms epoch) as a human-readable relative time.
 * Examples: "just now", "5m ago", "2h ago", "3d ago".
 */
export function formatRelative(tsIso: string): string {
  const now = Date.now();
  const then = new Date(tsIso).getTime();
  if (isNaN(then)) return '';
  const diffMs = now - then;
  const diffSecs = Math.floor(diffMs / 1000);
  if (diffSecs < 60) return 'just now';
  const diffMins = Math.floor(diffSecs / 60);
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

/**
 * Format a duration in milliseconds as a compact human-readable string.
 * Examples: "< 1m", "5m", "2h 15m".
 */
export function formatDuration(ms: number): string {
  if (ms <= 0) return '< 1m';
  const totalSecs = Math.floor(ms / 1000);
  const totalMins = Math.floor(totalSecs / 60);
  if (totalMins < 1) return '< 1m';
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}
