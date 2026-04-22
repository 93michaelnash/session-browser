---
task: Build the standalone session-browser tool
run_slug: build-the-standalone-session-browser-tool
status: planning
pipeline_stages: [DISPATCH, PLAN, BUILD, CODE_QUALITY, TEST, REVIEW, PR_READY]
current_stage: PLAN
---

## Context

New standalone project at C:/code/session-browser.

Stack: TypeScript monorepo
- packages/core — zero framework deps, JSONL scanner, last-prompt extractor, history-index reader, token extractor
- packages/server — Express + SSE, serves core data + static UI
- packages/ui — React + Vite + Tailwind

Adapted from conductor's ClaudeJsonlWatcher.scan() pattern (C:/code/conductor/packages/app/src/session-watchers/claude-jsonl-watcher.ts).

Key data sources:
- ~/.claude/projects/<slug>/*.jsonl — per-session conversation files
- ~/.claude/history.jsonl — global prompt index (sessionId, project, timestamp, display text)

Per-session data to extract:
- externalSessionId (UUID from filename)
- cwd / project path (from first JSONL record or directory name)
- startedAt (from first record timestamp or file mtime)
- lastActive (file mtime or last-prompt record timestamp)
- firstMessage (first user-type record, up to 200 chars)
- lastPrompt (from last-prompt type record at file tail)
- lastAssistantSnippet (last assistant text from file tail, up to 300 chars)
- durationMs (lastActive - startedAt)
- tokenCount (sum of usage.output_tokens from assistant records, if present)

UI layout:
- Left panel: project list (grouped by cwd basename)
- Middle panel: session list for selected project (sorted by lastActive desc)
- Right panel: session detail — firstMessage, lastPrompt, lastAssistantSnippet, duration, tokens, resume command

Resume command: claude --resume <uuid>

## Plan

Plan file: scratchpads/session-browser-plan.md
Status: draft
Steps: 17

### Step 1/17: Root monorepo scaffold
  Test: N/A — pure configuration files, no logic to test; npm install has no unit test gate at this stage
  Expected fail: N/A
  Files: package.json, tsconfig.base.json
  Implement: Root package.json with npm workspaces ["packages/*"], build:ordered script (core then server then ui), type-check and test:unit scripts. tsconfig.base.json with strict:true, target:ES2022, module:NodeNext, moduleResolution:NodeNext. Install root devDeps: typescript, vitest, @types/node, concurrently.
  Expected pass: npm install succeeds with workspace linking intact.

### Step 2/17: packages/core scaffold + types
  Test: packages/core/tests/scanner.test.ts — "types are importable"
  Expected fail: Cannot find module '@session-browser/core'
  Files: packages/core/package.json, packages/core/tsconfig.json, packages/core/src/types.ts, packages/core/src/index.ts
  Implement: core package with ScannedSession, ProjectGroup, HistoryEntry interfaces. Barrel index. Smoke import test.
  Expected pass: 1 test passes after build.

### Step 3/17: JSONL tail reader utility
  Test: packages/core/tests/scanner.test.ts — "readTail extracts last N lines from a file"
  Expected fail: readTail is not a function
  Files: packages/core/src/tail-reader.ts, packages/core/src/index.ts
  Implement: readTail(filePath, maxBytes) opens file, seeks to max(0, size-maxBytes), reads to end, splits on newline. Default maxBytes=8192.
  Expected pass: temp file test returns only tail lines.

### Step 4/17: JSONL line parser + session field extractor
  Test: packages/core/tests/scanner.test.ts — "parseJsonlLines extracts firstMessage, lastPrompt, lastAssistantSnippet"
  Expected fail: parseJsonlLines is not a function
  Files: packages/core/src/parser.ts, packages/core/src/index.ts
  Implement: parseJsonlLines(lines) scans all lines for cwd, startedAt, firstMessage (first user record 200 chars), lastAssistantSnippet (last assistant record 300 chars), lastPrompt (last-prompt record 200 chars), totalOutputTokens (sum). All in try/catch.
  Expected pass: synthetic JSONL test asserts all fields extracted correctly.

### Step 5/17: CWD decoder utility
  Test: packages/core/tests/scanner.test.ts — "decodeCwd converts encoded dir name to readable path"
  Expected fail: decodeCwd is not a function
  Files: packages/core/src/cwd-decoder.ts, packages/core/src/index.ts
  Implement: decodeCwd(encoded) reverses Claude path encoding. getDisplayName(cwd) returns path.basename. Test: decodeCwd("C--code--session-browser") equals "C:\\code\\session-browser".
  Expected pass: 2 decode assertions pass.

### Step 6/17: Core scanner — full session scan
  Test: packages/core/tests/scanner.test.ts — "scanSessions returns sorted sessions from a temp directory"
  Expected fail: scanSessions is not a function
  Files: packages/core/src/scanner.ts, packages/core/src/index.ts
  Implement: scanSessions(claudeProjectsDir, opts) iterates subdirs, collects .jsonl files with stat mtime, sorts newest-first, caps at maxResults(500), calls parseJsonlLines per file, builds ScannedSession. Skips malformed files.
  Expected pass: 2 sessions from 2 temp subdirs returned sorted correctly.

### Step 7/17: History reader
  Test: packages/core/tests/history-reader.test.ts — "readHistory returns parsed HistoryEntry array"
  Expected fail: readHistory is not a function
  Files: packages/core/src/history-reader.ts, packages/core/src/index.ts
  Implement: readHistory(historyPath) reads JSONL, parses HistoryEntry per line, sorts by timestamp desc. indexBySessionId(entries) for lookup. ENOENT returns [].
  Expected pass: 3-line history test returns sorted entries.

### Step 8/17: Project grouping utility
  Test: packages/core/tests/scanner.test.ts — "groupByProject groups sessions and computes lastActive correctly"
  Expected fail: groupByProject is not a function
  Files: packages/core/src/grouping.ts, packages/core/src/index.ts
  Implement: groupByProject(sessions) groups by cwdRaw, computes displayName, sessionCount, lastActive (max). Sorts by lastActive desc.
  Expected pass: 4 sessions produce 2 groups ordered correctly.

### Step 9/17: packages/server scaffold + API routes
  Test: packages/server/tests/api.test.ts — "GET /api/sessions returns sessions array"
  Expected fail: Cannot find module '@session-browser/server' (before scaffold); connect ECONNREFUSED (after scaffold, before server start in test)
  Files: packages/server/package.json, packages/server/tsconfig.json, packages/server/src/api.ts
  Implement: createApp(opts) with Express. GET /api/sessions, GET /api/history, GET /api/sessions/:id, GET /api/events (SSE). Static serving from uiDistPath. Test uses temp claudeDir with fake JSONL.
  Expected pass: 1 API test passes.

### Step 10/17: File watcher + SSE broadcast
  Test: packages/server/tests/api.test.ts — "SSE sends sessions-updated event when JSONL file changes"
  Expected fail: SSE test times out with no event received
  Files: packages/server/src/watcher.ts, packages/server/src/api.ts (update SSE registry)
  Implement: FileWatcher class with chokidar watching claudeDir/projects, depth:2, awaitWriteFinish, 500ms debounce. Broadcasts sessions-updated to all SSE clients. SSE client cleanup on req close.
  Expected pass: SSE event received within 3s of file write.

### Step 11/17: Server entry point (CLI)
  Test: N/A — pure integration wiring with no independently unit-testable logic; covered by validation smoke test after full build
  Expected fail: N/A
  Files: packages/server/src/index.ts
  Implement: Parse --port (7856) and --no-open from argv. Resolve claudeDir, uiDistPath. createApp + startWatcher. server.listen logs URL, opens browser unless --no-open. SIGINT/SIGTERM cleanup.
  Expected pass: npm run build:ordered completes; node packages/server/dist/index.js --no-open logs "Session Browser running at http://localhost:7856" and exits cleanly on Ctrl-C.

### Step 12/17: packages/ui scaffold + Vite/Tailwind config
  Test: npm run build -w @session-browser/ui — "UI package builds without errors and produces dist/index.html"
  Expected fail: "Cannot find package 'react'" or "Cannot find module 'vite'" (missing deps before package scaffold)
  Files: packages/ui/package.json, packages/ui/vite.config.ts, packages/ui/tailwind.config.js, packages/ui/postcss.config.js, packages/ui/index.html, packages/ui/src/main.tsx, packages/ui/src/types.ts
  Implement: Vite + React + Tailwind config. Proxy /api to :7856 in dev. types.ts mirrors ScannedSession/ProjectGroup without core dep. main.tsx renders App (App.tsx can be a stub returning null at this step).
  Expected pass: npm run build -w @session-browser/ui exits 0 and produces packages/ui/dist/index.html.

### Step 13/17: Data fetching hooks
  Test: packages/ui/src/hooks/useSessions.test.tsx — "useSessions fetches and returns sessions and projects"
  Expected fail: useSessions is not a function
  Files: packages/ui/src/hooks/useSessions.ts, packages/ui/src/hooks/useSSE.ts
  Implement: useSessions() fetches /api/sessions, exposes sessions/projects/loading/error/refresh. useSSE(url, onEvent) opens EventSource, cleans up on unmount. useSessions calls refresh on sessions-updated SSE event.
  Expected pass: hook test with mocked fetch asserts sessions populated.

### Step 14/17: ProjectList component
  Test: packages/ui/src/components/ProjectList.test.tsx — "ProjectList renders project names and session count badges"
  Expected fail: Cannot find module './ProjectList'
  Files: packages/ui/src/components/ProjectList.tsx
  Implement: Left panel. Props: projects, selectedKey, onSelect. Renders displayName + badge + relative time. Highlights selected row. Empty state. All Tailwind.
  Expected pass: 2 projects render, click fires onSelect.

### Step 15/17: SessionList component
  Test: packages/ui/src/components/SessionList.test.tsx — "SessionList renders session firstMessage and relative time"
  Expected fail: Cannot find module './SessionList'
  Files: packages/ui/src/components/SessionList.tsx
  Implement: Middle panel. Props: sessions, selectedId, onSelect. Renders firstMessage (80 chars), lastPrompt hint (60 chars), relative time, duration. Empty state.
  Expected pass: 2 sessions render, click fires onSelect.

### Step 16/17: SessionDetail component + SearchBar
  Test: packages/ui/src/components/SessionDetail.test.tsx — "SessionDetail shows resume command and copy button"
  Expected fail: Cannot find module './SessionDetail'
  Files: packages/ui/src/components/SessionDetail.tsx, packages/ui/src/components/SearchBar.tsx
  Implement: Right panel card with firstMessage, lastPrompt, lastAssistantSnippet, metadata, resume command (claude --resume UUID) with Copy button (1.5s Copied feedback). SearchBar full-width header input.
  Expected pass: 2 assertions pass — resume command text contains the session UUID; "Copy" button is present in the DOM.

### Step 17/17: App.tsx — wire all components together
  Test: packages/ui/src/App.test.tsx — "App renders three-panel layout and project list loads"
  Expected fail: ReferenceError: useSessions is not mocked / "Cannot read properties of undefined (reading 'map')" when useSessions returns undefined (test must vi.mock the hook)
  Files: packages/ui/src/App.tsx
  Implement: Flex h-screen layout. SearchBar header. Left 260px (ProjectList), Middle flex-1 (SessionList), Right 400px (SessionDetail). All overflow-y-auto. Derived filteredProjects/projectSessions/selectedSession from state + useSessions. Reset selectedSessionId on project change. Loading spinner + error banner.
  Expected pass: 1 App test passes (project name appears in DOM with mocked useSessions returning 1 project + 2 sessions); UI build succeeds.
