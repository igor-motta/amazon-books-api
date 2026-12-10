import {
  AMAZON_BR_BASE_URL,
  AMAZON_BR_DOMAIN,
  DEFAULT_LANGUAGE_ID,
  getLanguage,
  normalizeLanguageName,
} from './locales.ts';
import type { IdiomaId } from './locales.ts';
import { SilentLogger } from './logger.ts';
import type { LoggerAdapter } from './logger.ts';
import { cleanText, normalizeDataPublicacao, validateCoverUrl } from './parser.ts';
import {
  isbn10To13,
  isbn13To10,
  isValidIsbn10Checksum,
  isValidIsbn13Checksum,
} from './schema.ts';
import type { EnvelopeDetalhes, ItemBusca } from './schema.ts';

export interface FallbackContext {
  titulo?: string | null;
  autor?: string | null;
  timeoutMs?: number;
  logger?: LoggerAdapter;
}

interface GoogleBookVolumeInfo {
  title?: string;
  subtitle?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  pageCount?: number;
  language?: string;
  printType?: string;
  imageLinks?: {
    extraLarge?: string;
    large?: string;
    medium?: string;
    thumbnail?: string;
    smallThumbnail?: string;
  };
  industryIdentifiers?: Array<{
    type?: string;
    identifier?: string;
  }>;
}

interface GoogleBooksItem {
  id?: string;
  volumeInfo?: GoogleBookVolumeInfo;
}

interface BrasilApiResponse {
  isbn?: string;
  title?: string;
  authors?: string[];
  publisher?: string;
  year?: number;
  format?: string;
  page_count?: number;
  cover_url?: string;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2);
}

/**
 * Pontua a similaridade entre o livro buscado (título/autor) e um candidato retornado pelo Google Books,
 * evitando falsos positivos ao resolver ASINs Kindle (B0...) por metadados.
 */
function scoreVolumeMatch(
  candidate: GoogleBookVolumeInfo,
  targetTitle: string,
  targetAuthor?: string | null
): number {
  const targetTokens = new Set(tokenize(targetTitle));
  if (targetTokens.size === 0) return 0;

  const candidateTitle = `${candidate.title ?? ''} ${candidate.subtitle ?? ''}`;
  const candidateTokens = new Set(tokenize(candidateTitle));

  let overlap = 0;
  for (const token of targetTokens) {
    if (candidateTokens.has(token)) overlap += 1;
  }

  let score = overlap / targetTokens.size;

  if (targetAuthor && Array.isArray(candidate.authors) && candidate.authors.length > 0) {
    const authorTokens = new Set(tokenize(targetAuthor));
    const candAuthorTokens = new Set(tokenize(candidate.authors.join(' ')));
    let authorOverlap = 0;
    for (const token of authorTokens) {
      if (candAuthorTokens.has(token)) authorOverlap += 1;
    }
    if (authorTokens.size > 0) {
      score += (authorOverlap / authorTokens.size) * 0.45;
    }
  }

  return score;
}

