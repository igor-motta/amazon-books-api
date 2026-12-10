import { fetchHtml, AmazonBlockError } from './http.js';
import { parseSearchResults, parseProductDetails } from './parser.js';
import { fetchFromPublicIsbnApis } from './fallbackApi.js';
import {
  AMAZON_BR_BASE_URL,
  getLanguage,
  buildSearchTermWithLanguage,
} from './locales.js';
import { DpSchema, ListaBuscaSchema, EnvelopeDetalhesSchema } from './schema.js';
import { logger } from './logger.js';

let lastSearchUrl = null;

function resolveProductTarget(dpOrItem, options = {}) {
  const isObjectInput = typeof dpOrItem === 'object' && dpOrItem !== null;
  const rawDp = isObjectInput ? dpOrItem.dp : dpOrItem;
  const dp = DpSchema.parse(rawDp);

  const candidateUrl =
    options.productUrl ||
    options.url ||
    (isObjectInput ? dpOrItem.url : null);

  let productUrl = `${AMAZON_BR_BASE_URL}/dp/${dp}`;
  let hasSearchParams = false;

  if (candidateUrl) {
    try {
      const parsed = new URL(candidateUrl, AMAZON_BR_BASE_URL);
      parsed.hash = '';
      productUrl = parsed.toString();
      hasSearchParams = parsed.search.length > 1;
    } catch {
      logger.warn('URL candidata inválida; usando URL limpa /dp/', { candidateUrl, dp });
    }
  }

  // Só envia Referer da busca se a URL também carregar os parâmetros da busca;
  // caso contrário usa a home para evitar inconsistência de origem no WAF
  const referer =
    options.referer ||
    (hasSearchParams && lastSearchUrl ? lastSearchUrl : `${AMAZON_BR_BASE_URL}/`);

  return { dp, productUrl, referer, hasSearchParams };
}

export async function buscarLivros(termo, options = {}) {
  const langConfig = getLanguage(options.idioma || options.lang);
  const termoFinal = buildSearchTermWithLanguage(termo, langConfig);
  const searchUrl = `${AMAZON_BR_BASE_URL}/s?k=${encodeURIComponent(termoFinal)}&i=stripbooks`;

  lastSearchUrl = searchUrl;

  logger.info('Iniciando Parte 1: busca de livros na Amazon Brasil', {
    termoOriginal: termo || langConfig.defaultSearchTerm,
    termoFinal,
    idioma: langConfig.id,
    searchUrl,
  });

  const html = await fetchHtml(searchUrl, {
    cacheNamespace: 'search',
    cacheKey: `${langConfig.id}:${termoFinal}`,
    referer: `${AMAZON_BR_BASE_URL}/`,
    noCache: options.noCache,
  });

  const brutos = parseSearchResults(html);
  const validados = ListaBuscaSchema.parse(brutos);

  if (validados.length === 0) {
    logger.saveHtmlSnapshot(`search-empty-${langConfig.id}`, html);
    logger.warn('Nenhum resultado válido encontrado após parse e validação', {
      termoFinal,
      idioma: langConfig.id,
    });
  }

  return validados;
}

export async function buscarDetalhesPorDp(dpOrItem, options = {}) {
  const langConfig = getLanguage(options.idioma || options.lang);
  const { dp, productUrl, referer, hasSearchParams } = resolveProductTarget(dpOrItem, options);
  const apiFallback = options.apiFallback ?? process.argv.includes('--api-fallback');

  logger.info('Iniciando Parte 2: detalhes do produto na Amazon Brasil', {
    dp,
    idiomaBusca: langConfig.id,
    productUrl,
    hasSearchParams,
    referer,
  });

  try {
    const html = await fetchHtml(productUrl, {
      cacheNamespace: 'product',
      cacheKey: dp,
      referer,
      noCache: options.noCache,
    });

    const parsedEnvelope = parseProductDetails(html, dp, langConfig.id);
    parsedEnvelope.meta.urlConsultada = productUrl;

    const validEnvelope = EnvelopeDetalhesSchema.parse(parsedEnvelope);

    if (validEnvelope.meta.avisos.length > 0) {
      logger.warn('Avisos registrados durante extração/validação', {
        dp,
        avisos: validEnvelope.meta.avisos,
      });
    }

    return validEnvelope;
  } catch (err) {
    if (err instanceof AmazonBlockError && apiFallback) {
      logger.warn(`Bloqueio na Amazon (${err.tipo}); tentando fallback em APIs públicas de ISBN`, {
        dp,
        idiomaBusca: langConfig.id,
      });
      const fallbackResult = await fetchFromPublicIsbnApis(dp, langConfig.id);
      if (fallbackResult) {
        return EnvelopeDetalhesSchema.parse(fallbackResult);
      }
    }
    throw err;
  }
}