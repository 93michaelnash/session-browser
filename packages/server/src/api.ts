import express from 'express';
import type { Request, Response, Application } from 'express';
import { join } from 'node:path';
import { scanSessions, readHistory, groupByProject } from '@session-browser/core';

export interface AppOptions {
  claudeDir: string;
  uiDistPath: string;
}

export interface AppInstance {
  app: Application;
  broadcastSessionsUpdated: () => void;
  getSseClientCount: () => number;
}

/**
 * Creates and configures the Express application.
 *
 * SSE client registry is scoped to this instance so multiple createApp()
 * calls (e.g. in tests) do not share state.
 */
export function createApp(opts: AppOptions): AppInstance {
  const app = express();
  const { claudeDir, uiDistPath } = opts;
  const sseClients = new Set<Response>();

  app.use(express.json());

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

  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.write('data: {"type":"connected"}\n\n');
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  app.use(express.static(uiDistPath));

  app.get('*', (_req: Request, res: Response) => {
    res.sendFile(join(uiDistPath, 'index.html'), (err) => {
      if (err) {
        res.status(200).send('<html><body>Session Browser — UI not built yet. Run: npm run build -w @session-browser/ui</body></html>');
      }
    });
  });

  function broadcastSessionsUpdated(): void {
    const message = 'data: {"type":"sessions-updated"}\n\n';
    for (const client of sseClients) {
      try {
        client.write(message);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  function getSseClientCount(): number {
    return sseClients.size;
  }

  return { app, broadcastSessionsUpdated, getSseClientCount };
}
