import { gotScraping } from 'got-scraping';
import { CookieJar } from 'tough-cookie';
import type { CacheAdapter } from './cache.ts';
import { MemoryCacheAdapter } from './cache.ts';
import { AMAZON_BR_BASE_URL, AMAZON_BR_DOMAIN } from './locales.ts';
import { SilentLogger } from './logger.ts';
import type { LoggerAdapter } from './logger.ts';
import { assertAllowedAmazonUrl } from './parser.ts';

const utf8Decoder = new TextDecoder('utf-8');

export class AmazonBlockError extends Error {
  readonly tipo: string;
  readonly url: string;
  readonly snapshotPath: string | null;

  constructor(url: string, tipo = 'BLOCK', snapshotPath: string | null = null) {
    super(`A Amazon bloqueou ou retornou página de erro (${tipo}) para esta requisição.`);
    this.name = 'AmazonBlockError';
    this.tipo = tipo;
    this.url = url;
    this.snapshotPath = snapshotPath;
  }
}

export class CaptchaError extends AmazonBlockError {
  constructor(url: string, snapshotPath: string | null = null) {
    super(url, 'CAPTCHA', snapshotPath);
    this.name = 'CaptchaError';
  }
}

export function detectAmazonBlock(html: string | null | undefined): string | null {
  if (!html || html.trim().length < 150) return 'EMPTY_BODY';

  const isWafChallenge =
    html.includes('awswaf') ||
    html.includes('challenge.js') ||
    html.includes('gokuProps');

  if (isWafChallenge) return 'WAF_JS_CHALLENGE';

  const isCaptcha =
    html.includes('/errors/validateCaptcha') ||
    html.includes('action="/errors/validateCaptcha"') ||
    html.includes('opfcaptcha.amazon') ||
    /<title>[^<]*(Robot Check|Verifica[çc][ãa]o|CAPTCHA|Bot Check)[^<]*<\/title>/i.test(html);

  if (isCaptcha) return 'CAPTCHA';

  const isSignInWall =
    /action=["'][^"']*\/ap\/signin/i.test(html) &&
    !/id=["'](?:productTitle|ebooksProductTitle|dp-container)["']/.test(html);

  if (isSignInWall) return 'SIGNIN_WALL';

  const hasValidPageContent =
    /id=["'](?:productTitle|ebooksProductTitle|dp-container)["']/.test(html) ||
    /data-component-type=["']s-search-result["']/.test(html);

  if (hasValidPageContent) return null;

  const isSoftError =
    html.includes('ref=cs_503') ||
    html.includes('/dogsofamazon/') ||
    /<title>[^<]*(Algo deu errado|Desculpe|Sorry|503|Service Unavailable)[^<]*<\/title>/i.test(
      html
    ) ||
    /(Algo deu errado|Ocorreu um erro ao tentar processar|Something went wrong on our end)/i.test(
      html
    );

  if (isSoftError) return 'SOFT_ERROR_503';

  return null;
}

export interface HttpResponsePayload {
  statusCode: number;
  body: string;
  finalUrl?: string;
}

export interface HttpTransport {
  request(params: {
    url: string;
    headers: Record<string, string>;
    cookieJar: CookieJar;
    timeoutMs: number;
    chromeMajorVersion?: number;
  }): Promise<HttpResponsePayload>;
}

export interface BrowserHookResult {
  html?: string;
  cookies?: Array<{
    name: string;
    value: string;
    domain: string;
    path?: string;
    secure?: boolean;
    httpOnly?: boolean;
  }>;
  userAgent?: string;
}

export interface HttpSessionOptions {
  cache?: CacheAdapter;
  logger?: LoggerAdapter;
  transport?: HttpTransport;
  timeoutMs?: number;
  maxRetries?: number;
  minDelayMs?: number;
  maxDelayMs?: number;
  /**
   * Desabilitado por padrão: a home (/) da Amazon BR retorna HTTP 202 (AWS WAF JS Challenge)
   * em clientes HTTP sem navegador, o que envenena as requisições seguintes com 503.
   * Quando falso, o cliente acessa /s e /dp diretamente, capturando session-id na primeira resposta 200.
   */
  httpWarmup?: boolean;
  userAgent?: string;
  browserWarmupHook?: (targetUrl: string) => Promise<BrowserHookResult>;
  browserFallbackHook?: (targetUrl: string) => Promise<BrowserHookResult>;
}

export interface FetchHtmlOptions {
  cacheNamespace?: string;
  cacheKey?: string;
  referer?: string;
  noCache?: boolean;
  ttlMs?: number;
  maxRetries?: number;
  timeoutMs?: number;
  browserWarmup?: boolean;
  browserFallback?: boolean;
}

export interface FetchHtmlResult {
  html: string;
  cacheHit: boolean;
  durationMs: number;
}

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const randomJitter = (minMs: number, maxMs: number) =>
  minMs >= maxMs ? minMs : minMs + Math.floor(Math.random() * (maxMs - minMs));

function extractChromeMajorVersion(userAgent?: string): number | undefined {
  const match = userAgent?.match(/Chrome\/(\d+)/);
  return match ? Number.parseInt(match[1], 10) : undefined;
}

/**
 * Transporte padrão com `got-scraping`: emula fingerprint TLS/HTTP2 do Chrome desktop
 * e gera cabeçalhos coerentes (Sec-CH-UA, Sec-Fetch-*, ordem de headers), mantendo
 * validação estrita de domínio pós-redirecionamento contra SSRF.
 */
export class GotScrapingTransport implements HttpTransport {
  async request(params: {
    url: string;
    headers: Record<string, string>;
    cookieJar: CookieJar;
    timeoutMs: number;
    chromeMajorVersion?: number;
  }): Promise<HttpResponsePayload> {
    const response = await gotScraping({
      url: params.url,
      cookieJar: params.cookieJar,
      responseType: 'buffer',
      retry: { limit: 0 },
      timeout: { request: params.timeoutMs },
      throwHttpErrors: false,
      headers: params.headers,
      headerGeneratorOptions: {
        browsers: [
          params.chromeMajorVersion
            ? {
                name: 'chrome',
                minVersion: params.chromeMajorVersion,
                maxVersion: params.chromeMajorVersion,
              }
            : { name: 'chrome', minVersion: 128 },
        ],
        devices: ['desktop'],
        locales: ['pt-BR'],
        operatingSystems: ['linux', 'windows'],
      },
    });

    if (response.url) {
      assertAllowedAmazonUrl(response.url);
    }

    const html = utf8Decoder.decode(response.rawBody);
    return {
      statusCode: response.statusCode,
      body: html,
      finalUrl: response.url,
    };
  }
}

/**
 * Transporte alternativo leve usando fetch nativo do Node 20+ (sem got-scraping).
 */
export class FetchCookieTransport implements HttpTransport {
  async request(params: {
    url: string;
    headers: Record<string, string>;
    cookieJar: CookieJar;
    timeoutMs: number;
  }): Promise<HttpResponsePayload> {
    const cookieHeader = await params.cookieJar.getCookieString(params.url);
    const headers: Record<string, string> = {
      'User-Agent': DEFAULT_USER_AGENT,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      ...params.headers,
    };
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    const response = await fetch(params.url, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(params.timeoutMs),
    });

    if (response.url) {
      assertAllowedAmazonUrl(response.url);
    }

    const setCookies =
      typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie()
        : [];

    for (const cookieStr of setCookies) {
      await params.cookieJar.setCookie(cookieStr, response.url || params.url).catch(() => {});
    }

    const body = await response.text();
    return {
      statusCode: response.status,
      body,
      finalUrl: response.url,
    };
  }
}

/**
 * Gerenciador de sessão HTTP isolado por instância (zero estado global mutável).
 * Usa got-scraping por padrão, evita o warm-up HTTP na home (que gera 202/503 no AWS WAF),
 * aplica pacing inteligente entre requisições e respeita noCache na leitura e na escrita.
 */
export class HttpSessionClient {
  private cookieJar: CookieJar;
  private sessionWarmedUp = false;
  private warmupPromise: Promise<void> | null = null;
  private lastVisitedUrl: string | null = null;
  private lastRequestAt = 0;
  private syncedUserAgent: string | null = null;
  private syncedChromeVersion: number | undefined;

  private readonly cache: CacheAdapter;
  private readonly logger: LoggerAdapter;
  private readonly transport: HttpTransport;
  private readonly timeoutMs: number;
  private readonly defaultMaxRetries: number;
  private readonly minDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly httpWarmup: boolean;
  private readonly browserWarmupHook?: (targetUrl: string) => Promise<BrowserHookResult>;
  private readonly browserFallbackHook?: (targetUrl: string) => Promise<BrowserHookResult>;

  constructor(options: HttpSessionOptions = {}) {
    this.cookieJar = new CookieJar();
    this.cache = options.cache ?? new MemoryCacheAdapter();
    this.logger = options.logger ?? new SilentLogger();
    this.transport = options.transport ?? new GotScrapingTransport();
    this.timeoutMs = options.timeoutMs ?? 15000;
    this.defaultMaxRetries = options.maxRetries ?? 2;
    this.minDelayMs = options.minDelayMs ?? 1200;
    this.maxDelayMs = options.maxDelayMs ?? 2400;
    this.httpWarmup = options.httpWarmup ?? false;
    this.syncedUserAgent = options.userAgent ?? null;
    this.syncedChromeVersion = extractChromeMajorVersion(options.userAgent);
    this.browserWarmupHook = options.browserWarmupHook;
    this.browserFallbackHook = options.browserFallbackHook;
  }

  getCache(): CacheAdapter {
    return this.cache;
  }

  getLastVisitedUrl(): string | null {
    return this.lastVisitedUrl;
  }

  resetSession(): void {
    this.cookieJar = new CookieJar();
    this.sessionWarmedUp = false;
    this.warmupPromise = null;
    this.lastVisitedUrl = null;
    this.syncedUserAgent = null;
    this.syncedChromeVersion = undefined;
    this.logger.info('Sessão e CookieJar da instância reiniciados', {
      domain: AMAZON_BR_DOMAIN,
    });
  }

  private async hasSessionCookies(): Promise<boolean> {
    const cookies = await this.cookieJar.getCookies(`${AMAZON_BR_BASE_URL}/`);
    return cookies.some((c) => c.key === 'session-id' || c.key === 'aws-waf-token');
  }

  private async syncCookiesToJar(cookies: BrowserHookResult['cookies']): Promise<string[]> {
    const capturedNames: string[] = [];
    if (!cookies) return capturedNames;

    for (const c of cookies) {
      try {
        const cleanDomain = c.domain.startsWith('.') ? c.domain.slice(1) : c.domain;
        const cookiePath = c.path || '/';
        const parts = [`${c.name}=${c.value}`, `Domain=${c.domain}`, `Path=${cookiePath}`];
        if (c.secure) parts.push('Secure');
        if (c.httpOnly) parts.push('HttpOnly');

        await this.cookieJar.setCookie(parts.join('; '), `https://${cleanDomain}${cookiePath}`);
        capturedNames.push(c.name);
      } catch (err) {
        this.logger.warn('Cookie individual ignorado na sincronização', {
          cookieName: c.name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return capturedNames;
  }

  private async buildHeaders(explicitReferer?: string): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    };

    if (this.syncedUserAgent) {
      headers['User-Agent'] = this.syncedUserAgent;
    }

    // Só envia Referer quando já há cookies de sessão reais no CookieJar
    // (enviar Referer da home sem session-id dispara 503 no WAF da Amazon)
    const hasCookies = await this.hasSessionCookies();
    const candidateReferer = explicitReferer ?? this.lastVisitedUrl;
    if (hasCookies && candidateReferer) {
      headers.Referer = candidateReferer;
    }

    return headers;
  }

  private async paceRequest(): Promise<void> {
    if (this.lastRequestAt === 0 || this.minDelayMs <= 0) {
      this.lastRequestAt = Date.now();
      return;
    }

    const targetGap = randomJitter(this.minDelayMs, this.maxDelayMs);
    const elapsed = Date.now() - this.lastRequestAt;
    if (elapsed < targetGap) {
      await sleep(targetGap - elapsed);
    }
    this.lastRequestAt = Date.now();
  }

  private async warmUpWithHttp(): Promise<void> {
    const homeUrl = `${AMAZON_BR_BASE_URL}/`;
    const start = Date.now();
    this.logger.info('Iniciando warm-up HTTP opcional na home da Amazon Brasil', { url: homeUrl });

    try {
      const res = await this.transport.request({
        url: homeUrl,
        headers: { 'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7' },
        cookieJar: this.cookieJar,
        timeoutMs: this.timeoutMs,
        chromeMajorVersion: this.syncedChromeVersion,
      });

      const blockOnHome =
        res.statusCode === 202
          ? 'WAF_CHALLENGE_202'
          : res.statusCode >= 400
            ? `HTTP_${res.statusCode}`
            : detectAmazonBlock(res.body);

      if (blockOnHome) {
        this.logger.warn('Warm-up HTTP na home recebeu bloqueio/desafio WAF; ignorando home', {
          status: res.statusCode,
          blockType: blockOnHome,
        });
        return;
      }

      this.sessionWarmedUp = true;
      this.lastVisitedUrl = homeUrl;
      this.logger.info('Warm-up HTTP concluído', {
        status: res.statusCode,
        durationMs: Date.now() - start,
      });
    } catch (err) {
      this.logger.warn('Falha no warm-up HTTP inicial', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async ensureSessionWarmedUp(useBrowserWarmup: boolean): Promise<void> {
    if (this.sessionWarmedUp) return;

    const shouldRunBrowser = useBrowserWarmup && Boolean(this.browserWarmupHook);
    if (!shouldRunBrowser && !this.httpWarmup) {
      // Sem warm-up na home: evita o desafio 202 do AWS WAF; cookies reais são capturados no primeiro 200.
      return;
    }

    if (this.warmupPromise) {
      await this.warmupPromise;
      return;
    }

    this.warmupPromise = (async () => {
      if (shouldRunBrowser && this.browserWarmupHook) {
        try {
          const result = await this.browserWarmupHook(`${AMAZON_BR_BASE_URL}/`);
          await this.syncCookiesToJar(result.cookies);
          if (result.userAgent) {
            this.syncedUserAgent = result.userAgent;
            this.syncedChromeVersion = extractChromeMajorVersion(result.userAgent);
          }
          this.sessionWarmedUp = true;
          this.lastVisitedUrl = `${AMAZON_BR_BASE_URL}/`;
          return;
        } catch (err) {
          this.logger.warn('Hook de warm-up por navegador falhou', {
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      if (this.httpWarmup) {
        await this.warmUpWithHttp();
      }
    })().finally(() => {
      this.warmupPromise = null;
    });

    await this.warmupPromise;
  }

  async fetchHtml(rawUrl: string, options: FetchHtmlOptions = {}): Promise<FetchHtmlResult> {
    const safeUrl = assertAllowedAmazonUrl(rawUrl).toString();
    const startTotal = Date.now();
    const {
      cacheNamespace = 'page',
      cacheKey = safeUrl,
      referer,
      noCache = false,
      ttlMs,
      maxRetries = this.defaultMaxRetries,
      timeoutMs = this.timeoutMs,
      browserWarmup = false,
      browserFallback = false,
    } = options;

    // 1. Leitura de cache (apenas quando noCache = false)
    if (!noCache) {
      const cachedHtml = await this.cache.get(cacheNamespace, cacheKey, ttlMs);
      if (cachedHtml) {
        const cachedBlock = detectAmazonBlock(cachedHtml);
        if (!cachedBlock) {
          return {
            html: cachedHtml,
            cacheHit: true,
            durationMs: Date.now() - startTotal,
          };
        }
        await this.cache.delete(cacheNamespace, cacheKey);
        this.logger.warn('Entrada de cache descartada por conter bloqueio/erro', {
          cacheNamespace,
          cacheKey,
          blockType: cachedBlock,
        });
      }
    }

    // 2. Aquecimento opcional (apenas via navegador ou se httpWarmup for explicitamente ativado)
    await this.ensureSessionWarmedUp(browserWarmup);

    let attempt = 0;
    let lastError: unknown = null;

    while (attempt <= maxRetries) {
      attempt += 1;
      await this.paceRequest();

      try {
        const requestHeaders = await this.buildHeaders(referer);
        this.logger.info(`Requisitando URL (tentativa ${attempt}/${maxRetries + 1})`, {
          url: safeUrl,
          hasReferer: Boolean(requestHeaders.Referer),
        });

        const response = await this.transport.request({
          url: safeUrl,
          headers: requestHeaders,
          cookieJar: this.cookieJar,
          timeoutMs,
          chromeMajorVersion: this.syncedChromeVersion,
        });

        if (response.statusCode === 202) {
          const snapshotPath =
            (await this.logger.saveHtmlSnapshot?.(`${cacheNamespace}-waf-202`, response.body)) ??
            null;
          throw new AmazonBlockError(safeUrl, 'WAF_CHALLENGE_202', snapshotPath);
        }

        if (
          response.statusCode === 429 ||
          response.statusCode === 503 ||
          response.statusCode === 500
        ) {
          const snapshotPath =
            (await this.logger.saveHtmlSnapshot?.(
              `${cacheNamespace}-http-${response.statusCode}`,
              response.body
            )) ?? null;
          throw new AmazonBlockError(safeUrl, `HTTP_${response.statusCode}`, snapshotPath);
        }

        const blockType = detectAmazonBlock(response.body);
        if (blockType) {
          const snapshotPath =
            (await this.logger.saveHtmlSnapshot?.(
              `${cacheNamespace}-${blockType.toLowerCase()}`,
              response.body
            )) ?? null;
          if (blockType === 'CAPTCHA') {
            throw new CaptchaError(safeUrl, snapshotPath);
          }
          throw new AmazonBlockError(safeUrl, blockType, snapshotPath);
        }

        this.sessionWarmedUp = true;
        this.lastVisitedUrl = safeUrl;

        // Respeita noCache também na escrita
        if (!noCache) {
          await this.cache.set(cacheNamespace, cacheKey, response.body);
        }

        return {
          html: response.body,
          cacheHit: false,
          durationMs: Date.now() - startTotal,
        };
      } catch (err) {
        lastError = err;

        if (err instanceof AmazonBlockError) {
          this.logger.warn(`Bloqueio detectado (${err.tipo}) na tentativa ${attempt}`, {
            url: safeUrl,
          });

          if (attempt <= maxRetries) {
            this.resetSession();
            await sleep(attempt * 1800 + randomJitter(500, 1200));
            continue;
          }

          if (browserFallback && this.browserFallbackHook) {
            try {
              const browserRes = await this.browserFallbackHook(safeUrl);
              if (browserRes.cookies) await this.syncCookiesToJar(browserRes.cookies);
              if (browserRes.userAgent) {
                this.syncedUserAgent = browserRes.userAgent;
                this.syncedChromeVersion = extractChromeMajorVersion(browserRes.userAgent);
              }

              if (browserRes.html && !detectAmazonBlock(browserRes.html)) {
                this.sessionWarmedUp = true;
                this.lastVisitedUrl = safeUrl;
                if (!noCache) {
                  await this.cache.set(cacheNamespace, cacheKey, browserRes.html);
                }
                return {
                  html: browserRes.html,
                  cacheHit: false,
                  durationMs: Date.now() - startTotal,
                };
              }
            } catch (browserErr) {
              this.logger.error('Hook de fallback por navegador também falhou', browserErr);
            }
          }

          throw err;
        }

        this.logger.warn(`Falha de rede na tentativa ${attempt}`, {
          url: safeUrl,
          error: err instanceof Error ? err.message : String(err),
        });

        if (attempt <= maxRetries) {
          await sleep(Math.pow(2, attempt) * 800 + randomJitter(250, 750));
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Falha desconhecida ao requisitar HTML');
  }
}
