import { describe, it, expect, afterAll, afterEach } from 'vitest';
import { writeFile, rm, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import http from 'node:http';
import request from 'supertest';
import { createApp } from '../src/api.js';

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

    const app = createApp({ claudeDir, uiDistPath });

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

    const app = createApp({ claudeDir, uiDistPath });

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

    const app = createApp({ claudeDir, uiDistPath });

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

    const app = createApp({ claudeDir, uiDistPath });

    const res = await request(app)
      .get('/api/sessions/uuid-specific')
      .expect(200);

    expect(res.body.sessionId).toBe('uuid-specific');
    expect(res.body.firstMessage).toBe('Specific session message');
  });

  it('returns 404 for a non-existent session', async () => {
    const claudeDir = join(testBase, 'session-404-test');
    await mkdir(claudeDir, { recursive: true });

    const app = createApp({ claudeDir, uiDistPath });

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

    const app = createApp({ claudeDir, uiDistPath });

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
});
