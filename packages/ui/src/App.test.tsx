/**
 * App integration test.
 *
 * Mocks useSessions so we can control the data the App receives without
 * running fetch or EventSource in tests.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Must mock BEFORE importing App so the mock is applied at module load time
vi.mock('./hooks/useSessions.js', () => ({
  useSessions: () => ({
    sessions: [
      {
        sessionId: 'app-test-session-001',
        cwdRaw: 'C--code--my-project',
        cwd: 'C:\\code\\my-project',
        startedAt: '2026-01-01T00:00:00Z',
        lastActive: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        firstMessage: 'Can you help refactor this module?',
        lastPrompt: 'Now add error handling.',
        lastAssistantSnippet: 'I added a try-catch block.',
        durationMs: 1800000,
        totalOutputTokens: 800,
      },
      {
        sessionId: 'app-test-session-002',
        cwdRaw: 'C--code--my-project',
        cwd: 'C:\\code\\my-project',
        startedAt: '2026-01-02T00:00:00Z',
        lastActive: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
        firstMessage: 'Write a function to parse JSON safely.',
        lastPrompt: 'Handle null values too.',
        lastAssistantSnippet: 'Here is the updated function.',
        durationMs: 300000,
        totalOutputTokens: 400,
      },
    ],
    projects: [
      {
        key: 'C--code--my-project',
        displayName: 'my-project',
        cwd: 'C:\\code\\my-project',
        sessionCount: 2,
        lastActive: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      },
    ],
    loading: false,
    error: null,
    refresh: vi.fn(),
  }),
}));

import { App } from './App.js';

describe('App', () => {
  it('renders the Session Browser title', () => {
    render(<App />);
    expect(screen.getByText('Session Browser')).toBeInTheDocument();
  });

  it('renders the search input', () => {
    render(<App />);
    expect(
      screen.getByPlaceholderText('Search projects and sessions…')
    ).toBeInTheDocument();
  });

  it('renders the project name from mocked useSessions', () => {
    render(<App />);
    expect(screen.getByText('my-project')).toBeInTheDocument();
  });

  it('renders session count badge', () => {
    render(<App />);
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('shows sessions when a project is clicked', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByText('my-project'));

    expect(
      screen.getByText(/Can you help refactor this module/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Write a function to parse JSON safely/)
    ).toBeInTheDocument();
  });

  it('filters sessions by search query', async () => {
    const user = userEvent.setup();
    render(<App />);

    const searchInput = screen.getByPlaceholderText('Search projects and sessions…');
    await user.type(searchInput, 'refactor');

    // Should show the matching session
    expect(
      screen.getByText(/Can you help refactor this module/)
    ).toBeInTheDocument();

    // The non-matching session should not appear
    expect(
      screen.queryByText(/Write a function to parse JSON safely/)
    ).not.toBeInTheDocument();
  });
});
