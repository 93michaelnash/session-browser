import chokidar from 'chokidar';
import { join } from 'node:path';

/** Debounce delay in ms — prevents flooding when multiple files change at once */
const DEBOUNCE_MS = 500;

/**
 * Watches a Claude projects directory for changes to JSONL session files.
 *
 * Why: Claude continuously writes to session JSONL files while active. The
 * watcher triggers UI refreshes via SSE so users see up-to-date session data
 * without manually reloading.
 *
 * Uses chokidar with awaitWriteFinish to avoid reading partial JSONL writes.
 * Debounces rapid events (e.g. Claude writing multiple lines in quick succession).
 */
export class FileWatcher {
  private readonly watcher: chokidar.FSWatcher;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly onUpdate: () => void;

  constructor(claudeDir: string, onUpdate: () => void) {
    this.onUpdate = onUpdate;

    const watchPath = join(claudeDir, 'projects');

    this.watcher = chokidar.watch(watchPath, {
      depth: 2,
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: 300,
        pollInterval: 100,
      },
    });

    // Only react to JSONL file adds/changes
    this.watcher.on('add', (filePath: string) => {
      if (filePath.endsWith('.jsonl')) {
        this.scheduleUpdate();
      }
    });

    this.watcher.on('change', (filePath: string) => {
      if (filePath.endsWith('.jsonl')) {
        this.scheduleUpdate();
      }
    });
  }

  private scheduleUpdate(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.onUpdate();
    }, DEBOUNCE_MS);
  }

  /**
   * Stops watching for file changes and clears any pending debounce timer.
   */
  async dispose(): Promise<void> {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    await this.watcher.close();
  }
}