function normalizeGoogleCover(imageLinks?: GoogleBookVolumeInfo['imageLinks']): string | null {
  const raw =
    imageLinks?.large ||
    imageLinks?.medium ||
    imageLinks?.thumbnail ||
    imageLinks?.smallThumbnail ||
    null;

  if (!raw) return null;
  const httpsUrl = raw.replace(/^http:\/\//i, 'https://').replace(/&edge=curl/gi, '');
  return validateCoverUrl(httpsUrl);
}

function normalizeBrasilFormat(format?: string | null): string | null {
  const cleaned = cleanText(format)?.toUpperCase();
  if (!cleaned) return null;
  if (cleaned === 'PHYSICAL') return 'Livro Físico';
  if (cleaned === 'DIGITAL') return 'Digital';
  return cleanText(format);
}

function buildGoogleVolumeEnvelope(
  info: GoogleBookVolumeInfo,
  dp: string,
  idiomaBusca: IdiomaId,
  fonteDetalhes: string,
  avisos: string[]
): EnvelopeDetalhes {
  const identifiers = info.industryIdentifiers ?? [];
  const rawIsbn10 = identifiers.find((i) => i.type === 'ISBN_10')?.identifier ?? null;
  const rawIsbn13 = identifiers.find((i) => i.type === 'ISBN_13')?.identifier ?? null;

  let isbn10 = rawIsbn10 && isValidIsbn10Checksum(rawIsbn10) ? rawIsbn10.toUpperCase() : null;
  let isbn13 = rawIsbn13 && isValidIsbn13Checksum(rawIsbn13) ? rawIsbn13 : null;

  if (!isbn10 && isValidIsbn10Checksum(dp)) {
    isbn10 = dp;
  }
  if (!isbn13 && isbn10) {
    isbn13 = isbn10To13(isbn10);
  }
  if (!isbn10 && isbn13) {
    isbn10 = isbn13To10(isbn13);
  }

  const dataPublicacao = normalizeDataPublicacao(info.publishedDate, avisos);
  const isKindleAsin = /^B0[A-Z0-9]{8}$/i.test(dp);

  const dados = {
    dp,
    titulo: cleanText(info.title),
    autor: Array.isArray(info.authors) ? cleanText(info.authors.join(', ')) : null,
    capa: normalizeGoogleCover(info.imageLinks),
    formato: isKindleAsin ? 'eBook Kindle (via fallback)' : null,
    numeroPaginas:
      typeof info.pageCount === 'number' && info.pageCount > 0 ? info.pageCount : null,
    idioma: normalizeLanguageName(info.language),
    editora: cleanText(info.publisher),
    dataPublicacao,
    idadeLeitura: null,
    isbn10,
    isbn13,
    outrasEdicoes: [],
  };

  const camposAusentes = Object.entries(dados)
    .filter(([key, value]) => key !== 'outrasEdicoes' && value === null)
    .map(([key]) => key);

  return {
    dados,
    meta: {
      dpConsultado: dp,
      urlConsultada: `${AMAZON_BR_BASE_URL}/dp/${dp}`,
      idiomaBusca,
      dominio: AMAZON_BR_DOMAIN,
      origem: 'google-books',
      fonteDetalhes,
      camposAusentes,
      avisos,
    },
  };
}

async function fetchBrasilApiByIsbn(
  isbn: string,
  idiomaBusca: IdiomaId,
  timeoutMs: number,
  log: LoggerAdapter
): Promise<EnvelopeDetalhes | null> {
  const url = `https://brasilapi.com.br/api/isbn/v1/${encodeURIComponent(isbn)}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      log.warn('BrasilAPI retornou status não-OK', { isbn, status: res.status });
      return null;
    }

    const data = (await res.json()) as BrasilApiResponse;
    const avisos = [
      'Dados recuperados via fallback BrasilAPI após indisponibilidade/bloqueio da Amazon',
    ];

    const isbn10 = isValidIsbn10Checksum(isbn) ? isbn : null;
    const rawIsbn13 = data.isbn?.replace(/[-\s]/g, '') ?? null;
    const isbn13 =
      rawIsbn13 && isValidIsbn13Checksum(rawIsbn13)
        ? rawIsbn13
        : isbn10
          ? isbn10To13(isbn10)
          : null;

    let dataPublicacao: string | null = null;
    if (typeof data.year === 'number' && data.year >= 1450 && data.year <= 2100) {
      dataPublicacao = `${data.year}-01-01`;
      avisos.push(
        `BrasilAPI informou apenas o ano (${data.year}); dataPublicacao aproximada para ${dataPublicacao}`
      );
    }

    const dados = {
      dp: isbn,
      titulo: cleanText(data.title),
      autor: Array.isArray(data.authors) ? cleanText(data.authors.join(', ')) : null,
      capa: validateCoverUrl(data.cover_url, avisos),
      formato: normalizeBrasilFormat(data.format),
      numeroPaginas:
        typeof data.page_count === 'number' && data.page_count > 0 ? data.page_count : null,
      // Não fixa "Português" cegamente quando a consulta é em outro idioma
      idioma: idiomaBusca === 'pt-BR' ? 'Português' : null,
      editora: cleanText(data.publisher),
      dataPublicacao,
      idadeLeitura: null,
      isbn10,
      isbn13,
      outrasEdicoes: [],
    };

    const camposAusentes = Object.entries(dados)
      .filter(([key, value]) => key !== 'outrasEdicoes' && value === null)
      .map(([key]) => key);

    return {
      dados,
      meta: {
        dpConsultado: isbn,
        urlConsultada: `${AMAZON_BR_BASE_URL}/dp/${isbn}`,
        idiomaBusca,
        dominio: AMAZON_BR_DOMAIN,
        origem: 'brasilapi',
        fonteDetalhes: 'brasilapi_isbn_v1',
        camposAusentes,
        avisos,
      },
    };
  } catch (err) {
    log.warn('Erro ao consultar BrasilAPI', {
      isbn,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

async function fetchGoogleBooksByIsbn(
  isbn: string,
  idiomaBusca: IdiomaId,
  timeoutMs: number,
  log: LoggerAdapter
): Promise<EnvelopeDetalhes | null> {
  const url = `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(isbn)}&maxResults=3`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      log.warn('Google Books (ISBN) retornou status não-OK', { isbn, status: res.status });
      return null;
    }

    const json = (await res.json()) as { items?: GoogleBooksItem[] };
    const info = json.items?.[0]?.volumeInfo;
    if (!info) return null;

    const avisos = [
      'Dados recuperados via fallback Google Books API (ISBN) após indisponibilidade/bloqueio da Amazon',
    ];

    return buildGoogleVolumeEnvelope(info, isbn, idiomaBusca, 'google_books_isbn', avisos);
  } catch (err) {
    log.warn('Erro ao consultar Google Books por ISBN', {
      isbn,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

async function fetchGoogleBooksByMetadata(
  dp: string,
  titulo: string,
  autor: string | null | undefined,
  idiomaBusca: IdiomaId,
  timeoutMs: number,
  log: LoggerAdapter
): Promise<EnvelopeDetalhes | null> {
  const langConfig = getLanguage(idiomaBusca);
  const queryParts = [`intitle:${titulo.trim()}`];
  if (autor && autor.trim()) {
    const firstAuthor = autor.split(',')[0].trim();
    if (firstAuthor) queryParts.push(`inauthor:${firstAuthor}`);
  }

  const params = new URLSearchParams({
    q: queryParts.join(' '),
    maxResults: '5',
  });
  if (langConfig.isoCode) {
    params.set('langRestrict', langConfig.isoCode);
  }

  const url = `https://www.googleapis.com/books/v1/volumes?${params.toString()}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      log.warn('Google Books (metadados Kindle) retornou status não-OK', {
        dp,
        status: res.status,
      });
      return null;
    }

    const json = (await res.json()) as { items?: GoogleBooksItem[] };
    const candidates = (json.items ?? [])
      .map((item) => item.volumeInfo)
      .filter((v): v is GoogleBookVolumeInfo => Boolean(v?.title));

    if (candidates.length === 0) return null;

    const ranked = candidates
      .map((candidate) => ({
        candidate,
        score: scoreVolumeMatch(candidate, titulo, autor),
      }))
      .sort((a, b) => b.score - a.score);

    const best = ranked[0];
    if (!best || best.score < 0.5) {
      log.warn('Nenhum candidato do Google Books atingiu similaridade mínima para ASIN Kindle', {
        dp,
        titulo,
        bestScore: best?.score ?? 0,
      });
      return null;
    }

    const avisos = [
      `ASIN "${dp}" não é ISBN-10 (edição Kindle/digital); dados recuperados via Google Books por correspondência de título/autor (similaridade ${Math.round(best.score * 100)}%)`,
    ];

    return buildGoogleVolumeEnvelope(
      best.candidate,
      dp,
      idiomaBusca,
      'google_books_title_author_match',
      avisos
    );
  } catch (err) {
    log.warn('Erro ao consultar Google Books por título/autor', {
      dp,
      titulo,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

interface OpenLibraryDoc {
  title?: string;
  author_name?: string[];
  cover_i?: number;
  first_publish_year?: number;
  isbn?: string[];
  number_of_pages_median?: number;
  publisher?: string[];
  language?: string[];
}

function pickBestIsbnPair(
  isbns: string[] = [],
  preferredPrefixes: string[] = ['85', '65']
): {
  isbn10: string | null;
  isbn13: string | null;
} {
  const valid10: string[] = [];
  const valid13: string[] = [];

  for (const raw of isbns) {
    const clean = raw.replace(/[-\s]/g, '').toUpperCase();
    if (isValidIsbn10Checksum(clean)) valid10.push(clean);
    else if (isValidIsbn13Checksum(clean)) valid13.push(clean);
  }

  const pickPreferred10 = (list: string[]) => {
    for (const prefix of preferredPrefixes) {
      const found = list.find((i) => i.startsWith(prefix));
      if (found) return found;
    }
    return list[0] ?? null;
  };

  const pickPreferred13 = (list: string[]) => {
    for (const prefix of preferredPrefixes) {
      const found = list.find((i) => i.startsWith(`978${prefix}`) || i.startsWith(`979${prefix}`));
      if (found) return found;
    }
    return list[0] ?? null;
  };

  let isbn10: string | null = pickPreferred10(valid10);
  let isbn13: string | null = pickPreferred13(valid13);

  if (!isbn10 && isbn13) isbn10 = isbn13To10(isbn13);
  if (!isbn13 && isbn10) isbn13 = isbn10To13(isbn10);

  return { isbn10, isbn13 };
}

function scoreOpenLibraryDoc(
  doc: OpenLibraryDoc,
  targetTitle: string,
  targetAuthor?: string | null
): number {
  return scoreVolumeMatch(
    { title: doc.title, authors: doc.author_name },
    targetTitle,
    targetAuthor
  );
}

async function fetchOpenLibraryByMetadata(
  dp: string,
  titulo: string,
  autor: string | null | undefined,
  idiomaBusca: IdiomaId,
  timeoutMs: number,
  log: LoggerAdapter
): Promise<EnvelopeDetalhes | null> {
  const langConfig = getLanguage(idiomaBusca);
  const query = [titulo.trim(), autor ? autor.split(',')[0].trim() : '']
    .filter(Boolean)
    .join(' ');

  const params = new URLSearchParams({
    q: query,
    limit: '6',
    fields:
      'title,author_name,cover_i,first_publish_year,isbn,number_of_pages_median,publisher,language',
  });
  if (langConfig.iso639_2) {
    params.set('language', langConfig.iso639_2);
  }

  const url = `https://openlibrary.org/search.json?${params.toString()}`;

  try {
    let res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      log.warn('Open Library (metadados) retornou status não-OK', { dp, status: res.status });
      return null;
    }

    let json = (await res.json()) as { docs?: OpenLibraryDoc[] };
    let docs = (json.docs ?? []).filter((d) => Boolean(d.title));

    // Se o filtro estrito de idioma não encontrar resultados, tenta sem filtro de idioma
    if (docs.length === 0 && langConfig.iso639_2) {
      params.delete('language');
      res = await fetch(`https://openlibrary.org/search.json?${params.toString()}`, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) {
        json = (await res.json()) as { docs?: OpenLibraryDoc[] };
        docs = (json.docs ?? []).filter((d) => Boolean(d.title));
      }
    }

    if (docs.length === 0) return null;

    const ranked = docs
      .map((doc) => ({ doc, score: scoreOpenLibraryDoc(doc, titulo, autor) }))
      .sort((a, b) => b.score - a.score);

    const best = ranked[0];
    if (!best || best.score < 0.35) {
      return null;
    }

    const doc = best.doc;
    const { isbn10, isbn13 } = pickBestIsbnPair(doc.isbn, langConfig.isbnPrefixes);
    const isKindleAsin = /^B0[A-Z0-9]{8}$/i.test(dp);
    const avisos = [
      `ASIN "${dp}" resolvido via Open Library por correspondência de título/autor (similaridade ${Math.round(Math.min(1, best.score) * 100)}%)`,
    ];

    let dataPublicacao: string | null = null;
    if (
      typeof doc.first_publish_year === 'number' &&
      doc.first_publish_year >= 1450 &&
      doc.first_publish_year <= 2100
    ) {
      dataPublicacao = `${doc.first_publish_year}-01-01`;
      avisos.push(
        `Open Library informou apenas o ano (${doc.first_publish_year}); dataPublicacao aproximada para ${dataPublicacao}`
      );
    }

    const capa =
      typeof doc.cover_i === 'number'
        ? validateCoverUrl(`https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`, avisos)
        : null;

    const langRaw = Array.isArray(doc.language) ? doc.language[0] : null;
    const dados = {
      dp,
      titulo: cleanText(doc.title) ?? cleanText(titulo),
      autor: Array.isArray(doc.author_name)
        ? cleanText(doc.author_name.slice(0, 3).join(', '))
        : cleanText(autor),
      capa,
      formato: isKindleAsin ? 'eBook Kindle (via fallback)' : null,
      numeroPaginas:
        typeof doc.number_of_pages_median === 'number' && doc.number_of_pages_median > 0
          ? doc.number_of_pages_median
          : null,
      idioma:
        normalizeLanguageName(langRaw) ?? (langConfig.id !== 'all' ? langConfig.nome : null),
      editora: Array.isArray(doc.publisher) ? cleanText(doc.publisher[0]) : null,
      dataPublicacao,
      idadeLeitura: null,
      isbn10: isbn10 ?? (isValidIsbn10Checksum(dp) ? dp : null),
      isbn13,
      outrasEdicoes: [],
    };

    const camposAusentes = Object.entries(dados)
      .filter(([key, value]) => key !== 'outrasEdicoes' && value === null)
      .map(([key]) => key);

    return {
      dados,
      meta: {
        dpConsultado: dp,
        urlConsultada: `${AMAZON_BR_BASE_URL}/dp/${dp}`,
        idiomaBusca,
        dominio: AMAZON_BR_DOMAIN,
        origem: 'open-library',
        fonteDetalhes: 'open_library_title_author_match',
        camposAusentes,
        avisos,
      },
    };
  } catch (err) {
    log.warn('Erro ao consultar Open Library por título/autor', {
      dp,
      titulo,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export async function searchBooksViaOpenLibrary(
  termo: string,
  idiomaBusca: IdiomaId = DEFAULT_LANGUAGE_ID,
  options: { limit?: number; timeoutMs?: number; logger?: LoggerAdapter } = {}
): Promise<ItemBusca[]> {
  const langConfig = getLanguage(idiomaBusca);
  const limit = Math.max(1, Math.min(options.limit ?? 10, 20));
  const timeoutMs = options.timeoutMs ?? 10000;
  const log = options.logger ?? new SilentLogger();

  const params = new URLSearchParams({
    q: termo.trim() || langConfig.defaultSearchTerm,
    limit: String(Math.min(limit * 2, 24)),
    fields: 'title,author_name,cover_i,isbn',
  });
  if (langConfig.iso639_2) {
    params.set('language', langConfig.iso639_2);
  }

  const url = `https://openlibrary.org/search.json?${params.toString()}`;

  try {
    let res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      log.warn('Fallback de busca Open Library retornou status não-OK', { status: res.status });
      return [];
    }

    let json = (await res.json()) as { docs?: OpenLibraryDoc[] };
    if ((!json.docs || json.docs.length === 0) && langConfig.iso639_2) {
      params.delete('language');
      res = await fetch(`https://openlibrary.org/search.json?${params.toString()}`, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) {
        json = (await res.json()) as { docs?: OpenLibraryDoc[] };
      }
    }

    const seen = new Set<string>();
    const results: ItemBusca[] = [];

    for (const doc of json.docs ?? []) {
      if (results.length >= limit) break;
      if (!doc.title) continue;

      const { isbn10 } = pickBestIsbnPair(doc.isbn, langConfig.isbnPrefixes);
      if (!isbn10 || seen.has(isbn10)) continue;
      seen.add(isbn10);

      const capa =
        typeof doc.cover_i === 'number'
          ? validateCoverUrl(`https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`)
          : null;

      results.push({
        dp: isbn10,
        titulo: cleanText(doc.title) ?? doc.title,
        autor: Array.isArray(doc.author_name)
          ? cleanText(doc.author_name.slice(0, 3).join(', '))
          : null,
        capa,
        url: `${AMAZON_BR_BASE_URL}/dp/${isbn10}`,
        origem: 'open-library',
      });
    }

    return results;
  } catch (err) {
    log.warn('Falha no fallback de busca Open Library', {
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

export async function fetchFromPublicIsbnApis(
  dp: string,
  idiomaBusca: IdiomaId = DEFAULT_LANGUAGE_ID,
  context: FallbackContext = {}
): Promise<EnvelopeDetalhes | null> {
  const normalizedDp = dp.trim().toUpperCase();
  const timeoutMs = context.timeoutMs ?? 10000;
  const log = context.logger ?? new SilentLogger();

  // Caminho 1: DP é um ISBN-10 válido com dígito verificador real
  if (isValidIsbn10Checksum(normalizedDp)) {
    log.info('Consultando APIs públicas de ISBN como fallback', {
      isbn: normalizedDp,
      idiomaBusca,
    });

    const strategies =
      idiomaBusca === 'pt-BR' || idiomaBusca === 'all'
        ? [
            () => fetchBrasilApiByIsbn(normalizedDp, idiomaBusca, timeoutMs, log),
            () => fetchGoogleBooksByIsbn(normalizedDp, idiomaBusca, timeoutMs, log),
          ]
        : [
            () => fetchGoogleBooksByIsbn(normalizedDp, idiomaBusca, timeoutMs, log),
            () => fetchBrasilApiByIsbn(normalizedDp, idiomaBusca, timeoutMs, log),
          ];

    for (const runStrategy of strategies) {
      const result = await runStrategy();
      if (result) return result;
    }
  }

  // Caminho 2: ASIN Kindle (B0...) ou ISBN ausente -> Google Books por título/autor -> Open Library
  if (context.titulo && context.titulo.trim()) {
    log.info('Acionando fallback inteligente por título/autor (Google Books -> Open Library)', {
      dp: normalizedDp,
      titulo: context.titulo,
      autor: context.autor ?? null,
    });

    const googleMatch = await fetchGoogleBooksByMetadata(
      normalizedDp,
      context.titulo,
      context.autor,
      idiomaBusca,
      timeoutMs,
      log
    );
    if (googleMatch) return googleMatch;

    return fetchOpenLibraryByMetadata(
      normalizedDp,
      context.titulo,
      context.autor,
      idiomaBusca,
      timeoutMs,
      log
    );
  }

  log.warn(
    'DP não é ISBN-10 válido e não há contexto de título/autor para fallback de ASIN Kindle',
    { dp: normalizedDp }
  );
  return null;
}

/**
 * Fallback de busca de catálogo via Google Books com segundo nível Open Library
 * quando Google Books sofre limite de cota (429) em IPs compartilhados.
 */
export async function searchBooksViaGoogleBooks(
  termo: string,
  idiomaBusca: IdiomaId = DEFAULT_LANGUAGE_ID,
  options: { limit?: number; timeoutMs?: number; logger?: LoggerAdapter } = {}
): Promise<ItemBusca[]> {
  const langConfig = getLanguage(idiomaBusca);
  const limit = Math.max(1, Math.min(options.limit ?? 10, 20));
  const timeoutMs = options.timeoutMs ?? 10000;
  const log = options.logger ?? new SilentLogger();

  const params = new URLSearchParams({
    q: termo.trim() || langConfig.defaultSearchTerm,
    maxResults: String(Math.min(limit * 2, 25)),
    printType: 'books',
  });
  if (langConfig.isoCode) {
    params.set('langRestrict', langConfig.isoCode);
  }

  const url = `https://www.googleapis.com/books/v1/volumes?${params.toString()}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      log.warn('Fallback de busca Google Books retornou status não-OK; recorrendo à Open Library', {
        status: res.status,
      });
      return searchBooksViaOpenLibrary(termo, idiomaBusca, options);
    }

    const json = (await res.json()) as { items?: GoogleBooksItem[] };
    const seen = new Set<string>();
    const results: ItemBusca[] = [];

    for (const item of json.items ?? []) {
      if (results.length >= limit) break;
      const info = item.volumeInfo;
      if (!info?.title) continue;

      const identifiers = info.industryIdentifiers ?? [];
      const rawIsbn10 = identifiers.find((i) => i.type === 'ISBN_10')?.identifier ?? null;
      const rawIsbn13 = identifiers.find((i) => i.type === 'ISBN_13')?.identifier ?? null;

      let dp: string | null = null;
      if (rawIsbn10 && isValidIsbn10Checksum(rawIsbn10)) {
        dp = rawIsbn10.toUpperCase();
      } else if (rawIsbn13 && isValidIsbn13Checksum(rawIsbn13)) {
        dp = isbn13To10(rawIsbn13);
      }

      if (!dp || seen.has(dp)) continue;
      seen.add(dp);

      results.push({
        dp,
        titulo: cleanText(info.title) ?? info.title,
        autor: Array.isArray(info.authors) ? cleanText(info.authors.join(', ')) : null,
        capa: normalizeGoogleCover(info.imageLinks),
        url: `${AMAZON_BR_BASE_URL}/dp/${dp}`,
        origem: 'google-books',
      });
    }

    if (results.length === 0) {
      return searchBooksViaOpenLibrary(termo, idiomaBusca, options);
    }

    return results;
  } catch (err) {
    log.warn('Falha no fallback de busca Google Books; recorrendo à Open Library', {
      error: err instanceof Error ? err.message : String(err),
    });
    return searchBooksViaOpenLibrary(termo, idiomaBusca, options);
  }
}
