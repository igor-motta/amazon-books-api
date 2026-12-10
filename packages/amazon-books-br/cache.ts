import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas

export interface CacheStats {
  adapter: string;
  entries: number;
  hits: number;
  misses: number;
}

export interface CacheAdapter {
  get(namespace: string, key: string, ttlMs?: number): Promise<string | null>;
  set(namespace: string, key: string, value: string): Promise<void>;
  delete(namespace: string, key: string): Promise<void>;
  clear(): Promise<void>;
  stats(): Promise<CacheStats>;
}

interface MemoryEntry {
  value: string;
  savedAt: number;
}

export interface MemoryCacheOptions {
  maxEntries?: number;
  defaultTtlMs?: number;
}

export class MemoryCacheAdapter implements CacheAdapter {
  private readonly store = new Map<string, MemoryEntry>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private hits = 0;
  private misses = 0;

  constructor(options: MemoryCacheOptions = {}) {
    this.maxEntries = Math.max(10, options.maxEntries ?? 250);
    this.defaultTtlMs = options.defaultTtlMs ?? DEFAULT_TTL_MS;
  }

  private buildKey(namespace: string, key: string): string {
    return `${namespace}::${key.trim().toLowerCase()}`;
  }

  async get(namespace: string, key: string, ttlMs?: number): Promise<string | null> {
    const composite = this.buildKey(namespace, key);
    const entry = this.store.get(composite);

    if (!entry) {
      this.misses += 1;
      return null;
    }

    const effectiveTtl = ttlMs ?? this.defaultTtlMs;
    if (Date.now() - entry.savedAt > effectiveTtl) {
      this.store.delete(composite);
      this.misses += 1;
      return null;
    }

    // LRU refresh
    this.store.delete(composite);
    this.store.set(composite, entry);
    this.hits += 1;
    return entry.value;
  }

  async set(namespace: string, key: string, value: string): Promise<void> {
    if (!value) return;
    const composite = this.buildKey(namespace, key);

    if (this.store.has(composite)) {
      this.store.delete(composite);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(composite, { value, savedAt: Date.now() });
  }

  async delete(namespace: string, key: string): Promise<void> {
    this.store.delete(this.buildKey(namespace, key));
  }

  async clear(): Promise<void> {
    this.store.clear();
  }

  async stats(): Promise<CacheStats> {
    return {
      adapter: 'memory-lru',
      entries: this.store.size,
      hits: this.hits,
      misses: this.misses,
    };
  }
}

export interface FileCacheOptions {
  cacheDir?: string;
  defaultTtlMs?: number;
}

export class FileCacheAdapter implements CacheAdapter {
  private readonly cacheDir: string;
  private readonly defaultTtlMs: number;
  private hits = 0;
  private misses = 0;

  constructor(options: FileCacheOptions = {}) {
    this.cacheDir = path.resolve(options.cacheDir ?? path.join(process.cwd(), '.cache'));
    this.defaultTtlMs = options.defaultTtlMs ?? DEFAULT_TTL_MS;
  }

  private resolveSafePath(namespace: string, key: string): string {
    const safeNs = namespace.replace(/[^a-z0-9_-]/gi, '_').slice(0, 30);
    const safeKey = key
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]/g, '_')
      .slice(0, 60);
    const hash = crypto.createHash('sha256').update(`${namespace}:${key}`).digest('hex').slice(0, 12);
    const resolved = path.resolve(this.cacheDir, `${safeNs}-${safeKey}-${hash}.json`);

    if (!resolved.startsWith(this.cacheDir + path.sep)) {
      throw new Error('Caminho de cache inválido fora do diretório permitido.');
    }
    return resolved;
  }

  async get(namespace: string, key: string, ttlMs?: number): Promise<string | null> {
    const filePath = this.resolveSafePath(namespace, key);
    const effectiveTtl = ttlMs ?? this.defaultTtlMs;

    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const parsed = JSON.parse(raw) as { savedAt?: number; html?: string };

      if (typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > effectiveTtl) {
        await fs.unlink(filePath).catch(() => {});
        this.misses += 1;
        return null;
      }

      this.hits += 1;
      return parsed.html ?? null;
    } catch {
      this.misses += 1;
      return null;
    }
  }

  async set(namespace: string, key: string, value: string): Promise<void> {
    if (!value) return;
    await fs.mkdir(this.cacheDir, { recursive: true });
    const filePath = this.resolveSafePath(namespace, key);
    const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;

    const payload = JSON.stringify({
      key,
      savedAt: Date.now(),
      html: value,
    });

    await fs.writeFile(tmpPath, payload, 'utf8');
    await fs.rename(tmpPath, filePath);
  }

  async delete(namespace: string, key: string): Promise<void> {
    const filePath = this.resolveSafePath(namespace, key);
    await fs.unlink(filePath).catch(() => {});
  }

  async clear(): Promise<void> {
    try {
      const files = await fs.readdir(this.cacheDir);
      await Promise.all(
        files
          .filter((f) => f.endsWith('.json'))
          .map((f) => fs.unlink(path.join(this.cacheDir, f)).catch(() => {}))
      );
    } catch {
      // Diretório ainda não existe
    }
  }

  async stats(): Promise<CacheStats> {
    let entries = 0;
    try {
      const files = await fs.readdir(this.cacheDir);
      entries = files.filter((f) => f.endsWith('.json')).length;
    } catch {
      entries = 0;
    }
    return {
      adapter: 'file-atomic',
      entries,
      hits: this.hits,
      misses: this.misses,
    };
  }
}
