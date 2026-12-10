import fs from 'node:fs/promises';
import path from 'node:path';

export interface LoggerAdapter {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, errorOrMeta?: unknown): void;
  saveHtmlSnapshot?(label: string, html: string): Promise<string | null>;
}

export function safeSerializeMeta(meta?: unknown): string {
  if (!meta) return '';
  const seen = new WeakSet<object>();

  try {
    return JSON.stringify(
      meta,
      (_key, value: unknown) => {
        if (value instanceof Error) {
          return {
            name: value.name,
            message: value.message,
            stack: value.stack,
          };
        }
        if (typeof value === 'object' && value !== null) {
          if (seen.has(value)) return '[Circular]';
          seen.add(value);
        }
        return value;
      },
      2
    );
  } catch {
    return '[Unserializable metadata]';
  }
}

export class SilentLogger implements LoggerAdapter {
  info(): void {}
  warn(): void {}
  error(): void {}
  async saveHtmlSnapshot(): Promise<string | null> {
    return null;
  }
}

export interface ConsoleLoggerOptions {
  enabled?: boolean;
  snapshotDir?: string;
}

export class ConsoleLogger implements LoggerAdapter {
  private readonly enabled: boolean;
  private readonly snapshotDir: string | null;

  constructor(options: ConsoleLoggerOptions = {}) {
    this.enabled = options.enabled ?? false;
    this.snapshotDir = options.snapshotDir ? path.resolve(options.snapshotDir) : null;
  }

  private emit(level: 'INFO' | 'WARN' | 'ERROR', message: string, meta?: unknown): void {
    if (!this.enabled) return;
    const ts = new Date().toISOString();
    const serialized = meta ? `\n${safeSerializeMeta(meta)}` : '';
    const line = `[${ts}] [${level}] ${message}${serialized}`;

    if (level === 'ERROR') {
      console.error(line);
    } else if (level === 'WARN') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }

  info(message: string, meta?: Record<string, unknown>): void {
    this.emit('INFO', message, meta);
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    this.emit('WARN', message, meta);
  }

  error(message: string, errorOrMeta?: unknown): void {
    this.emit('ERROR', message, errorOrMeta);
  }

  async saveHtmlSnapshot(label: string, html: string): Promise<string | null> {
    if (!this.enabled || !this.snapshotDir || !html) return null;
    try {
      await fs.mkdir(this.snapshotDir, { recursive: true });
      const ts = new Date().toISOString().replace(/[:.]/g, '-');
      const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
      const target = path.resolve(this.snapshotDir, `${safeLabel}-${ts}.html`);

      if (!target.startsWith(this.snapshotDir + path.sep)) {
        return null;
      }

      await fs.writeFile(target, html, 'utf8');
      this.info('Snapshot HTML salvo para inspeção', { filePath: target });
      return target;
    } catch (err) {
      this.error('Falha ao salvar snapshot HTML', err);
      return null;
    }
  }
}
