import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ScannedSession } from '../../types.js';
import { SessionList } from '../SessionList.js';

function makeSession(overrides: Partial<ScannedSession>): ScannedSession {
  return {
    sessionId: 'session-1',
    cwdRaw: 'C--code--proj',
    cwd: 'C:\\code\\proj',
    startedAt: '2026-01-01T00:00:00Z',
    lastActive: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    firstMessage: 'Hello from session',
    lastPrompt: 'Fix the types',
    lastAssistantSnippet: 'Sure, I fixed them.',
    durationMs: 600000,
    totalOutputTokens: 200,
    ...overrides,
  };
}

const sessions: ScannedSession[] = [
  makeSession({ sessionId: 'sess-aaa', firstMessage: 'First session message' }),
  makeSession({ sessionId: 'sess-bbb', firstMessage: 'Second session message' }),
  makeSession({ sessionId: 'sess-ccc', firstMessage: 'Third session message' }),
];

describe('SessionList', () => {
  it('renders session firstMessages', () => {
    render(
      <SessionList sessions={sessions} selectedId={null} onSelect={vi.fn()} />
    );

    expect(screen.getByText('First session message')).toBeInTheDocument();
    expect(screen.getByText('Second session message')).toBeInTheDocument();
    expect(screen.getByText('Third session message')).toBeInTheDocument();
  });

  it('fires onSelect with correct sessionId when clicked', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();

    render(
      <SessionList sessions={sessions} selectedId={null} onSelect={onSelect} />
    );

    await user.click(screen.getByText('Second session message'));

    expect(onSelect).toHaveBeenCalledOnce();
    expect(onSelect).toHaveBeenCalledWith('sess-bbb');
  });

  it('highlights the selected session', () => {
    render(
      <SessionList sessions={sessions} selectedId="sess-aaa" onSelect={vi.fn()} />
    );

    const firstButton = screen.getByText('First session message').closest('button');
    expect(firstButton?.className).toContain('bg-blue-900');
  });

  it('shows empty state when no sessions', () => {
    render(<SessionList sessions={[]} selectedId={null} onSelect={vi.fn()} />);
    expect(screen.getByText('Select a project')).toBeInTheDocument();
  });

  it('truncates long firstMessage to 80 chars', () => {
    const longMsg = 'A'.repeat(100);
    render(
      <SessionList
        sessions={[makeSession({ firstMessage: longMsg })]}
        selectedId={null}
        onSelect={vi.fn()}
      />
    );
    // Should be truncated — rendered text won't equal the full 100-char string
    const el = screen.getByText(/A{79}…/);
    expect(el).toBeInTheDocument();
  });
});
