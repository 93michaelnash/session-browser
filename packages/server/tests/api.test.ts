import { describe, it, expect, afterAll, afterEach } from 'vitest';
import { writeFile, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import http from 'node:http';
import request from 'supertest';
import { createApp } from '../src/api.js';
import { FileWatcher } from '../src/watcher.js';

const testBase = join(tmpdir(), `session-browser-api-test-${Date.now()}`);
const uiDistPath = join(tmpdir(), `session-browser-ui-dist-${Date.now()}`);

// Helper to create a fake JSONL session file
async function createFakeSession(
  claudeDir: string,
  projectKey: string,
  sessionId: string,
  firstMessage: string,
): Promise<string> {
  const projectDir = join(claudeDir, 'projects', projectKey);
  await mkdir(projectDir, { recursive: true });

  const lines = [
    JSON.stringify({
      type: 'user',
      message: { content: [{ type: 'text', text: firstMessage }] },
      timestamp: new Date().toISOString(),
    }),
    JSON.stringify({ type: 'last-prompt', lastPrompt: firstMessage, sessionId }),
  ];

  const filePath = join(projectDir, `${sessionId}.jsonl`);
  await writeFile(filePath, lines.join('\n') + '\n', 'utf8');
  return filePath;
}

afterAll(async () => {
  await rm(testBase, { recursive: true, force: true });
  await rm(uiDistPath, { recursive: true, force: true });
});

describe('GET /api/sessions', () => {
  it('returns sessions array and projects array', async () => {
    const claudeDir = join(testBase, 'sessions-test');
    await mkdir(claudeDir, { recursive: true });

    await createFakeSession(claudeDir, 'C--code-test-project', 'uuid-abc', 'Hello from test session');

    const { app, broadcastSessionsUpdated } = createApp({ claudeDir, uiDistPath });

    const res = await request(app)
      .get('/api/sessions')
      .expect(200)
      .expect('Content-Type', /json/);

    expect(res.body).toHaveProperty('sessions');
    expect(res.body).toHaveProperty('projects');
    expect(Array.isArray(res.body.sessions)).toBe(true);
    expect(Array.isArray(res.body.projects)).toBe(true);
    expect(res.body.sessions.length).toBeGreaterThan(0);
    expect(res.body.sessions[0].firstMessage).toBe('Hello from test session');
  });

  it('returns empty arrays when projects dir does not exist', async () => {
    const claudeDir = join(testBase, 'empty-claude-dir');
    await mkdir(claudeDir, { recursive: true });
    // Don't create a projects subdir

    const { app, broadcastSessionsUpdated } = createApp({ claudeDir, uiDistPath });

    const res = await request(app)
      .get('/api/sessions')
      .expect(200);

    expect(res.body.sessions).toEqual([]);
    expect(res.body.projects).toEqual([]);
  });
});

describe('GET /api/history', () => {
  it('returns history array', async () => {
    const claudeDir = join(testBase, 'history-test');
    await mkdir(claudeDir, { recursive: true });

    const historyLine = JSON.stringify({
      display: 'Test prompt',
      timestamp: 1700000000000,
      project: 'C:\\code\\test',
      sessionId: 'uuid-xyz',
    });
    await writeFile(join(claudeDir, 'history.jsonl'), historyLine + '\n', 'utf8');

    const { app, broadcastSessionsUpdated } = createApp({ claudeDir, uiDistPath });

    const res = await request(app)
      .get('/api/history')
      .expect(200);

    expect(Array.isArray(res.body.history)).toBe(true);
    expect(res.body.history.length).toBe(1);
    expect(res.body.history[0].sessionId).toBe('uuid-xyz');
  });
});

describe('GET /api/sessions/:sessionId', () => {
  it('returns a specific session by ID', async () => {
    const claudeDir = join(testBase, 'session-by-id-test');
    await mkdir(claudeDir, { recursive: true });

    await createFakeSession(claudeDir, 'C--code-project', 'uuid-specific', 'Specific session message');

    const { app, broadcastSessionsUpdated } = createApp({ claudeDir, uiDistPath });

    const res = await request(app)
      .get('/api/sessions/uuid-specific')
      .expect(200);

    expect(res.body.sessionId).toBe('uuid-specific');
    expect(res.body.firstMessage).toBe('Specific session message');
  });

  it('returns 404 for a non-existent session', async () => {
    const claudeDir = join(testBase, 'session-404-test');
    await mkdir(claudeDir, { recursive: true });

    const { app, broadcastSessionsUpdated } = createApp({ claudeDir, uiDistPath });

    await request(app)
      .get('/api/sessions/nonexistent-uuid')
      .expect(404);
  });
});

describe('GET /api/events (SSE)', () => {
  afterEach(() => {
    // Tests clean up their own servers
  });

  it('sends connected event on connection', async () => {
    const claudeDir = join(testBase, 'sse-test');
    await mkdir(claudeDir, { recursive: true });

    const { app, broadcastSessionsUpdated } = createApp({ claudeDir, uiDistPath });

    await new Promise<void>((resolve, reject) => {
      const server = http.createServer(app);
      server.listen(0, () => {
        const port = (server.address() as { port: number }).port;

        const req = http.get(`http://localhost:${port}/api/events`, (res) => {
          let data = '';
          res.on('data', (chunk: Buffer) => {
            data += chunk.toString();
            if (data.includes('"type":"connected"')) {
              req.destroy();
              server.close(() => resolve());
            }
          });
        });

        req.on('error', (err) => {
          if ((err as NodeJS.ErrnoException).code === 'ECONNRESET') {
            // Expected when we destroy the request
            return;
          }
          server.close(() => reject(err));
        });

        setTimeout(() => {
          server.close(() => reject(new Error('SSE connection event timeout')));
        }, 5000);
      });
    });
  });

  it('sends sessions-updated event when broadcastSessionsUpdated is called', async () => {
    const claudeDir = join(testBase, 'sse-broadcast-test');
    await mkdir(claudeDir, { recursive: true });

    const { app, broadcastSessionsUpdated } = createApp({ claudeDir, uiDistPath });

    await new Promise<void>((resolve, reject) => {
      const server = http.createServer(app);
      server.listen(0, () => {
        const port = (server.address() as { port: number }).port;
        let receivedUpdate = false;

        const req = http.get(`http://localhost:${port}/api/events`, (res) => {
          let data = '';
          res.on('data', (chunk: Buffer) => {
            data += chunk.toString();
            // First we get the connected event, then we trigger the broadcast
            if (data.includes('"type":"connected"') && !receivedUpdate) {
              // Trigger a broadcast (normally done by the FileWatcher)
              broadcastSessionsUpdated();
            }
            if (data.includes('"type":"sessions-updated"')) {
              receivedUpdate = true;
              req.destroy();
              server.close(() => resolve());
            }
          });
        });

        req.on('error', (err) => {
          if ((err as NodeJS.ErrnoException).code === 'ECONNRESET') {
            return;
          }
          server.close(() => reject(err));
        });

        setTimeout(() => {
          server.close(() => reject(new Error('SSE broadcast test timeout')));
        }, 5000);
      });
    });
  });
});

describe('FileWatcher', () => {
  const watcherTestDir = join(tmpdir(), `session-browser-watcher-${Date.now()}`);

  afterEach(async () => {
    await rm(watcherTestDir, { recursive: true, force: true });
  });

  it('sends sessions-updated SSE event when JSONL file is written', async () => {
    const claudeDir = join(watcherTestDir, 'claude');
    const projectsDir = join(claudeDir, 'projects', 'C--code-test');
    await mkdir(projectsDir, { recursive: true });

    const { app, broadcastSessionsUpdated } = createApp({ claudeDir, uiDistPath });

    await new Promise<void>((resolve, reject) => {
      const server = http.createServer(app);
      let watcher: FileWatcher | null = null;

      server.listen(0, () => {
        const port = (server.address() as { port: number }).port;
        let connected = false;

        // Start watcher that broadcasts via the module-level broadcastSessionsUpdated
        watcher = new FileWatcher(claudeDir, () => {
          broadcastSessionsUpdated();
        });

        const req = http.get(`http://localhost:${port}/api/events`, (res) => {
          let data = '';
          res.on('data', async (chunk: Buffer) => {
            data += chunk.toString();

            // Once connected, write a JSONL file to trigger the watcher
            if (data.includes('"type":"connected"') && !connected) {
              connected = true;
              // Give watcher a moment to be ready then write a file
              setTimeout(async () => {
                try {
                  await writeFile(
                    join(projectsDir, 'test-session.jsonl'),
                    JSON.stringify({ type: 'user', message: 'test' }) + '\n',
                    'utf8',
                  );
                } catch (writeErr) {
                  server.close(() => reject(writeErr));
                }
              }, 200);
            }

            if (data.includes('"type":"sessions-updated"')) {
              req.destroy();
              void watcher?.dispose().then(() => {
                server.close(() => resolve());
              });
            }
          });
        });

        req.on('error', (err) => {
          if ((err as NodeJS.ErrnoException).code === 'ECONNRESET') {
            return;
          }
          void watcher?.dispose();
          server.close(() => reject(err));
        });

        setTimeout(() => {
          void watcher?.dispose();
          server.close(() => reject(new Error('FileWatcher SSE test timeout after 10s')));
        }, 10000);
      });
    });
  }, 12000);
});
