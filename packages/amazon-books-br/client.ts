import type { CacheAdapter, CacheStats } from './cache.ts';
import { MemoryCacheAdapter } from './cache.ts';
import {
  fetchFromPublicIsbnApis,
  searchBooksViaGoogleBooks,
} from './fallbackApi.ts';
import { AmazonBlockError, HttpSessionClient } from './http.ts';
import type { BrowserHookResult, HttpTransport } from './http.ts';
import {
  AMAZON_BR_BASE_URL,
  buildAmazonSearchUrl,
  DEFAULT_LANGUAGE_ID,
  getLanguage,
} from './locales.ts';
import type { IdiomaId, LanguageFilterMode } from './locales.ts';
import { SilentLogger } from './logger.ts';
import type { LoggerAdapter } from './logger.ts';
import {
  applyAssociateTag,
  assertAllowedAmazonUrl,
  extractAvailableLanguageFacets,
  normalizeAssociateTag,
  parseProductDetails,
  parseSearchResults,
} from './parser.ts';
import { DpSchema, EnvelopeDetalhesSchema, ListaBuscaSchema } from './schema.ts';
import type { EnvelopeDetalhes, IdiomaDisponivel, ItemBusca } from './schema.ts';

export interface AmazonBooksClientConfig {
  defaultLanguage?: IdiomaId;
  defaultLanguageFilterMode?: LanguageFilterMode;
  associateTag?: string;
  cache?: CacheAdapter;
  logger?: LoggerAdapter;
  transport?: HttpTransport;
  timeoutMs?: number;
  maxRetries?: number;
  minDelayMs?: number;
  maxDelayMs?: number;
  apiFallback?: boolean;
  browserWarmupHook?: (targetUrl: string) => Promise<BrowserHookResult>;
  browserFallbackHook?: (targetUrl: string) => Promise<BrowserHookResult>;
}

export interface SearchBooksOptions {
  idioma?: string;
  lang?: string;
  languageFilterMode?: LanguageFilterMode;
  associateTag?: string | null;
  limit?: number;
  noCache?: boolean;
  maxRetries?: number;
  timeoutMs?: number;
  apiFallback?: boolean;
  forceFallback?: boolean;
  browserWarmup?: boolean;
  browserFallback?: boolean;
}

export interface SearchBooksResponse {
  itens: ItemBusca[];
  meta: {
    termoOriginal: string;
    termoConsultado: string;
    idiomaBusca: IdiomaId;
    filtroIdiomaModo: LanguageFilterMode;
    filtroIdiomaRh: string | null;
    idiomasDisponiveis: IdiomaDisponivel[];
    origem: 'amazon' | 'google-books' | 'open-library';
    cacheHit: boolean;
    tempoMs: number;
    avisos: string[];
  };
}

export type ProductTargetInput =
  | string
  | {
      dp: string;
      url?: string | null;
      titulo?: string | null;
      autor?: string | null;
    };

export interface ProductDetailsOptions {
  idioma?: string;
  lang?: string;
  associateTag?: string | null;
  productUrl?: string | null;
  url?: string | null;
  titulo?: string | null;
  autor?: string | null;
  referer?: string;
  noCache?: boolean;
  maxRetries?: number;
  timeoutMs?: number;
  apiFallback?: boolean;
  forceFallback?: boolean;
  browserWarmup?: boolean;
  browserFallback?: boolean;
}

export class AmazonBooksClient {
  private readonly defaultLanguage: IdiomaId;
  private readonly defaultLanguageFilterMode: LanguageFilterMode;
  private readonly defaultAssociateTag: string | null;
  private readonly defaultApiFallback: boolean;
  private readonly timeoutMs: number;
  private readonly logger: LoggerAdapter;
  private readonly http: HttpSessionClient;
  private lastSearchUrl: string | null = null;

