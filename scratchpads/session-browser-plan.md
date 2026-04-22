---
status: completed
created: 2026-04-22T00:00:00Z
author: architect
model: claude-sonnet-4-6
task: Build the standalone session-browser tool
files:
  - package.json
  - tsconfig.base.json
  - packages/core/package.json
  - packages/core/tsconfig.json
  - packages/core/src/types.ts
  - packages/core/src/scanner.ts
  - packages/core/src/history-reader.ts
  - packages/core/src/index.ts
  - packages/core/tests/scanner.test.ts
  - packages/core/tests/history-reader.test.ts
  - packages/server/package.json
  - packages/server/tsconfig.json
  - packages/server/src/api.ts
  - packages/server/src/watcher.ts
  - packages/server/src/index.ts
  - packages/server/tests/api.test.ts
  - packages/ui/package.json
  - packages/ui/vite.config.ts
  - packages/ui/tailwind.config.js
  - packages/ui/postcss.config.js
  - packages/ui/index.html
  - packages/ui/src/main.tsx
  - packages/ui/src/App.tsx
  - packages/ui/src/types.ts
  - packages/ui/src/components/ProjectList.tsx
  - packages/ui/src/components/SessionList.tsx
  - packages/ui/src/components/SessionDetail.tsx
  - packages/ui/src/components/SearchBar.tsx
  - packages/ui/src/hooks/useSessions.ts
  - packages/ui/src/hooks/useSSE.ts
---

## Summary

Build a standalone Node.js CLI + React/Vite/Tailwind web UI called session-browser. It reads Claude Code session JSONL files from `~/.claude/projects/` and `~/.claude/history.jsonl`, then serves a local web app for browsing sessions by project, previewing messages, and copying resume commands.

The tool is a TypeScript monorepo with three packages: `core` (pure scanning/parsing, zero framework deps), `server` (Express HTTP API + SSE + static serving + chokidar file watching), and `ui` (React 18 + Vite + Tailwind, three-panel layout). The CLI entry is `node packages/server/dist/index.js`, starts on port 7856, and opens the browser automatically.

## Context

