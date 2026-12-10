import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { z } from 'zod';
import {
  ConsoleLogger,
  DpSchema,
  IdiomaIdSchema,
  LanguageFilterModeSchema,
  MemoryCacheAdapter,
  createAmazonBooksClient,
  extractDpFromUrl,
  isMultiBookBundle,
  isValidIsbn10Checksum,
  isValidIsbn13Checksum,
  isbn10To13,
  isbn13To10,
  normalizeDataPublicacao,
  normalizePaginas,
} from './packages/amazon-books-br/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PACKAGE_DIR = path.resolve(__dirname, 'packages', 'amazon-books-br');

const ALLOWED_PACKAGE_FILES = [
  'index.ts',
  'client.ts',
  'parser.ts',
  'http.ts',
  'fallbackApi.ts',
  'cache.ts',
  'schema.ts',
  'locales.ts',
  'logger.ts',
  'package.json',
  'README.md',
] as const;

const booksClient = createAmazonBooksClient({
  defaultLanguage: 'pt-BR',
  apiFallback: true,
  maxRetries: 2,
  timeoutMs: 15000,
  minDelayMs: 1200,
  maxDelayMs: 2200,
  cache: new MemoryCacheAdapter({ maxEntries: 300 }),
  logger: new ConsoleLogger({ enabled: process.env.DEBUG === 'true' }),
});

const AssociateTagSchema = z
  .string()
  .trim()
  .max(64)
  .refine(
    (v) => v === '' || /^[a-zA-Z0-9._-]{2,64}$/.test(v),
    'Tag de associado deve conter apenas letras, números, hífen, ponto ou underscore'
  )
  .optional()
  .nullable();

const SearchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Informe um termo de busca').max(180),
  idioma: IdiomaIdSchema.optional().default('pt-BR'),
  languageFilterMode: LanguageFilterModeSchema.optional().default('facet'),
  associateTag: AssociateTagSchema,
  limit: z.coerce.number().int().min(1).max(20).optional().default(10),
  noCache: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  apiFallback: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
  forceFallback: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

const DetailsBodySchema = z.object({
  dp: DpSchema,
  url: z.string().trim().max(1000).optional().nullable(),
  titulo: z.string().trim().max(300).optional().nullable(),
  autor: z.string().trim().max(200).optional().nullable(),
  idioma: IdiomaIdSchema.optional().default('pt-BR'),
  associateTag: AssociateTagSchema,
  noCache: z.boolean().optional().default(false),
  apiFallback: z.boolean().optional().default(true),
  forceFallback: z.boolean().optional().default(false),
});

const ParserTestBodySchema = z.object({
  html: z.string().min(10, 'Cole um trecho HTML válido para análise').max(400_000),
  mode: z.enum(['search', 'product']),
  dp: DpSchema.optional().default('8501012076'),
  idioma: IdiomaIdSchema.optional().default('pt-BR'),
  limit: z.number().int().min(1).max(20).optional().default(10),
});

const ValidatorCheckSchema = z.object({
  isbn: z.string().max(40).optional(),
  dateInput: z.string().max(80).optional(),
  pagesInput: z.string().max(60).optional(),
  titleInput: z.string().max(250).optional(),
  urlInput: z.string().max(1000).optional(),
});

async function loadPackageFiles() {
  const loaded = await Promise.all(
    ALLOWED_PACKAGE_FILES.map(async (filename) => {
      const resolved = path.resolve(PACKAGE_DIR, filename);
      if (!resolved.startsWith(PACKAGE_DIR + path.sep)) {
        throw new Error(`Caminho inválido para módulo do pacote: ${filename}`);
      }
      const content = await fs.readFile(resolved, 'utf8');
      const language = filename.endsWith('.json')
        ? 'json'
        : filename.endsWith('.md')
          ? 'markdown'
          : 'typescript';
      return {
        name: filename,
        language,
        size: Buffer.byteLength(content, 'utf8'),
        lines: content.split('\n').length,
        content,
      };
    })
  );
  return loaded;
}