  constructor(config: AmazonBooksClientConfig = {}) {
    this.defaultLanguage = config.defaultLanguage ?? DEFAULT_LANGUAGE_ID;
    this.defaultLanguageFilterMode = config.defaultLanguageFilterMode ?? 'facet';
    this.defaultAssociateTag = normalizeAssociateTag(config.associateTag);
    this.defaultApiFallback = config.apiFallback ?? true;
    this.timeoutMs = config.timeoutMs ?? 12000;
    this.logger = config.logger ?? new SilentLogger();
    this.http = new HttpSessionClient({
      cache: config.cache ?? new MemoryCacheAdapter(),
      logger: this.logger,
      transport: config.transport,
      timeoutMs: this.timeoutMs,
      maxRetries: config.maxRetries ?? 1,
      minDelayMs: config.minDelayMs ?? 300,
      maxDelayMs: config.maxDelayMs ?? 750,
      browserWarmupHook: config.browserWarmupHook,
      browserFallbackHook: config.browserFallbackHook,
    });
  }

  resetSession(): void {
    this.http.resetSession();
    this.lastSearchUrl = null;
  }

  async getCacheStats(): Promise<CacheStats> {
    return this.http.getCache().stats();
  }

  async clearCache(): Promise<void> {
    await this.http.getCache().clear();
  }

