import { createServer } from 'node:http';
import { join } from 'node:path';
import os from 'node:os';
import { createApp } from './api.js';
import { FileWatcher } from './watcher.js';

/**
 * Session Browser server entry point.
 *
 * Usage:
 *   node dist/index.js [--port <PORT>] [--no-open]
 *
 * Defaults:
 *   --port 7856
 *   opens browser automatically (suppress with --no-open)
 */

function parseArgs(): { port: number; noOpen: boolean } {
  const args = process.argv.slice(2);
  let port = 7856;
  let noOpen = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && i + 1 < args.length) {
      const parsed = parseInt(args[i + 1], 10);
      if (!isNaN(parsed)) {
        port = parsed;
      }
      i++; // skip next arg (port value)
    } else if (args[i] === '--no-open') {
      noOpen = true;
    }
  }

  return { port, noOpen };
}

async function main(): Promise<void> {
  const { port, noOpen } = parseArgs();

  const claudeDir = join(os.homedir(), '.claude');

  // In production, ui/dist is two levels up from server/dist/index.js:
  //   packages/server/dist/index.js → packages/ui/dist/
  const uiDistPath = join(import.meta.dirname, '..', '..', 'ui', 'dist');

  const { app, broadcastSessionsUpdated } = createApp({ claudeDir, uiDistPath });
  const server = createServer(app);

  // Start file watcher — broadcasts SSE events when JSONL files change
  const watcher = new FileWatcher(claudeDir, () => {
    broadcastSessionsUpdated();
  });

  // Graceful shutdown
  function shutdown(): void {
    console.log('\nShutting down Session Browser...');
    void watcher.dispose().then(() => {
      server.close(() => {
        process.exit(0);
      });
    });
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.listen(port, () => {
    const url = `http://localhost:${port}`;
    console.log(`Session Browser running at ${url}`);

    if (!noOpen) {
      // Dynamically import 'open' to avoid issues if it fails
      import('open')
        .then(({ default: open }) => {
          void open(url);
        })
        .catch((err: unknown) => {
          console.warn('Could not open browser automatically:', err);
        });
    }
  });
}

main().catch((err: unknown) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