function formatErrorResponse(err: unknown) {
  if (err instanceof z.ZodError) {
    return {
      status: 400,
      body: {
        error: 'Parâmetros inválidos na requisição.',
        details: err.issues.map((i) => `${i.path.join('.') || 'entrada'}: ${i.message}`),
      },
    };
  }
  const message = err instanceof Error ? err.message : 'Erro interno ao processar requisição.';
  return {
    status: 500,
    body: { error: message },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/books/search', async (req, res) => {
    try {
      const parsed = SearchQuerySchema.parse(req.query);
      const result = await booksClient.buscarLivros(parsed.q, {
        idioma: parsed.idioma,
        languageFilterMode: parsed.languageFilterMode,
        associateTag: parsed.associateTag || undefined,
        limit: parsed.limit,
        noCache: parsed.noCache,
        apiFallback: parsed.apiFallback,
        forceFallback: parsed.forceFallback,
      });
      res.json(result);
    } catch (err) {
      const formatted = formatErrorResponse(err);
      res.status(formatted.status).json(formatted.body);
    }
  });

  app.post('/api/books/details', async (req, res) => {
    try {
      const parsed = DetailsBodySchema.parse(req.body);
      const result = await booksClient.buscarDetalhesPorDp(
        {
          dp: parsed.dp,
          url: parsed.url ?? undefined,
          titulo: parsed.titulo ?? undefined,
          autor: parsed.autor ?? undefined,
        },
        {
          idioma: parsed.idioma,
          associateTag: parsed.associateTag || undefined,
          noCache: parsed.noCache,
          apiFallback: parsed.apiFallback,
          forceFallback: parsed.forceFallback,
        }
      );
      res.json(result);
    } catch (err) {
      const formatted = formatErrorResponse(err);
      res.status(formatted.status).json(formatted.body);
    }
  });

  app.post('/api/parser/test', (req, res) => {
    try {
      const parsed = ParserTestBodySchema.parse(req.body);
      const started = Date.now();
      const output = booksClient.testarParserHtml(parsed.html, parsed.mode, {
        dp: parsed.dp,
        idioma: parsed.idioma,
        limit: parsed.limit,
      });
      res.json({
        mode: parsed.mode,
        durationMs: Date.now() - started,
        output,
      });
    } catch (err) {
      const formatted = formatErrorResponse(err);
      res.status(formatted.status).json(formatted.body);
    }
  });

  app.post('/api/validators/check', (req, res) => {
    try {
      const parsed = ValidatorCheckSchema.parse(req.body);
      const isbnRaw = (parsed.isbn ?? '').trim();
      const isbnClean = isbnRaw.replace(/[-\s]/g, '').toUpperCase();
      const valid10 = isbnClean.length > 0 ? isValidIsbn10Checksum(isbnClean) : null;
      const valid13 = isbnClean.length > 0 ? isValidIsbn13Checksum(isbnClean) : null;

      const dateAvisos: string[] = [];
      const normalizedDate = parsed.dateInput
        ? normalizeDataPublicacao(parsed.dateInput, dateAvisos)
        : null;

      const pagesAvisos: string[] = [];
      const normalizedPages = parsed.pagesInput
        ? normalizePaginas(parsed.pagesInput, pagesAvisos)
        : null;

      res.json({
        isbn: isbnRaw
          ? {
              cleaned: isbnClean,
              validIsbn10: valid10,
              validIsbn13: valid13,
              convertedTo13: valid10 ? isbn10To13(isbnClean) : null,
              convertedTo10: valid13 ? isbn13To10(isbnClean) : null,
            }
          : null,
        date: parsed.dateInput
          ? {
              normalized: normalizedDate,
              avisos: dateAvisos,
            }
          : null,
        pages: parsed.pagesInput
          ? {
              normalized: normalizedPages,
              avisos: pagesAvisos,
            }
          : null,
        bundleFilter: parsed.titleInput
          ? {
              isRejectedBundle: isMultiBookBundle(parsed.titleInput),
            }
          : null,
        urlDp: parsed.urlInput
          ? {
              extractedDp: extractDpFromUrl(parsed.urlInput),
            }
          : null,
      });
    } catch (err) {
      const formatted = formatErrorResponse(err);
      res.status(formatted.status).json(formatted.body);
    }
  });

  app.get('/api/cache/stats', async (_req, res) => {
    try {
      const stats = await booksClient.getCacheStats();
      res.json(stats);
    } catch (err) {
      const formatted = formatErrorResponse(err);
      res.status(formatted.status).json(formatted.body);
    }
  });

  app.post('/api/cache/clear', async (_req, res) => {
    try {
      await booksClient.clearCache();
      booksClient.resetSession();
      const stats = await booksClient.getCacheStats();
      res.json({ cleared: true, stats });
    } catch (err) {
      const formatted = formatErrorResponse(err);
      res.status(formatted.status).json(formatted.body);
    }
  });

  app.get('/api/package/files', async (_req, res) => {
    try {
      const files = await loadPackageFiles();
      res.json({
        packageName: '@folio/amazon-books-br',
        version: '2.0.0',
        files,
      });
    } catch (err) {
      const formatted = formatErrorResponse(err);
      res.status(formatted.status).json(formatted.body);
    }
  });

  app.get('/api/package/download', async (_req, res) => {
    try {
      const files = await loadPackageFiles();
      const zip = new JSZip();
      const root = zip.folder('amazon-books-br');

      if (root) {
        for (const file of files) {
          root.file(file.name, file.content);
        }
      }

      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="folio-amazon-books-br-v2.zip"'
      );
      res.send(buffer);
    } catch (err) {
      const formatted = formatErrorResponse(err);
      res.status(formatted.status).json(formatted.body);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Folio server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
