/**
 * Raw JSONL record types from Claude session files.
 * These are the shapes we encounter when parsing .jsonl files.
 */

export interface ScannedSession {
  /** UUID extracted from the .jsonl filename */
  sessionId: string;
  /** Encoded directory name (e.g. "C--code--my-project") — stable project key */
  cwdRaw: string;
  /** Best-effort decoded working directory (e.g. "C:\code\my-project") */
  cwd: string;
  /** ISO timestamp of first record, or null if not found */
  startedAt: string | null;
  /** ISO timestamp of last activity (from last-prompt record or file mtime) */
  lastActive: string;
  /** First user message, truncated to 200 chars */
  firstMessage: string;
  /** Last prompt text from last-prompt record, truncated to 200 chars */
  lastPrompt: string;
  /** Last assistant text snippet from file tail, truncated to 300 chars */
  lastAssistantSnippet: string;
  /** Duration in milliseconds (lastActive - startedAt), min 0 */
  durationMs: number;
  /** Sum of output_tokens from all assistant records, null if none found */
  totalOutputTokens: number | null;
}

export interface ProjectGroup {
  /** Stable key: encoded directory name */
  key: string;
  /** Human-readable project name (basename of decoded cwd) */
  displayName: string;
  /** Best-effort decoded working directory */
  cwd: string;
  /** Number of sessions in this project */
  sessionCount: number;
  /** ISO timestamp of most recent session activity */
  lastActive: string;
}

export interface HistoryEntry {
  /** Display text for this history entry */
  display: string;
  /** Unix timestamp in milliseconds */
  timestamp: number;
  /** Project path (decoded) */
  project: string;
  /** Session UUID */
  sessionId: string;
}
