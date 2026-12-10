import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { logger } from './logger.js';

const CACHE_DIR = path.resolve(process.cwd(), '.cache');
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas

export function isCacheDisabled(options = {}) {
  return Boolean(options.noCache) || process.argv.includes('--no-cache');
}

function getCacheFilePath(namespace, key) {
  const safeKey = key
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]/g, '_')
    .slice(0, 60);
  const hash = crypto.createHash('sha1').update(key).digest('hex').slice(0, 10);
  return path.join(CACHE_DIR, `${namespace}-${safeKey}-${hash}.json`);
}

export async function readCache(namespace, key, options = {}) {
  if (isCacheDisabled(options)) {
    logger.info('Cache ignorado via configuração/flag', { namespace, key });
    return null;
  }

  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  const filePath = getCacheFilePath(namespace, key);

  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const entry = JSON.parse(raw);

    if (Date.now() - entry.savedAt > ttlMs) {
      logger.info('Cache expirado (MISS)', { namespace, key });
      return null;
    }

    logger.info('Cache HIT', { namespace, key, filePath });
    return entry.html;
  } catch {
    logger.info('Cache MISS', { namespace, key });
    return null;
  }
}

export async function writeCache(namespace, key, html) {
  if (!html) return;
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    const filePath = getCacheFilePath(namespace, key);
    const payload = JSON.stringify({
      key,
      savedAt: Date.now(),
      html,
    });
    await fs.writeFile(filePath, payload, 'utf8');
    logger.info('HTML salvo no cache', { namespace, key, filePath });
  } catch (err) {
    logger.warn('Falha ao gravar cache local', { namespace, key, error: err.message });
  }
}