**JSONL format confirmed by sampling real files:**
- First record is typically `queue-operation` or `system` — may not contain `cwd`/`timestamp`. The old format (from conductor's watcher) has `cwd`+`timestamp` in the first record; the new format does not. Scanner must be robust to both.
- `user` records: `{ type: "user", message: { content: [{ type: "text", text: "..." }] }, timestamp: "ISO" }` — content is an array.
- `assistant` records: `{ type: "assistant", message: { content: [...], usage: { input_tokens, output_tokens } }, timestamp: "ISO" }` — tail of file.
- `last-prompt` record: `{ type: "last-prompt", lastPrompt: "...", sessionId: "..." }` — always at file tail.
- `history.jsonl`: `{ display: "...", timestamp: <ms epoch number>, project: "C:\\path", sessionId: "uuid" }` — note `timestamp` is a number (ms), not ISO string.

**Key algorithmic pattern from `conductor/packages/app/src/session-watchers/claude-jsonl-watcher.ts`:**
- `scan()` iterates `~/.claude/projects/` subdirs, collects all `.jsonl` files with `stat()` for mtime, sorts newest-first, caps at `MAX_SCAN_RESULTS`.
- For each file: reads full content, splits on `\n`, parses lines, scans first N lines for user record (preview), reads tail for `last-prompt`.
- The cwd is encoded as directory name with `[:\\/]` replaced by `-` and leading `-` stripped. To decode back: reverse by replacing `-` with path separators contextually. Use `path.basename(cwdDir).replace(/-/g, '/')` heuristic, but keep raw encoded form as the project key.

**Monorepo pattern from conductor:**
- Root `package.json` with `"workspaces": ["packages/*"]`.
- `tsconfig.base.json` at root with `strict: true`, `module: NodeNext`, `moduleResolution: NodeNext`.
- Each package has its own `tsconfig.json` extending base, with `outDir: ./dist`, `rootDir: ./src`.
- Build order: `core` first, then `server` (depends on core), then `ui` (independent Vite build).
- Test runner: Vitest across all packages.

**No existing `features/` spec** — this is a new standalone project, no BDD spec needed per the task description.

## Steps

### Step 1/17: Root monorepo scaffold
  Test: N/A — pure configuration files, no logic to test
  Expected fail: N/A
  Files: `package.json`, `tsconfig.base.json`
  Implement:
  - Root `package.json`: name `session-browser`, private, `"workspaces": ["packages/*"]`, scripts: `build:ordered` (build core then server then ui), `type-check` (workspaces), `test:unit` (workspaces), `dev` (start server in watch mode).
  - Root `tsconfig.base.json`: `strict: true`, `target: ES2022`, `module: NodeNext`, `moduleResolution: NodeNext`, `declaration: true`, `sourceMap: true`.
  - Install root devDeps: `typescript`, `vitest`, `@types/node`, `concurrently`.
  Expected pass: `npm install` succeeds; `ls packages/` shows three dirs after package setup in later steps.

### Step 2/17: packages/core scaffold + types
  Test: `packages/core/tests/scanner.test.ts` — "types are importable"
  Expected fail: `Cannot find module '@session-browser/core'`
  Files: `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/src/types.ts`, `packages/core/src/index.ts`
  Implement:
  - `packages/core/package.json`: name `@session-browser/core`, `"type": "module"`, exports pointing to `./dist/index.js`, devDeps: `typescript`, `vitest`, `@types/node`.
  - `packages/core/tsconfig.json`: extends root base, `outDir: ./dist`, `rootDir: ./src`, `composite: true`.
  - `packages/core/src/types.ts`: export interfaces `SessionRecord`, `ScannedSession`, `ProjectGroup`, `HistoryEntry`. `ScannedSession` fields: `sessionId: string`, `cwdRaw: string` (encoded dir name), `cwd: string` (decoded best-effort), `startedAt: string | null`, `lastActive: string`, `firstMessage: string`, `lastPrompt: string`, `lastAssistantSnippet: string`, `durationMs: number`, `totalOutputTokens: number | null`. `ProjectGroup`: `{ key: string; displayName: string; cwd: string; sessionCount: number; lastActive: string }`. `HistoryEntry`: `{ display: string; timestamp: number; project: string; sessionId: string }`.
  - `packages/core/src/index.ts`: barrel export of everything from `./types.js`, `./scanner.js`, `./history-reader.js`.
  - Write a minimal test that imports `ScannedSession` type and asserts `true` (smoke import test).
  Expected pass: 1 test passes after `npm run build -w @session-browser/core`.

### Step 3/17: JSONL tail reader utility
  Test: `packages/core/tests/scanner.test.ts` — "readTail extracts last N lines from a file"
  Expected fail: `readTail is not a function`
  Files: `packages/core/src/tail-reader.ts`, `packages/core/src/index.ts`
  Implement:
  - `packages/core/src/tail-reader.ts`: export `async function readTail(filePath: string, maxBytes: number): Promise<string[]>` — opens file with `fs.open`, seeks to `max(0, fileSize - maxBytes)`, reads to end, splits on `\n`, filters non-empty. Use `fs/promises` `open`/`read`/`stat`. Default `maxBytes = 8192`.
  - Export `readTail` from `index.ts`.
  Expected pass: test creates a temp file with 10 lines, calls `readTail` with small maxBytes, asserts it returns only the tail lines.

### Step 4/17: JSONL line parser + session field extractor
  Test: `packages/core/tests/scanner.test.ts` — "parseJsonlLines extracts firstMessage, lastPrompt, lastAssistantSnippet"
  Expected fail: `parseJsonlLines is not a function`
  Files: `packages/core/src/parser.ts`, `packages/core/src/index.ts`
  Implement:
  - `packages/core/src/parser.ts`: export `interface ParseResult { firstMessage: string; lastPrompt: string; lastAssistantSnippet: string; startedAt: string | null; cwd: string | null; totalOutputTokens: number | null }`.
  - Export `function parseJsonlLines(lines: string[]): ParseResult` — iterates all lines, parses each as JSON, extracts:
    - `cwd`: from first record that has `typeof obj.cwd === 'string'`.
    - `startedAt`: from first record with a string `timestamp`.
    - `firstMessage`: scan first 50 lines for `type === 'user'`, extract `message.content[0].text` (if array) or `message.content` (if string), truncate to 200 chars.
    - `lastAssistantSnippet`: scan LAST 30 lines backwards for `type === 'assistant'`, extract last assistant text content, truncate to 300 chars.
    - `lastPrompt`: find last line with `type === 'last-prompt'`, extract `lastPrompt` field, truncate to 200 chars.
    - `totalOutputTokens`: sum `message.usage.output_tokens` across ALL assistant records (nullable — returns `null` if no assistant records found).
  - All field extractions wrapped in try/catch; missing fields return empty string / null.
  - Export `parseJsonlLines` from `index.ts`.
  Expected pass: test with synthetic JSONL string covering all record types; asserts correct extraction of all fields.

### Step 5/17: CWD decoder utility
  Test: `packages/core/tests/scanner.test.ts` — "decodeCwd converts encoded dir name to readable path"
  Expected fail: `decodeCwd is not a function`
  Files: `packages/core/src/cwd-decoder.ts`, `packages/core/src/index.ts`
  Implement:
  - `packages/core/src/cwd-decoder.ts`: export `function decodeCwd(encoded: string): string` — reverses the Claude encoding (`[:\\/]` → `-`, strip leading `-`). Heuristic: if the encoded string starts with a capital letter followed by `--` (Windows drive like `C--code`), replace first `--` with `:\\` then remaining `--` with `\\`. On non-Windows patterns replace `-` separators with `/`. Keep the logic simple and best-effort. Also export `function getDisplayName(cwd: string): string` — returns `path.basename(cwd)` or the full decoded path if basename is empty.
  - Export from `index.ts`.
  Expected pass: test asserts `decodeCwd("C--code--session-browser")` returns `"C:\\code\\session-browser"` and `decodeCwd("C--Users-micha")` returns `"C:\\Users\\micha"`.

### Step 6/17: Core scanner — full session scan
  Test: `packages/core/tests/scanner.test.ts` — "scanSessions returns sorted sessions from a temp directory"
  Expected fail: `scanSessions is not a function`
  Files: `packages/core/src/scanner.ts`, `packages/core/src/index.ts`
  Implement:
  - `packages/core/src/scanner.ts`: export `async function scanSessions(claudeProjectsDir: string, opts?: { maxResults?: number }): Promise<ScannedSession[]>`.
  - Algorithm (adapted from conductor's `scan()`):
    1. `readdir(claudeProjectsDir)` to get encoded cwd dirs; catch ENOENT → return `[]`.
    2. For each dir, `readdir(cwdDirPath)`, filter `.jsonl` files, `stat()` each for `mtime`.
    3. Collect all `{ filePath, mtime }` entries, sort by `mtime` descending, cap at `maxResults` (default 500).
    4. For each file: read full content with `readFile(filePath, 'utf8')`, split on `\n`, filter non-empty, call `parseJsonlLines(lines)`.
    5. `lastActive`: use `last-prompt` record if found, else file `mtime` as ISO string.
    6. `durationMs`: `Date.parse(lastActive) - Date.parse(startedAt ?? lastActive)`, min 0.
    7. Build `ScannedSession` from all extracted fields. `cwdRaw` = encoded dir name. `cwd` = `decodeCwd(cwdRaw)` unless parse found explicit `cwd` field.
    8. Skip files where `parseJsonlLines` throws (malformed) — catch per-file.
  - Export from `index.ts`.
  Expected pass: test creates temp dir with 2 fake JSONL files in 2 subdirs, calls `scanSessions`, asserts it returns 2 sessions sorted by mtime desc with correct `firstMessage` values.

### Step 7/17: History reader
  Test: `packages/core/tests/history-reader.test.ts` — "readHistory returns parsed HistoryEntry array"
  Expected fail: `readHistory is not a function`
  Files: `packages/core/src/history-reader.ts`, `packages/core/src/index.ts`
  Implement:
  - `packages/core/src/history-reader.ts`: export `async function readHistory(historyPath: string): Promise<HistoryEntry[]>`.
  - Read file line by line (use `readline` createInterface or split on `\n`), parse each line as `HistoryEntry` (`{ display, timestamp, project, sessionId }`), skip malformed lines. Return array sorted by `timestamp` descending. Catch ENOENT → return `[]`.
  - Export `indexBySessionId(entries: HistoryEntry[]): Map<string, HistoryEntry>` — convenience lookup.
  - Export from `index.ts`.
  Expected pass: test with 3 synthetic history lines; asserts `readHistory` returns them sorted newest-first with correct `timestamp` numbers.

### Step 8/17: Project grouping utility
  Test: `packages/core/tests/scanner.test.ts` — "groupByProject groups sessions and computes lastActive correctly"
  Expected fail: `groupByProject is not a function`
  Files: `packages/core/src/grouping.ts`, `packages/core/src/index.ts`
  Implement:
  - `packages/core/src/grouping.ts`: export `function groupByProject(sessions: ScannedSession[]): ProjectGroup[]`.
  - Groups sessions by `cwdRaw` (encoded dir name as stable key). For each group: `displayName = getDisplayName(cwd)`, `sessionCount = sessions.length`, `lastActive = max(session.lastActive)`. Sorts groups by `lastActive` descending. Returns `ProjectGroup[]`.
  - Export from `index.ts`.
  Expected pass: test with 4 sessions across 2 projects; asserts 2 groups returned, ordered correctly, with correct session counts.

### Step 9/17: packages/server scaffold + API routes
  Test: `packages/server/tests/api.test.ts` — "GET /api/sessions returns sessions array"
  Expected fail: `Cannot find module '@session-browser/server'` then after scaffold: `connect ECONNREFUSED`
  Files: `packages/server/package.json`, `packages/server/tsconfig.json`, `packages/server/src/api.ts`
  Implement:
  - `packages/server/package.json`: name `@session-browser/server`, `"type": "module"`, deps: `express`, `chokidar`, `open`; devDeps: `typescript`, `vitest`, `@types/node`, `@types/express`; dep on `@session-browser/core`.
  - `packages/server/tsconfig.json`: extends root base, `outDir: ./dist`, `rootDir: ./src`.
  - `packages/server/src/api.ts`: export `function createApp(opts: { claudeDir: string; uiDistPath: string }): express.Application`.
    - `GET /api/sessions` — calls `scanSessions(claudeDir)`, returns `{ sessions: ScannedSession[], projects: ProjectGroup[] }`. On error returns 500.
    - `GET /api/history` — calls `readHistory(path.join(claudeDir, 'history.jsonl'))`, returns `{ history: HistoryEntry[] }`.
    - `GET /api/sessions/:sessionId` — filters sessions by `sessionId`, returns 404 if not found, else full `ScannedSession`.
    - `GET /api/events` — SSE endpoint. Sets `Content-Type: text/event-stream`, `Cache-Control: no-cache`. Stores response in a registry. Sends `data: {"type":"connected"}\n\n` immediately. On client disconnect, removes from registry.
    - Static file serving: `express.static(uiDistPath)` for all non-API routes; fallback to `index.html` for SPA routing.
  - Test creates the app with a temp `claudeDir`, populates it with a fake session file, starts server on random port, hits `GET /api/sessions`, asserts response shape.
  Expected pass: 1 API test passes.

### Step 10/17: File watcher + SSE broadcast
  Test: `packages/server/tests/api.test.ts` — "SSE sends sessions-updated event when JSONL file changes"
  Expected fail: SSE test times out with no event received
  Files: `packages/server/src/watcher.ts`, `packages/server/src/api.ts` (update SSE registry)
  Implement:
  - `packages/server/src/watcher.ts`: export `class FileWatcher`. Constructor takes `claudeDir: string` and `onUpdate: () => void`. Uses `chokidar.watch(path.join(claudeDir, 'projects'), { depth: 2, ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 } })`. On `add`/`change` events for `*.jsonl` files, calls `onUpdate` (debounced 500ms to avoid flooding on rapid writes). Export `dispose(): void` to close watcher.
  - Update `api.ts`: add `startWatcher(claudeDir: string): void` on the app that creates a `FileWatcher` and on update broadcasts `data: {"type":"sessions-updated"}\n\n` to all connected SSE clients. Track SSE clients in a `Set<express.Response>`.
  - Test: starts server, connects SSE client via `http.get`, writes a new `.jsonl` file into the temp dir, awaits SSE event within 3s.
  Expected pass: SSE test receives `sessions-updated` event within 3 seconds.

### Step 11/17: Server entry point (CLI)
  Test: N/A — integration wiring, covered by smoke test in later step. Manual: `node packages/server/dist/index.js --no-open` exits cleanly.
  Expected fail: N/A
  Files: `packages/server/src/index.ts`
  Implement:
  - `packages/server/src/index.ts`: parse `--port` (default 7856), `--no-open` flag from `process.argv`. Resolve `claudeDir = path.join(os.homedir(), '.claude')`. Resolve `uiDistPath = path.join(import.meta.dirname, '../../ui/dist')`. Create app with `createApp({ claudeDir, uiDistPath })`. Call `app.startWatcher(claudeDir)`. `server.listen(port, () => { console.log('Session Browser running at http://localhost:${port}'); if (!noOpen) open('http://localhost:${port}'); })`. Handle `SIGINT`/`SIGTERM` to close watcher and exit.
  Expected pass: `npm run build:ordered` completes without errors; `node packages/server/dist/index.js --no-open` starts and logs the URL.

### Step 12/17: packages/ui scaffold + Vite/Tailwind config
  Test: N/A — build config only. Verified by `npm run build -w @session-browser/ui` succeeding.
  Expected fail: N/A
  Files: `packages/ui/package.json`, `packages/ui/vite.config.ts`, `packages/ui/tailwind.config.js`, `packages/ui/postcss.config.js`, `packages/ui/index.html`, `packages/ui/src/main.tsx`, `packages/ui/src/types.ts`
  Implement:
  - `packages/ui/package.json`: name `@session-browser/ui`, no `"type"` (Vite handles ESM), deps: `react`, `react-dom`; devDeps: `vite`, `@vitejs/plugin-react`, `tailwindcss`, `postcss`, `autoprefixer`, `typescript`, `@types/react`, `@types/react-dom`. Scripts: `build` → `vite build`, `dev` → `vite --port 5173`.
  - `packages/ui/vite.config.ts`: `defineConfig({ plugins: [react()], build: { outDir: 'dist', emptyOutDir: true }, server: { proxy: { '/api': 'http://localhost:7856' } } })`.
  - `packages/ui/tailwind.config.js`: content glob `./src/**/*.{ts,tsx}`, theme extend empty.
  - `packages/ui/postcss.config.js`: tailwindcss + autoprefixer plugins.
  - `packages/ui/index.html`: minimal HTML shell with `<div id="root"></div>` and `<script type="module" src="/src/main.tsx"></script>`.
  - `packages/ui/src/types.ts`: re-export or mirror `ScannedSession`, `ProjectGroup` as plain interfaces (no dep on core package — avoid cross-package coupling in UI).
  - `packages/ui/src/main.tsx`: `ReactDOM.createRoot(document.getElementById('root')!).render(<App />)`.
  Expected pass: `npm run build -w @session-browser/ui` produces `packages/ui/dist/index.html`.

### Step 13/17: Data fetching hooks
  Test: `packages/ui/src/hooks/useSessions.test.tsx` — "useSessions fetches and returns sessions and projects"
  Expected fail: `useSessions is not a function`
  Files: `packages/ui/src/hooks/useSessions.ts`, `packages/ui/src/hooks/useSSE.ts`
  Implement:
  - `packages/ui/src/hooks/useSessions.ts`: export `function useSessions(): { sessions: ScannedSession[]; projects: ProjectGroup[]; loading: boolean; error: string | null; refresh: () => void }`. Uses `useState` + `useEffect` to fetch `/api/sessions`. Exposes `refresh` callback. On SSE `sessions-updated` event, calls `refresh`.
  - `packages/ui/src/hooks/useSSE.ts`: export `function useSSE(url: string, onEvent: (type: string) => void): void`. Opens `EventSource(url)`, calls `onEvent` on any message, cleans up on unmount.
  - Test uses `vitest` with `jsdom` environment, mocks `fetch` to return a stub response, asserts `sessions` is populated after render.
  Expected pass: 1 hook test passes.

### Step 14/17: ProjectList component
  Test: `packages/ui/src/components/ProjectList.test.tsx` — "ProjectList renders project names and session count badges"
  Expected fail: `Cannot find module './ProjectList'`
  Files: `packages/ui/src/components/ProjectList.tsx`
  Implement:
  - Props: `{ projects: ProjectGroup[]; selectedKey: string | null; onSelect: (key: string) => void }`.
  - Renders a scrollable left panel. Each project row: `displayName` in bold, session count badge (number in a small rounded pill), relative time of `lastActive` (use `Intl.RelativeTimeFormat` or simple "Xd ago" helper). Highlights selected row with `bg-blue-100` or similar Tailwind class.
  - Empty state: "No projects found" placeholder.
  - All classes via Tailwind only — no inline styles.
  - Test renders with 2 mock projects, asserts both names appear, badge shows correct count, click fires `onSelect` with correct key.
  Expected pass: 2 assertions pass in component test.

### Step 15/17: SessionList component
  Test: `packages/ui/src/components/SessionList.test.tsx` — "SessionList renders session firstMessage and relative time"
  Expected fail: `Cannot find module './SessionList'`
  Files: `packages/ui/src/components/SessionList.tsx`
  Implement:
  - Props: `{ sessions: ScannedSession[]; selectedId: string | null; onSelect: (id: string) => void }`.
  - Renders middle panel. Each session row: `firstMessage` truncated to 80 chars (with ellipsis), `lastPrompt` hint in smaller gray text (max 60 chars), relative time of `lastActive`, duration formatted as `Xm Ys` (if `durationMs > 0`). Highlights selected.
  - Empty state: "Select a project" if sessions is empty.
  - Test renders 2 sessions, asserts first messages appear, click fires `onSelect`.
  Expected pass: 2 assertions pass.

### Step 16/17: SessionDetail component + SearchBar
  Test: `packages/ui/src/components/SessionDetail.test.tsx` — "SessionDetail shows resume command and copy button"
  Expected fail: `Cannot find module './SessionDetail'`
  Files: `packages/ui/src/components/SessionDetail.tsx`, `packages/ui/src/components/SearchBar.tsx`
  Implement:
  - `SessionDetail.tsx` props: `{ session: ScannedSession | null }`.
  - When `session` is null: render centered "Select a session" placeholder.
  - When session present: render a card with sections:
    - "First message" — full `firstMessage` in monospace block.
    - "Last prompt" — `lastPrompt` text.
    - "Last assistant response" — `lastAssistantSnippet` in a pre/code block.
    - Metadata row: duration (formatted), tokens (if not null), `startedAt` date.
    - Resume command: `claude --resume <sessionId>` in a code block with a "Copy" button. On click: `navigator.clipboard.writeText(command)`, button changes to "Copied!" for 1.5s then reverts.
  - `SearchBar.tsx` props: `{ value: string; onChange: (v: string) => void }`. Simple `<input>` with Tailwind styling, placeholder "Search projects and sessions…". Debounce not required — parent handles it.
  - Test renders `SessionDetail` with a mock session, asserts resume command text contains the session UUID, asserts "Copy" button exists.
  Expected pass: 1 assertion passes.

### Step 17/17: App.tsx — wire all components together
  Test: `packages/ui/src/App.test.tsx` — "App renders three-panel layout and project list loads"
  Expected fail: `App renders` test fails with missing data
  Files: `packages/ui/src/App.tsx`
  Implement:
  - `App.tsx`: top-level component. State: `selectedProjectKey: string | null`, `selectedSessionId: string | null`, `search: string`.
  - Uses `useSessions()` hook. Derived state:
    - `filteredProjects`: filter `projects` by search term (case-insensitive match on `displayName` or `cwd`).
    - `projectSessions`: `sessions` filtered by `selectedProjectKey`, further filtered by search on `firstMessage`+`lastPrompt`.
    - `selectedSession`: find in `sessions` by `selectedSessionId`.
  - Layout: `flex h-screen` container. Left panel 260px fixed (`w-64`), middle panel flex-1 (min-w 0), right panel 400px fixed (`w-[400px]`). All panels independently scrollable (`overflow-y-auto`).
  - `SearchBar` pinned at top above the three panels (full width header bar).
  - Passes correct props to `ProjectList`, `SessionList`, `SessionDetail`.
  - Shows global loading spinner (centered) when `loading === true` and no sessions yet.
  - Shows error banner when `error !== null`.
  - When `selectedProjectKey` changes, reset `selectedSessionId` to null.
  - Test mocks `useSessions` to return 1 project + 2 sessions; asserts project name appears in the DOM.
  Expected pass: 1 App test passes; `npm run build -w @session-browser/ui` succeeds.

## Validation

After all steps are complete, run in order:

```bash
# 1. Build all packages in dependency order
npm run build:ordered

# 2. Type-check all packages
npm run type-check --workspaces --if-present

# 3. Run all unit tests
npm run test:unit --workspaces --if-present

# 4. Smoke test: start server, verify it starts and serves
node packages/server/dist/index.js --no-open &
sleep 2
curl -s http://localhost:7856/api/sessions | node -e "process.stdin.resume();process.stdin.on('data',d=>{ const j=JSON.parse(d); console.assert(Array.isArray(j.sessions)); console.assert(Array.isArray(j.projects)); console.log('API OK'); })"
kill %1
```

## Risks

1. **JSONL format variability** — Real files confirmed that the first record is often `queue-operation` (not `user`/`system` with `cwd`+`timestamp`). The parser must not assume a specific first record type. Mitigation: `parseJsonlLines` scans ALL lines for each field type.
2. **CWD decoding ambiguity** — The encoding (`[:\\/]` → `-`) is lossy on paths with actual hyphens (e.g. `C--code--session-browser` is ambiguous: could be `C:\code\session-browser` or `C:\code-session-browser`). Mitigation: use the encoded key as the stable `ProjectGroup.key`; decoded `cwd` is best-effort for display only. If the JSONL file has an explicit `cwd` field, always prefer that.
3. **Large files** — Sessions with thousands of exchanges may be slow to read fully. The tail reader uses byte-offset seeking for `lastAssistantSnippet`. For `totalOutputTokens`, reading the full file is required — mark as `null` if file exceeds 10MB to avoid hanging.
4. **Windows path separators** — `path.join` must be used everywhere. `import.meta.dirname` (Node 21+) or `fileURLToPath(new URL('.', import.meta.url))` for ESM `__dirname` equivalent. Verify server entry uses the correct pattern.
5. **SSE connection leak on abrupt browser close** — Store SSE response in a `Set`, listen on `req.on('close', ...)` to remove it. Already noted in step 10.
6. **chokidar on Windows** — May miss events or deliver duplicates. The 500ms debounce in `FileWatcher` mitigates duplicate events. The `awaitWriteFinish` option prevents reading partial files.
7. **Vite dev proxy vs production** — In dev (`vite dev`), `/api` proxies to `:7856`. In production, Express serves both API and static files. This is handled correctly by `vite.config.ts` proxy config and `express.static` in `api.ts`.

## Out of Scope

- Authentication or access control
- Pagination (cap at 500 sessions is acceptable for a local tool)
- Session content full rendering (no Markdown rendering of messages beyond plain text snippets)
- Editing or deleting sessions
- Mobile/responsive layout (desktop 3-panel only)
- Dark mode
- Deployment or Docker packaging
- E2E Playwright tests (unit tests + manual smoke test are sufficient)
- Windows installer / packaged binary
- The `totalOutputTokens` field for files over 10MB (returns null)
