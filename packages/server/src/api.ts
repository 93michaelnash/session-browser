import express from 'express';
import type { Request, Response, Application } from 'express';
import { join } from 'node:path';
import { scanSessions, readHistory, groupByProject } from '@session-browser/core';

/** SSE client registry — each entry is an active response object */
const sseClients = new Set<Response>();

export interface AppOptions {
  claudeDir: string;
  uiDistPath: string;
}

/**
 * Creates and configures the Express application.
 *
 * Why separate from the server entry point: makes it testable without
 * binding to a real port (supertest can wrap it directly).
 */
export function createApp(opts: AppOptions): Application {
  const app = express();
  const { claudeDir, uiDistPath } = opts;

  app.use(express.json());

  // GET /api/sessions — scan all sessions and return grouped projects too
  app.get('/api/sessions', async (_req: Request, res: Response) => {
    try {
      const projectsDir = join(claudeDir, 'projects');
      const sessions = await scanSessions(projectsDir);
      const projects = groupByProject(sessions);
      res.json({ sessions, projects });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      res.status(500).json({ error: message });
    }
  });

  // GET /api/history — read global history.jsonl
  app.get('/api/history', async (_req: Request, res: Response) => {
    try {
      const historyPath = join(claudeDir, 'history.jsonl');
      const history = await readHistory(historyPath);
      res.json({ history });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      res.status(500).json({ error: message });
    }
  });

  // GET /api/sessions/:sessionId — find a specific session by ID
  app.get('/api/sessions/:sessionId', async (req: Request, res: Response) => {
    try {
      const { sessionId } = req.params;
      const projectsDir = join(claudeDir, 'projects');
      const sessions = await scanSessions(projectsDir);
      const session = sessions.find((s) => s.sessionId === sessionId);
      if (!session) {
        res.status(404).json({ error: 'Session not found' });
        return;
      }
      res.json(session);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      res.status(500).json({ error: message });
    }
  });

  // GET /api/events — SSE endpoint for real-time session updates
  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    // Send initial connected event
    res.write('data: {"type":"connected"}\n\n');

    // Register client
    sseClients.add(res);

    // Clean up when client disconnects
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // Static file serving for the built React app (SPA fallback)
  app.use(express.static(uiDistPath));

  // SPA fallback: serve index.html for any non-API route
  app.get('*', (_req: Request, res: Response) => {
    res.sendFile(join(uiDistPath, 'index.html'), (err) => {
      if (err) {
        // UI dist not built yet — return a simple message
        res.status(200).send('<html><body>Session Browser — UI not built yet. Run: npm run build -w @session-browser/ui</body></html>');
      }
    });
  });

  return app;
}

/**
 * Broadcasts a sessions-updated event to all connected SSE clients.
 * Called by the file watcher when JSONL files change.
 */
export function broadcastSessionsUpdated(): void {
  const message = 'data: {"type":"sessions-updated"}\n\n';
  for (const client of sseClients) {
    try {
      client.write(message);
    } catch {
      // Client disconnected mid-write — remove from registry
      sseClients.delete(client);
    }
  }
}

/** Exposed for testing: get current SSE client count */
export function getSseClientCount(): number {
  return sseClients.size;
}