  private resolveProductTarget(dpOrItem: ProductTargetInput, options: ProductDetailsOptions) {
    const isObjectInput = typeof dpOrItem === 'object' && dpOrItem !== null;
    const rawDp = isObjectInput ? dpOrItem.dp : dpOrItem;
    const dp = DpSchema.parse(rawDp);

    const candidateUrl =
      options.productUrl || options.url || (isObjectInput ? dpOrItem.url : null);

    let productUrl = `${AMAZON_BR_BASE_URL}/dp/${dp}`;
    let hasSearchParams = false;

    if (candidateUrl) {
      try {
        const parsed = assertAllowedAmazonUrl(candidateUrl);
        productUrl = parsed.toString();
        hasSearchParams = parsed.search.length > 1;
      } catch (err) {
        this.logger.warn('URL candidata rejeitada na validação de domínio; usando /dp/ seguro', {
          candidateUrl,
          dp,
          reason: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const referer =
      options.referer ||
      (hasSearchParams && this.lastSearchUrl ? this.lastSearchUrl : undefined);

    const titulo = options.titulo ?? (isObjectInput ? dpOrItem.titulo : null) ?? null;
    const autor = options.autor ?? (isObjectInput ? dpOrItem.autor : null) ?? null;

    return { dp, productUrl, referer, hasSearchParams, titulo, autor };
  }

  async buscarLivros(
    termo: string,
    options: SearchBooksOptions = {}
  ): Promise<SearchBooksResponse> {
    const start = Date.now();
    const langConfig = getLanguage(options.idioma || options.lang || this.defaultLanguage);
    const requestedMode = options.languageFilterMode ?? this.defaultLanguageFilterMode;
    const built = buildAmazonSearchUrl(termo, langConfig, requestedMode);
    const {
      url: searchUrl,
      termoLimpo: termoOriginal,
      termoConsultado,
      rhParam,
      filterMode,
    } = built;

    const apiFallback = options.apiFallback ?? this.defaultApiFallback;
    const effectiveTag = normalizeAssociateTag(options.associateTag) ?? this.defaultAssociateTag;
    const tagItems = (items: ItemBusca[]) =>
      effectiveTag
        ? items.map((item) => ({ ...item, url: applyAssociateTag(item.url, effectiveTag) }))
        : items;
    const avisos: string[] = [];

    this.lastSearchUrl = searchUrl;

    if (options.forceFallback) {
      const fallbackItems = await searchBooksViaGoogleBooks(termoOriginal, langConfig.id, {
        limit: options.limit,
        timeoutMs: options.timeoutMs ?? this.timeoutMs,
        logger: this.logger,
      });
      const fallbackOrigin = fallbackItems[0]?.origem ?? 'google-books';
      return {
        itens: ListaBuscaSchema.parse(tagItems(fallbackItems)),
        meta: {
          termoOriginal,
          termoConsultado,
          idiomaBusca: langConfig.id,
          filtroIdiomaModo: filterMode,
          filtroIdiomaRh: rhParam,
          idiomasDisponiveis: [],
          origem: fallbackOrigin,
          cacheHit: false,
          tempoMs: Date.now() - start,
          avisos: [`Consulta executada diretamente em modo fallback (${fallbackOrigin})`],
        },
      };
    }

    try {
      const { html, cacheHit } = await this.http.fetchHtml(searchUrl, {
        cacheNamespace: 'search',
        cacheKey: `${langConfig.id}:${filterMode}:${termoConsultado}`,
        noCache: options.noCache,
        maxRetries: options.maxRetries,
        timeoutMs: options.timeoutMs,
        browserWarmup: options.browserWarmup,
        browserFallback: options.browserFallback,
      });

      const idiomasDisponiveis = extractAvailableLanguageFacets(html);
      const parsed = parseSearchResults(html, {
        limit: options.limit,
        logger: this.logger,
      });
      const validados = ListaBuscaSchema.parse(parsed);

      if (validados.length === 0 && apiFallback) {
        const fallbackItems = await searchBooksViaGoogleBooks(termoOriginal, langConfig.id, {
          limit: options.limit,
          timeoutMs: options.timeoutMs ?? this.timeoutMs,
          logger: this.logger,
        });
        if (fallbackItems.length > 0) {
          const fallbackOrigin = fallbackItems[0]?.origem ?? 'google-books';
          avisos.push(
            `Amazon retornou 0 livros orgânicos válidos com filtro "${filterMode}"; complementando via fallback (${fallbackOrigin})`
          );
          return {
            itens: ListaBuscaSchema.parse(tagItems(fallbackItems)),
            meta: {
              termoOriginal,
              termoConsultado,
              idiomaBusca: langConfig.id,
              filtroIdiomaModo: filterMode,
              filtroIdiomaRh: rhParam,
              idiomasDisponiveis,
              origem: fallbackOrigin,
              cacheHit: false,
              tempoMs: Date.now() - start,
              avisos,
            },
          };
        }
      }

      return {
        itens: ListaBuscaSchema.parse(tagItems(validados)),
        meta: {
          termoOriginal,
          termoConsultado,
          idiomaBusca: langConfig.id,
          filtroIdiomaModo: filterMode,
          filtroIdiomaRh: rhParam,
          idiomasDisponiveis,
          origem: 'amazon',
          cacheHit,
          tempoMs: Date.now() - start,
          avisos,
        },
      };
    } catch (err) {
      if (apiFallback && (err instanceof AmazonBlockError || err instanceof Error)) {
        const reason = err instanceof AmazonBlockError ? err.tipo : err.message;
        this.logger.warn('Busca na Amazon indisponível; acionando fallback público', {
          reason,
          termoOriginal,
        });
        const fallbackItems = await searchBooksViaGoogleBooks(termoOriginal, langConfig.id, {
          limit: options.limit,
          timeoutMs: options.timeoutMs ?? this.timeoutMs,
          logger: this.logger,
        });
        if (fallbackItems.length > 0) {
          const fallbackOrigin = fallbackItems[0]?.origem ?? 'google-books';
          return {
            itens: ListaBuscaSchema.parse(tagItems(fallbackItems)),
            meta: {
              termoOriginal,
              termoConsultado,
              idiomaBusca: langConfig.id,
              filtroIdiomaModo: filterMode,
              filtroIdiomaRh: rhParam,
              idiomasDisponiveis: [],
              origem: fallbackOrigin,
              cacheHit: false,
              tempoMs: Date.now() - start,
              avisos: [
                `Amazon retornou bloqueio/erro (${reason}); resultados obtidos via fallback (${fallbackOrigin})`,
              ],
            },
          };
        }
      }
      throw err;
    }
  }

  async buscarDetalhesPorDp(
    dpOrItem: ProductTargetInput,
    options: ProductDetailsOptions = {}
  ): Promise<EnvelopeDetalhes> {
    const start = Date.now();
    const langConfig = getLanguage(options.idioma || options.lang || this.defaultLanguage);
    const { dp, productUrl, referer, titulo, autor } = this.resolveProductTarget(dpOrItem, options);
    const apiFallback = options.apiFallback ?? this.defaultApiFallback;
    const effectiveTag = normalizeAssociateTag(options.associateTag) ?? this.defaultAssociateTag;

    const tagEnvelope = (envelope: EnvelopeDetalhes): EnvelopeDetalhes => {
      if (!effectiveTag) return envelope;
      return {
        ...envelope,
        dados: {
          ...envelope.dados,
          outrasEdicoes: envelope.dados.outrasEdicoes.map((ed) => ({
            ...ed,
            url: applyAssociateTag(ed.url, effectiveTag),
          })),
        },
        meta: {
          ...envelope.meta,
          urlConsultada: envelope.meta.urlConsultada
            ? applyAssociateTag(envelope.meta.urlConsultada, effectiveTag)
            : undefined,
        },
      };
    };

    const runFallback = async (reason?: string): Promise<EnvelopeDetalhes | null> => {
      const fallbackResult = await fetchFromPublicIsbnApis(dp, langConfig.id, {
        titulo,
        autor,
        timeoutMs: options.timeoutMs ?? this.timeoutMs,
        logger: this.logger,
      });
      if (!fallbackResult) return null;

      if (reason) {
        fallbackResult.meta.avisos.unshift(`Motivo do acionamento do fallback: ${reason}`);
      }
      fallbackResult.meta.tempoMs = Date.now() - start;
      fallbackResult.meta.cacheHit = false;
      return EnvelopeDetalhesSchema.parse(tagEnvelope(fallbackResult));
    };

    if (options.forceFallback) {
      const fallback = await runFallback('Modo fallback selecionado manualmente');
      if (fallback) return fallback;
      throw new Error(
        `Fallback não encontrou metadados para o DP "${dp}". Para ASINs Kindle (B0...), informe também título e autor.`
      );
    }

    try {
      const { html, cacheHit } = await this.http.fetchHtml(productUrl, {
        cacheNamespace: 'product',
        cacheKey: `${langConfig.id}:${dp}`,
        referer,
        noCache: options.noCache,
        maxRetries: options.maxRetries,
        timeoutMs: options.timeoutMs,
        browserWarmup: options.browserWarmup,
        browserFallback: options.browserFallback,
      });

      const parsedEnvelope = parseProductDetails(html, dp, langConfig.id);
      parsedEnvelope.meta.urlConsultada = productUrl;
      parsedEnvelope.meta.cacheHit = cacheHit;
      parsedEnvelope.meta.tempoMs = Date.now() - start;

      return EnvelopeDetalhesSchema.parse(tagEnvelope(parsedEnvelope));
    } catch (err) {
      if (apiFallback) {
        const reason =
          err instanceof AmazonBlockError
            ? `Amazon bloqueou a requisição (${err.tipo})`
            : err instanceof Error
              ? err.message
              : 'Erro na consulta Amazon';

        this.logger.warn('Acionando fallback inteligente de detalhes', { dp, reason });
        const fallback = await runFallback(reason);
        if (fallback) return fallback;
      }
      throw err;
    }
  }

  testarParserHtml(
    html: string,
    mode: 'search' | 'product',
    options: { dp?: string; idioma?: string; limit?: number } = {}
  ): ItemBusca[] | EnvelopeDetalhes {
    const langConfig = getLanguage(options.idioma || this.defaultLanguage);
    if (mode === 'search') {
      const items = parseSearchResults(html, {
        limit: options.limit ?? 10,
        logger: this.logger,
      });
      return ListaBuscaSchema.parse(items);
    }

    const dp = DpSchema.parse(options.dp || '8501012076');
    const details = parseProductDetails(html, dp, langConfig.id);
    details.meta.urlConsultada = `${AMAZON_BR_BASE_URL}/dp/${dp}`;
    return EnvelopeDetalhesSchema.parse(details);
  }
}

export function createAmazonBooksClient(config: AmazonBooksClientConfig = {}): AmazonBooksClient {
  return new AmazonBooksClient(config);
}
