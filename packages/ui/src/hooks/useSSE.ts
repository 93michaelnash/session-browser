import { useEffect } from 'react';

/**
 * Opens an EventSource connection to the given URL.
 * Calls onEvent with the parsed event type on every message received.
 * Cleans up the EventSource on unmount.
 *
 * Why: Centralises SSE lifecycle management so components don't leak connections.
 */
export function useSSE(url: string, onEvent: (type: string) => void): void {
  useEffect(() => {
    const es = new EventSource(url);

    es.onmessage = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data as string) as { type?: string };
        onEvent(data.type ?? 'unknown');
      } catch {
        // Ignore malformed SSE payloads
      }
    };

    es.onerror = () => {
      // SSE will auto-reconnect; we intentionally do not close on error.
    };

    return () => {
      es.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
}
