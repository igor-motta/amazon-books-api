export {
  AmazonBooksClient,
  createAmazonBooksClient,
} from './client.ts';
export type {
  AmazonBooksClientConfig,
  ProductDetailsOptions,
  ProductTargetInput,
  SearchBooksOptions,
  SearchBooksResponse,
} from './client.ts';

export {
  FileCacheAdapter,
  MemoryCacheAdapter,
  DEFAULT_TTL_MS,
} from './cache.ts';
export type { CacheAdapter, CacheStats, FileCacheOptions, MemoryCacheOptions } from './cache.ts';

export {
  AmazonBlockError,
  CaptchaError,
  FetchCookieTransport,
  GotScrapingTransport,
  HttpSessionClient,
  detectAmazonBlock,
} from './http.ts';
export type {
  BrowserHookResult,
  FetchHtmlOptions,
  FetchHtmlResult,
  HttpResponsePayload,
  HttpSessionOptions,
  HttpTransport,
} from './http.ts';

export {
  fetchFromPublicIsbnApis,
  searchBooksViaGoogleBooks,
  searchBooksViaOpenLibrary,
} from './fallbackApi.ts';
export type { FallbackContext } from './fallbackApi.ts';

export {
  ALLOWED_AMAZON_HOSTS,
  AMAZON_BR_BASE_URL,
  AMAZON_BR_BOOKS_NODE_ID,
  AMAZON_BR_DOMAIN,
  AMAZON_BR_LANGUAGE_FACET_KEY,
  DEFAULT_LANGUAGE_ID,
  IDIOMAS,
  buildAmazonSearchUrl,
  buildSearchTermWithLanguage,
  getLanguage,
  getLanguageByBrowseBinId,
  normalizeLanguageName,
} from './locales.ts';
export type {
  BuiltAmazonSearchUrl,
  IdiomaId,
  LanguageConfig,
  LanguageFilterMode,
} from './locales.ts';

export { ConsoleLogger, SilentLogger, safeSerializeMeta } from './logger.ts';
export type { ConsoleLoggerOptions, LoggerAdapter } from './logger.ts';

export {
  applyAssociateTag,
  assertAllowedAmazonUrl,
  cleanText,
  extractAvailableLanguageFacets,
  extractDpFromUrl,
  isMultiBookBundle,
  normalizeAssociateTag,
  normalizeDataPublicacao,
  normalizePaginas,
  parseProductDetails,
  parseSearchResults,
  resolveAmazonUrl,
  safeDecodeURIComponent,
  validateCoverUrl,
} from './parser.ts';

export {
  DetalhesLivroDadosSchema,
  DpSchema,
  EnvelopeDetalhesSchema,
  IdiomaDisponivelSchema,
  IdiomaIdSchema,
  ItemBuscaSchema,
  LanguageFilterModeSchema,
  ListaBuscaSchema,
  OutraEdicaoSchema,
  SafeHttpUrlSchema,
  isValidCalendarDate,
  isValidIsbn10Checksum,
  isValidIsbn13Checksum,
  isbn10To13,
  isbn13To10,
} from './schema.ts';
export type {
  DetalhesLivroDados,
  EnvelopeDetalhes,
  IdiomaDisponivel,
  ItemBusca,
  OutraEdicao,
} from './schema.ts';
