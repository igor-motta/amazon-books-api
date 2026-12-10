import { gotScraping } from 'got-scraping';
import { CookieJar } from 'tough-cookie';
import { readCache, writeCache } from './cache.js';
import { AMAZON_BR_BASE_URL, AMAZON_BR_DOMAIN } from './locales.js';
import { logger } from './logger.js';

const utf8Decoder = new TextDecoder('utf-8');

export class AmazonBlockError extends Error {
  constructor(url, tipo = 'BLOCK', snapshotPath = null) {
    super(`A Amazon bloqueou ou retornou página de erro (${tipo}) para esta requisição.`);
    this.name = 'AmazonBlockError';
    this.tipo = tipo;
    this.url = url;
    this.snapshotPath = snapshotPath;
  }
}

export class CaptchaError extends AmazonBlockError {
  constructor(url, snapshotPath = null) {
    super(url, 'CAPTCHA', snapshotPath);
    this.name = 'CaptchaError';
  }
}

export function detectAmazonBlock(html) {
  if (!html) return null;

  const isCaptcha =
    html.includes('/errors/validateCaptcha') ||
    html.includes('action="/errors/validateCaptcha"') ||
    html.includes('opfcaptcha.amazon') ||
    /<title>[^<]*(Robot Check|Verifica[çc][ãa]o|CAPTCHA|Bot Check)[^<]*<\/title>/i.test(html);

  if (isCaptcha) return 'CAPTCHA';

  const hasValidPageContent =
    /id=["'](?:productTitle|dp-container)["']/.test(html) ||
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

let cookieJar = new CookieJar();
let sessionWarmedUp = false;
let lastVisitedUrl = `${AMAZON_BR_BASE_URL}/`;
let syncedBrowserProfile = null;

function isBrowserWarmupEnabled(options = {}) {
  return (
    Boolean(options.browserWarmup) ||
    process.argv.includes('--browser-warmup') ||
    process.env.BROWSER_WARMUP === 'true'
  );
}

function resetSession() {
  cookieJar = new CookieJar();
  sessionWarmedUp = false;
  lastVisitedUrl = `${AMAZON_BR_BASE_URL}/`;
  syncedBrowserProfile = null;
  logger.info('Sessão, CookieJar e perfil de navegador reiniciados', {
    domain: AMAZON_BR_DOMAIN,
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const randomJitter = (minMs, maxMs) => minMs + Math.floor(Math.random() * (maxMs - minMs));

async function importPlaywright() {
  try {
    return await import('playwright');
  } catch {
    throw new Error(
      'Modo Playwright ativado, mas o pacote "playwright" não está instalado. Execute: npm install playwright'
    );
  }
}

async function syncCookiesToJar(cookies) {
  const capturedNames = [];

  for (const c of cookies) {
    const cleanDomain = c.domain.startsWith('.') ? c.domain.slice(1) : c.domain;
    const cookiePath = c.path || '/';
    const parts = [`${c.name}=${c.value}`, `Domain=${c.domain}`, `Path=${cookiePath}`];
    if (c.secure) parts.push('Secure');
    if (c.httpOnly) parts.push('HttpOnly');

    await cookieJar.setCookie(parts.join('; '), `https://${cleanDomain}${cookiePath}`);
    capturedNames.push(c.name);
  }

  return capturedNames;
}

function extractChromeMajorVersion(userAgent) {
  const match = userAgent?.match(/Chrome\/(\d+)/);
  return match ? Number.parseInt(match[1], 10) : 128;
}

function buildHeaderGeneratorOptions() {
  const chromeVersion = syncedBrowserProfile?.chromeMajorVersion ?? 128;
  return {
    browsers: [
      syncedBrowserProfile
        ? { name: 'chrome', minVersion: chromeVersion, maxVersion: chromeVersion }
        : { name: 'chrome', minVersion: 128 },
    ],
    devices: ['desktop'],
    locales: ['pt-BR'],
    operatingSystems: ['linux', 'windows'],
  };
}

async function waitForWafCookies(context, timeoutMs = 7000) {
  const deadline = Date.now() + timeoutMs;
  let cookies = [];

  while (Date.now() < deadline) {
    cookies = await context.cookies();
    const hasWafToken = cookies.some((c) => c.name === 'aws-waf-token');
    const hasSessionId = cookies.some((c) => c.name === 'session-id');

    if (hasWafToken && hasSessionId) {
      return cookies;
    }
    await sleep(400);
  }

  return cookies;
}

export async function warmUpWithPlaywright(targetUrl = `${AMAZON_BR_BASE_URL}/`) {
  const playwright = await importPlaywright();
  const start = Date.now();

  logger.info('Iniciando warm-up com Playwright para captura de cookies WAF', {
    url: targetUrl,
  });

  const browser = await playwright.chromium.launch({
    headless: true,
    args: ['--disable-blink-features=AutomationControlled'],
  });

  try {
    const context = await browser.newContext({
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      viewport: { width: 1366, height: 768 },
    });

    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });

    const page = await context.newPage();
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

    const html = await page.content();
    const blockType = detectAmazonBlock(html);
    if (blockType) {
      const snapshotPath = logger.saveHtmlSnapshot(`playwright-warmup-${blockType.toLowerCase()}`, html);
      throw new AmazonBlockError(targetUrl, blockType, snapshotPath);
    }

    const cookies = await waitForWafCookies(context, 7000);
    const capturedNames = await syncCookiesToJar(cookies);
    const hasWafToken = capturedNames.includes('aws-waf-token');

    const userAgent = await page.evaluate(() => navigator.userAgent);
    syncedBrowserProfile = {
      userAgent,
      chromeMajorVersion: extractChromeMajorVersion(userAgent),
    };

    sessionWarmedUp = true;
    lastVisitedUrl = targetUrl;

    logger.info('Warm-up com Playwright concluído', {
      durationMs: Date.now() - start,
      totalCookies: capturedNames.length,
      hasWafToken,
      cookies: capturedNames,
      chromeMajorVersion: syncedBrowserProfile.chromeMajorVersion,
    });

    if (!hasWafToken) {
      logger.warn(
        'Cookie aws-waf-token não foi emitido nesta carga inicial; cookies de sessão padrão foram sincronizados'
      );
    }

    return {
      cookies: capturedNames,
      hasWafToken,
      userAgent,
    };
  } finally {
    await browser.close();
  }
}

async function warmUpWithHttp() {
  const homeUrl = `${AMAZON_BR_BASE_URL}/`;
  const start = Date.now();
  logger.info('Iniciando warm-up HTTP de sessão na Amazon Brasil', { url: homeUrl });

  try {
    const res = await gotScraping({
      url: homeUrl,
      cookieJar,
      responseType: 'buffer',
      retry: { limit: 0 },
      timeout: { request: 20000 },
      headers: {
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      },
      headerGeneratorOptions: buildHeaderGeneratorOptions(),
    });

    const homeHtml = utf8Decoder.decode(res.rawBody);
    const blockOnHome =
      res.statusCode >= 400 ? `HTTP_${res.statusCode}` : detectAmazonBlock(homeHtml);

    if (blockOnHome) {
      logger.warn('Warm-up HTTP recebeu bloqueio na home; prosseguindo sem marcar sessão como aquecida', {
        blockType: blockOnHome,
      });
      return;
    }

    sessionWarmedUp = true;
    lastVisitedUrl = homeUrl;
    logger.info('Warm-up HTTP concluído', {
      status: res.statusCode,
      durationMs: Date.now() - start,
    });

    await sleep(randomJitter(1500, 2800));
  } catch (err) {
    logger.warn('Falha no warm-up HTTP inicial da sessão', { error: err.message });
  }
}

async function ensureSessionWarmedUp(options = {}) {
  if (sessionWarmedUp) return;

  if (isBrowserWarmupEnabled(options)) {
    try {
      await warmUpWithPlaywright(`${AMAZON_BR_BASE_URL}/`);
      await sleep(randomJitter(1000, 2000));
      return;
    } catch (err) {
      logger.warn('Warm-up com Playwright falhou; tentando fallback para warm-up HTTP', {
        error: err.message,
      });
    }
  }

  await warmUpWithHttp();
}

async function solveBlockWithPlaywright(url) {
  const playwright = await importPlaywright();

  logger.info('Iniciando fallback com Playwright headless para contornar bloqueio', { url });
  const browser = await playwright.chromium.launch({
    headless: true,
    args: ['--disable-blink-features=AutomationControlled'],
  });

  try {
    const context = await browser.newContext({
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      viewport: { width: 1366, height: 768 },
    });

    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });

    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

    const cookies = await waitForWafCookies(context, 6000);
    const html = await page.content();

    const blockType = detectAmazonBlock(html);
    if (blockType) {
      throw new AmazonBlockError(url, blockType);
    }

    const capturedNames = await syncCookiesToJar(cookies);
    const userAgent = await page.evaluate(() => navigator.userAgent);
    syncedBrowserProfile = {
      userAgent,
      chromeMajorVersion: extractChromeMajorVersion(userAgent),
    };

    sessionWarmedUp = true;
    lastVisitedUrl = url;
    logger.info('Cookies capturados via Playwright fallback e injetados no CookieJar', {
      cookiesCount: capturedNames.length,
      hasWafToken: capturedNames.includes('aws-waf-token'),
    });

    return html;
  } finally {
    await browser.close();
  }
}

export async function fetchHtml(url, options = {}) {
  const {
    cacheNamespace = 'page',
    cacheKey = url,
    referer = lastVisitedUrl,
    noCache = false,
    browserWarmup = false,
    browserFallback = process.argv.includes('--browser-fallback'),
    maxRetries = 2,
  } = options;

  // 1. Verifica cache local antes de abrir navegador ou rede
  const cachedHtml = await readCache(cacheNamespace, cacheKey, { noCache });
  if (cachedHtml) {
    const cachedBlock = detectAmazonBlock(cachedHtml);
    if (!cachedBlock) {
      return cachedHtml;
    }
    logger.warn('Entrada de cache descartada por conter página de erro/bloqueio', {
      cacheNamespace,
      cacheKey,
      blockType: cachedBlock,
    });
  }

  // 2. Garante sessão aquecida (via Playwright se --browser-warmup estiver ativo, ou HTTP padrão)
  await ensureSessionWarmedUp({ browserWarmup });

  let attempt = 0;
  let lastError = null;

  while (attempt <= maxRetries) {
    attempt += 1;
    await sleep(randomJitter(1500, 3500));
    const start = Date.now();

    try {
      const requestHeaders = {
        Referer: referer,
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      };

      if (syncedBrowserProfile?.userAgent) {
        requestHeaders['User-Agent'] = syncedBrowserProfile.userAgent;
      }

      logger.info(`Requisitando URL (tentativa ${attempt}/${maxRetries + 1})`, {
        url,
        referer,
        usingSyncedBrowserProfile: Boolean(syncedBrowserProfile),
      });

      const response = await gotScraping({
        url,
        cookieJar,
        responseType: 'buffer',
        retry: { limit: 0 },
        timeout: { request: 20000 },
        headers: requestHeaders,
        headerGeneratorOptions: buildHeaderGeneratorOptions(),
      });

      const html = utf8Decoder.decode(response.rawBody);
      const durationMs = Date.now() - start;

      logger.info('Resposta HTTP recebida', {
        url,
        status: response.statusCode,
        durationMs,
        bytes: response.rawBody.length,
      });

      if (response.statusCode === 429 || response.statusCode === 503) {
        const snapshotPath = logger.saveHtmlSnapshot(
          `${cacheNamespace}-http-${response.statusCode}`,
          html
        );
        throw new AmazonBlockError(url, `HTTP_${response.statusCode}`, snapshotPath);
      }

      const blockType = detectAmazonBlock(html);
      if (blockType) {
        const snapshotPath = logger.saveHtmlSnapshot(
          `${cacheNamespace}-${blockType.toLowerCase()}`,
          html
        );
        if (blockType === 'CAPTCHA') {
          throw new CaptchaError(url, snapshotPath);
        }
        throw new AmazonBlockError(url, blockType, snapshotPath);
      }

      lastVisitedUrl = url;
      await writeCache(cacheNamespace, cacheKey, html);
      return html;
    } catch (err) {
      lastError = err;

      if (err instanceof AmazonBlockError) {
        logger.warn(`Bloqueio detectado (${err.tipo}) na tentativa ${attempt}`, { url });

        if (attempt <= maxRetries) {
          resetSession();
          const backoff = attempt * 2500 + randomJitter(800, 1800);
          logger.info(`Aguardando ${backoff}ms antes de novo warm-up e retry`);
          await sleep(backoff);
          await ensureSessionWarmedUp({ browserWarmup });
          continue;
        }

        if (browserFallback) {
          try {
            const htmlFromBrowser = await solveBlockWithPlaywright(url);
            await writeCache(cacheNamespace, cacheKey, htmlFromBrowser);
            return htmlFromBrowser;
          } catch (browserErr) {
            logger.error('Fallback com Playwright também falhou', browserErr);
          }
        }

        throw err;
      }

      logger.warn(`Falha na requisição (tentativa ${attempt})`, {
        url,
        error: err.message,
      });

      if (attempt <= maxRetries) {
        const backoff = Math.pow(2, attempt) * 1000 + randomJitter(400, 1200);
        await sleep(backoff);
      }
    }
  }

  throw lastError;
}