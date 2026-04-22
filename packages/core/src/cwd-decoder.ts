import { basename } from 'node:path';

/**
 * Decodes a Claude-encoded project directory name back to a human-readable path.
 *
 * Why: Claude encodes session directory names by replacing `:\\/` with `-` and
 * stripping the leading `-`. This function reverses that encoding best-effort.
 *
 * Encoding rule (from Claude source): `.replace(/[:\\/]/g, '-').replace(/^-/, '')`
 *
 * Real observed examples:
 *   `C:\Users\micha` → `C--Users-micha`
 *     C + `:→-` + `\→-` + Users + `\→-` + micha = C--Users-micha
 *   `C:\code\session-browser` → `C--code-session-browser`
 *
 * So `C--` = drive letter + colon-dash + backslash-dash.
 * After the `C--` prefix, each `-` is a path separator (was `\`).
 *
 * This is lossy: directory names with actual hyphens become indistinguishable
 * from path separators. Use cwdRaw (encoded) as the stable project key; this
 * decoded value is for display only.
 *
 * Algorithm:
 * - Windows: if starts with `X--` (drive + double-dash): `X:\` + rest with `-` → `\`
 * - Unix: prepend `/` and replace `-` with `/`
 */
export function decodeCwd(encoded: string): string {
  if (!encoded) return encoded;

  // Windows path: starts with drive letter + double dash (C: encoded as C--, then \ as -)
  const windowsDrivePattern = /^([A-Za-z])--/;
  const windowsMatch = windowsDrivePattern.exec(encoded);

  if (windowsMatch) {
    const driveLetter = windowsMatch[1].toUpperCase();
    // After the "X--" prefix, all remaining "-" are path separators (were "\")
    const rest = encoded.slice(windowsMatch[0].length);
    const decodedRest = rest.replace(/-/g, '\\');
    return `${driveLetter}:\\${decodedRest}`;
  }

  // Unix path: no drive letter prefix
  // Replace all "-" with "/" and prepend "/"
  // This is lossy for paths with actual hyphens, but best-effort
  return '/' + encoded.replace(/-/g, '/');
}

/**
 * Returns a short human-readable display name for a decoded CWD.
 * Uses path.basename, falling back to the full path if basename is empty.
 */
export function getDisplayName(cwd: string): string {
  if (!cwd) return cwd;
  const base = basename(cwd);
  return base || cwd;
}
