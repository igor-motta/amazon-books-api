import fs from 'node:fs';
import path from 'node:path';

const LOGS_DIR = path.resolve(process.cwd(), 'logs');
const HTML_DIR = path.join(LOGS_DIR, 'html');

const isDebugEnabled = () =>
  process.argv.includes('--debug') || process.env.DEBUG === 'true';

let logFilePath = null;

function ensureLogFile() {
  if (!logFilePath) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    logFilePath = path.join(LOGS_DIR, `debug-${ts}.log`);
  }
  return logFilePath;
}

function formatMeta(meta) {
  if (!meta || Object.keys(meta).length === 0) return '';
  try {
    return `\n${JSON.stringify(meta, null, 2)}`;
  } catch {
    return '';
  }
}

function writeLog(level, message, meta) {
  if (!isDebugEnabled()) return;

  const timestamp = new Date().toISOString();
  const formatted = `[${timestamp}] [${level}] ${message}${formatMeta(meta)}`;

  if (level === 'ERROR') {
    console.error(formatted);
  } else if (level === 'WARN') {
    console.warn(formatted);
  } else {
    console.log(formatted);
  }

  try {
    const file = ensureLogFile();
    fs.appendFileSync(file, `${formatted}\n`, 'utf8');
  } catch (err) {
    console.error(`[LOGGER_FAIL] Falha ao escrever arquivo de log: ${err.message}`);
  }
}

export const logger = {
  isDebug: isDebugEnabled,

  info(message, meta) {
    writeLog('INFO', message, meta);
  },

  warn(message, meta) {
    writeLog('WARN', message, meta);
  },

  error(message, errorOrMeta) {
    const meta =
      errorOrMeta instanceof Error
        ? { message: errorOrMeta.message, stack: errorOrMeta.stack, ...errorOrMeta }
        : errorOrMeta;
    writeLog('ERROR', message, meta);
  },

  saveHtmlSnapshot(label, html) {
    if (!isDebugEnabled() || !html) return null;
    try {
      fs.mkdirSync(HTML_DIR, { recursive: true });
      const ts = new Date().toISOString().replace(/[:.]/g, '-');
      const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_');
      const filePath = path.join(HTML_DIR, `${safeLabel}-${ts}.html`);
      fs.writeFileSync(filePath, html, 'utf8');
      this.info('Snapshot HTML salvo para inspeção', { filePath });
      return filePath;
    } catch (err) {
      this.error('Falha ao salvar snapshot HTML', err);
      return null;
    }
  },
};