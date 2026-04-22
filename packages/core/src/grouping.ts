import type { ScannedSession, ProjectGroup } from './types.js';
import { decodeCwd, getDisplayName } from './cwd-decoder.js';

/**
 * Groups scanned sessions by project (cwdRaw) and computes aggregate metadata.
 *
 * Why: The UI's left panel shows projects, not individual sessions. This
 * function transforms the flat sessions array into project groups with
 * session counts and recency information.
 *
 * Groups by `cwdRaw` (the stable encoded directory name key). For each group:
 * - `displayName` = basename of decoded cwd
 * - `sessionCount` = number of sessions in the group
 * - `lastActive` = ISO timestamp of the most recently active session
 *
 * Returns groups sorted by lastActive descending (most recently active first).
 */
export function groupByProject(sessions: ScannedSession[]): ProjectGroup[] {
  // Build a map from cwdRaw → sessions in that project
  const map = new Map<string, ScannedSession[]>();

  for (const session of sessions) {
    const key = session.cwdRaw;
    const existing = map.get(key);
    if (existing) {
      existing.push(session);
    } else {
      map.set(key, [session]);
    }
  }

  // Build ProjectGroup for each key
  const groups: ProjectGroup[] = [];

  for (const [key, groupSessions] of map) {
    // lastActive = max of all session lastActive timestamps
    let latestMs = -Infinity;
    let latestIso = groupSessions[0].lastActive;

    for (const s of groupSessions) {
      const ms = Date.parse(s.lastActive);
      if (ms > latestMs) {
        latestMs = ms;
        latestIso = s.lastActive;
      }
    }

    // cwd: prefer an explicit cwd from any session that has one
    // (sessions may have different cwds if the decoder is lossy, but they're
    // all in the same encoded directory — use the first non-empty decoded cwd)
    const cwd = groupSessions.find((s) => s.cwd)?.cwd ?? decodeCwd(key);
    const displayName = getDisplayName(cwd);

    groups.push({
      key,
      displayName,
      cwd,
      sessionCount: groupSessions.length,
      lastActive: latestIso,
    });
  }

  // Sort by lastActive descending
  groups.sort((a, b) => Date.parse(b.lastActive) - Date.parse(a.lastActive));

  return groups;
}
