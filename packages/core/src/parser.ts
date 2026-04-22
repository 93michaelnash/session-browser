/**
 * Result of parsing all JSONL lines from a session file.
 */
export interface ParseResult {
  /** First user message, truncated to 200 chars */
  firstMessage: string;
  /** Last prompt from a last-prompt record, truncated to 200 chars */
  lastPrompt: string;
  /** Last assistant text snippet from file tail, truncated to 300 chars */
  lastAssistantSnippet: string;
  /** ISO timestamp from the first record that has one, or null */
  startedAt: string | null;
  /** CWD from first record that has it, or null */
  cwd: string | null;
  /** Sum of output_tokens across all assistant records, null if none */
  totalOutputTokens: number | null;
}

const MAX_FIRST_MESSAGE = 200;
const MAX_LAST_PROMPT = 200;
const MAX_ASSISTANT_SNIPPET = 300;

/** Max lines scanned from the top for user record / startedAt / cwd */
const SCAN_FIRST_N = 50;
/** Max lines scanned from the bottom for assistant record */
const SCAN_LAST_N = 30;

/**
 * Extracts structured session fields from raw JSONL lines.
 *
 * Why: Session files can be large; we do a single pass over lines to extract
 * all fields, scanning the first N for user/cwd/startedAt and last N for
 * assistant snippet. Token counts require full scan.
 */
export function parseJsonlLines(lines: string[]): ParseResult {
  let firstMessage = '';
  let lastPrompt = '';
  let lastAssistantSnippet = '';
  let startedAt: string | null = null;
  let cwd: string | null = null;
  let totalOutputTokens: number | null = null;

  const parsedLines: unknown[] = [];

  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      parsedLines.push(JSON.parse(line));
    } catch {
      // Skip malformed lines
    }
  }

  // Single forward pass: collect cwd, startedAt, firstMessage, lastPrompt, token sum
  let firstMessageFound = false;
  for (let i = 0; i < parsedLines.length; i++) {
    const obj = parsedLines[i] as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') continue;

    try {
      // Extract cwd from first record that has it
      if (cwd === null && typeof obj['cwd'] === 'string') {
        cwd = obj['cwd'] as string;
      }

      // Extract startedAt from first record with a timestamp
      if (startedAt === null && typeof obj['timestamp'] === 'string') {
        startedAt = obj['timestamp'] as string;
      }

      // Extract firstMessage from first user record (within first SCAN_FIRST_N lines)
      if (!firstMessageFound && obj['type'] === 'user' && i < SCAN_FIRST_N) {
        const msg = obj['message'] as Record<string, unknown> | undefined;
        if (msg) {
          const content = msg['content'];
          if (Array.isArray(content) && content.length > 0) {
            const first = content[0] as Record<string, unknown>;
            if (typeof first['text'] === 'string') {
              firstMessage = (first['text'] as string).slice(0, MAX_FIRST_MESSAGE);
              firstMessageFound = true;
            }
          } else if (typeof content === 'string') {
            firstMessage = (content as string).slice(0, MAX_FIRST_MESSAGE);
            firstMessageFound = true;
          }
        }
      }

      // Extract lastPrompt from last-prompt records (keep last one found)
      if (obj['type'] === 'last-prompt' && typeof obj['lastPrompt'] === 'string') {
        lastPrompt = (obj['lastPrompt'] as string).slice(0, MAX_LAST_PROMPT);
      }

      // Sum output tokens from assistant records
      if (obj['type'] === 'assistant') {
        const msg = obj['message'] as Record<string, unknown> | undefined;
        if (msg) {
          const usage = msg['usage'] as Record<string, unknown> | undefined;
          if (usage && typeof usage['output_tokens'] === 'number') {
            totalOutputTokens = (totalOutputTokens ?? 0) + (usage['output_tokens'] as number);
          }
        }
      }
    } catch {
      // Skip malformed records
    }
  }

  // Backward pass for lastAssistantSnippet (last SCAN_LAST_N lines)
  const tailLines = parsedLines.slice(-SCAN_LAST_N);
  for (let i = tailLines.length - 1; i >= 0; i--) {
    const obj = tailLines[i] as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') continue;
    try {
      if (obj['type'] === 'assistant') {
        const msg = obj['message'] as Record<string, unknown> | undefined;
        if (msg) {
          const content = msg['content'];
          if (Array.isArray(content)) {
            for (const part of content as Record<string, unknown>[]) {
              if (part['type'] === 'text' && typeof part['text'] === 'string') {
                lastAssistantSnippet = (part['text'] as string).slice(0, MAX_ASSISTANT_SNIPPET);
                break;
              }
            }
          }
        }
        if (lastAssistantSnippet) break;
      }
    } catch {
      // Skip malformed records
    }
  }

  return {
    firstMessage,
    lastPrompt,
    lastAssistantSnippet,
    startedAt,
    cwd,
    totalOutputTokens,
  };
}
