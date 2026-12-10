import { AMAZON_BR_DOMAIN, DEFAULT_LANGUAGE_ID } from './locales.js';
import { logger } from './logger.js';
import { cleanText, normalizeDataPublicacao } from './parser.js';

function isValidIsbn10(dp) {
  return /^[0-9]{9}[0-9X]$/i.test(dp);
}

function isbn10To13(isbn10) {
  const core = `978${isbn10.slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number.parseInt(core[i], 10) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return `${core}${check}`;
}

async function fetchBrasilApi(isbn) {
  const url = `https://brasilapi.com.br/api/isbn/v1/${isbn}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return null;
  const data = await res.json();

  const avisos = ['Dados recuperados via fallback BrasilAPI devido a bloqueio/erro na Amazon'];
  const isbn10 = isbn.length === 10 ? isbn : null;
  const isbn13 =
    data.isbn && data.isbn.length === 13
      ? data.isbn
      : isbn10
        ? isbn10To13(isbn10)
        : null;

  return {
    origem: 'brasilapi',
    fonteDetalhes: 'brasilapi_isbn_v1',
    dados: {
      dp: isbn,
      titulo: cleanText(data.title),
      autor: Array.isArray(data.authors) ? cleanText(data.authors.join(', ')) : null,
      capa: cleanText(data.cover_url),
      formato: cleanText(data.format),
      numeroPaginas:
        typeof data.page_count === 'number' && data.page_count > 0 ? data.page_count : null,
      idioma: 'Português',
      editora: cleanText(data.publisher),
      dataPublicacao: data.year ? `${data.year}-01-01` : null,
      idadeLeitura: null,
      isbn10,
      isbn13,
      outrasEdicoes: [],
    },
    avisos,
  };
}

async function fetchGoogleBooks(isbn) {
  const url = `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return null;
  const json = await res.json();
  const info = json.items?.[0]?.volumeInfo;
  if (!info) return null;

  const avisos = ['Dados recuperados via fallback Google Books API devido a bloqueio/erro na Amazon'];
  const identifiers = info.industryIdentifiers || [];
  const isbn10 =
    identifiers.find((i) => i.type === 'ISBN_10')?.identifier ||
    (isbn.length === 10 ? isbn : null);
  const isbn13 =
    identifiers.find((i) => i.type === 'ISBN_13')?.identifier ||
    (isbn10 ? isbn10To13(isbn10) : null);

  let dataPublicacao = null;
  if (info.publishedDate) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(info.publishedDate)) {
      dataPublicacao = info.publishedDate;
    } else if (/^\d{4}-\d{2}$/.test(info.publishedDate)) {
      dataPublicacao = `${info.publishedDate}-01`;
    } else if (/^\d{4}$/.test(info.publishedDate)) {
      dataPublicacao = `${info.publishedDate}-01-01`;
    } else {
      dataPublicacao = normalizeDataPublicacao(info.publishedDate, avisos);
    }
  }

  const rawThumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || null;
  const capa = rawThumb ? rawThumb.replace(/^http:\/\//i, 'https://') : null;

  return {
    origem: 'google-books',
    fonteDetalhes: 'google_books_volumes',
    dados: {
      dp: isbn,
      titulo: cleanText(info.title),
      autor: Array.isArray(info.authors) ? cleanText(info.authors.join(', ')) : null,
      capa,
      formato: null,
      numeroPaginas:
        typeof info.pageCount === 'number' && info.pageCount > 0 ? info.pageCount : null,
      idioma: cleanText(info.language),
      editora: cleanText(info.publisher),
      dataPublicacao,
      idadeLeitura: null,
      isbn10,
      isbn13,
      outrasEdicoes: [],
    },
    avisos,
  };
}

export async function fetchFromPublicIsbnApis(dp, idiomaBusca = DEFAULT_LANGUAGE_ID) {
  const normalizedDp = dp.trim().toUpperCase();
  if (!isValidIsbn10(normalizedDp)) {
    logger.warn('DP não corresponde a um ISBN-10 válido; fallback de API pública ignorado', {
      dp: normalizedDp,
    });
    return null;
  }

  logger.info('Consultando APIs públicas de ISBN como fallback', {
    isbn: normalizedDp,
    idiomaBusca,
  });

  const strategies =
    idiomaBusca === 'pt-BR'
      ? [() => fetchBrasilApi(normalizedDp), () => fetchGoogleBooks(normalizedDp)]
      : [() => fetchGoogleBooks(normalizedDp), () => fetchBrasilApi(normalizedDp)];

  let result = null;
  for (const fn of strategies) {
    result = await fn().catch(() => null);
    if (result) break;
  }

  if (!result) return null;

  const camposAusentes = Object.entries(result.dados)
    .filter(([key, value]) => key !== 'outrasEdicoes' && value === null)
    .map(([key]) => key);

  return {
    dados: result.dados,
    meta: {
      dpConsultado: normalizedDp,
      idiomaBusca,
      dominio: AMAZON_BR_DOMAIN,
      origem: result.origem,
      fonteDetalhes: result.fonteDetalhes,
      camposAusentes,
      avisos: result.avisos,
    },
  };
}