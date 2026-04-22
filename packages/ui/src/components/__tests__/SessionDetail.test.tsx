import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ScannedSession } from '../../types.js';
import { SessionDetail } from '../SessionDetail.js';

const mockSession: ScannedSession = {
  sessionId: 'test-uuid-1234-abcd',
  cwdRaw: 'C--code--proj',
  cwd: 'C:\\code\\proj',
  startedAt: '2026-01-01T00:00:00Z',
  lastActive: '2026-01-01T02:00:00Z',
  firstMessage: 'Please help me with this TypeScript error.',
  lastPrompt: 'Can you also add tests?',
  lastAssistantSnippet: 'Certainly! Here are the tests.',
  durationMs: 7200000,
  totalOutputTokens: 1500,
};

// jsdom doesn't implement navigator.clipboard — stub it globally
const clipboardWriteText = vi.fn(() => Promise.resolve());

beforeEach(() => {
  clipboardWriteText.mockClear();
  vi.stubGlobal('navigator', {
    ...navigator,
    clipboard: { writeText: clipboardWriteText },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SessionDetail', () => {
  it('shows placeholder when session is null', () => {
    render(<SessionDetail session={null} />);
    expect(screen.getByText('Select a session to view details')).toBeInTheDocument();
  });

  it('shows resume command containing the session UUID', () => {
    render(<SessionDetail session={mockSession} />);

    const codeEl = screen.getByText(`claude --resume ${mockSession.sessionId}`);
    expect(codeEl).toBeInTheDocument();
  });

  it('has a Copy button in the DOM', () => {
    render(<SessionDetail session={mockSession} />);

    const copyButton = screen.getByRole('button', { name: /copy/i });
    expect(copyButton).toBeInTheDocument();
    expect(copyButton).toHaveTextContent('Copy');
  });

  it('calls clipboard.writeText with the resume command when Copy is clicked', async () => {
    render(<SessionDetail session={mockSession} />);

    const copyButton = screen.getByRole('button', { name: /copy/i });
    fireEvent.click(copyButton);

    await waitFor(() => {
      expect(clipboardWriteText).toHaveBeenCalledWith(
        `claude --resume ${mockSession.sessionId}`
      );
    });
  });

  it('shows Copied! feedback after clicking Copy', async () => {
    render(<SessionDetail session={mockSession} />);

    const copyButton = screen.getByRole('button', { name: /copy/i });
    fireEvent.click(copyButton);

    await waitFor(() => {
      expect(screen.getByText('Copied!')).toBeInTheDocument();
    });
  });

  it('renders first message and last prompt sections', () => {
    render(<SessionDetail session={mockSession} />);

    expect(screen.getByText('Please help me with this TypeScript error.')).toBeInTheDocument();
    expect(screen.getByText('Can you also add tests?')).toBeInTheDocument();
  });

  it('renders token count when present', () => {
    render(<SessionDetail session={mockSession} />);

    expect(screen.getByText(/1,500 tokens/)).toBeInTheDocument();
  });
});
