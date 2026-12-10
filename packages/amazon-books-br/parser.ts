import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import {
  ALLOWED_AMAZON_HOSTS,
  AMAZON_BR_BASE_URL,
  AMAZON_BR_DOMAIN,
  AMAZON_BR_LANGUAGE_FACET_KEY,
  DEFAULT_LANGUAGE_ID,
  getLanguageByBrowseBinId,
  normalizeLanguageName,
} from './locales.ts';
import type { IdiomaId } from './locales.ts';
import { SilentLogger } from './logger.ts';
import type { LoggerAdapter } from './logger.ts';
import {
  isbn10To13,
  isbn13To10,
  isValidCalendarDate,
  isValidIsbn10Checksum,
  isValidIsbn13Checksum,
} from './schema.ts';
import type { EnvelopeDetalhes, IdiomaDisponivel, ItemBusca, OutraEdicao } from './schema.ts';

const MESES_MULTILINGUE: Record<string, string> = {
  // Português / Inglês / Espanhol / Francês / Alemão / Italiano
  jan: '01', janeiro: '01', january: '01', enero: '01', ene: '01', janvier: '01', januar: '01', gennaio: '01', gen: '01',
  fev: '02', fevereiro: '02', feb: '02', february: '02', febrero: '02', fevrier: '02', février: '02', februar: '02', febbraio: '02',
  mar: '03', marco: '03', março: '03', march: '03', marzo: '03', mars: '03', marz: '03', märz: '03',
  abr: '04', abril: '04', apr: '04', april: '04', avril: '04', avr: '04', aprile: '04',
  mai: '05', maio: '05', may: '05', mayo: '05', maggio: '05', mag: '05',
  jun: '06', junho: '06', june: '06', junio: '06', juin: '06', juni: '06', giugno: '06', giu: '06',
  jul: '07', julho: '07', july: '07', julio: '07', juillet: '07', juil: '07', juli: '07', luglio: '07', lug: '07',
  ago: '08', agosto: '08', aug: '08', august: '08', aout: '08', août: '08',
  set: '09', setembro: '09', sep: '09', sept: '09', september: '09', septiembre: '09', septembre: '09', settembre: '09',
  out: '10', outubro: '10', oct: '10', october: '10', octubre: '10', octobre: '10', oktober: '10', okt: '10', ottobre: '10', ott: '10',
  nov: '11', novembro: '11', november: '11', noviembre: '11', novembre: '11',
  dez: '12', dezembro: '12', dec: '12', december: '12', diciembre: '12', dic: '12', decembre: '12', décembre: '12', dezember: '12', dicembre: '12',
};

/**
 * Filtro contextual de coleções/boxes.
 * Diferente da regex anterior (que rejeitava palavras isoladas como "livros", "books" ou "volume"),
 * bloqueia apenas combinações explícitas de múltiplos livros ou kits, preservando títulos individuais
 * como "A Menina que Roubava Livros", "O Livro dos Espíritos" ou "Duna - Volume 1".
 */
const EXPLICIT_BUNDLE_REGEX =
  /\b(box|boxset|box\s+set|kit\s+com|kit\s+\d+|kit\s+de\s+livros|cole[çc][ãa]o\s+completa|colecci[óo]n\s+completa|complete\s+collection|trilogia\s+completa|complete\s+trilogy|tetralogia|combo\s+\d+|combo\s+com|pack\s+com|pack\s+\d+|bundle|coffret|s[ée]rie\s+completa)\b/i;

const MULTI_COUNT_BUNDLE_REGEX =
  /\b([2-9]|\d{2,})\s+(livros|books|libros|livres|volumes?|vols?\.?|exemplares)\b|\b(kit|box|combo|pack)\b/i;

export function isMultiBookBundle(titulo: string): boolean {
  if (!titulo) return false;
  return EXPLICIT_BUNDLE_REGEX.test(titulo) || MULTI_COUNT_BUNDLE_REGEX.test(titulo);
}

export function cleanText(str: unknown): string | null {
  if (typeof str !== 'string') return null;
  const cleaned = str
    .replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function extractDpFromUrl(href?: string | null): string | null {
  if (!href) return null;
  const decoded = safeDecodeURIComponent(href);
  const match = decoded.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?#]|$)/i);
  return match ? match[1].toUpperCase() : null;
}

export function assertAllowedAmazonUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, AMAZON_BR_BASE_URL);
  } catch {
    throw new Error(`URL inválida para consulta na Amazon: "${rawUrl}"`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Protocolo não permitido (${parsed.protocol}); apenas https é aceito.`);
  }

  if (parsed.username || parsed.password) {
    throw new Error('Credenciais embutidas na URL não são permitidas.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_AMAZON_HOSTS.has(host)) {
    throw new Error(
      `Host "${host}" não pertence à lista permitida da Amazon Brasil (${[...ALLOWED_AMAZON_HOSTS].join(', ')}).`
    );
  }

  parsed.hash = '';
  return parsed;
}

export function resolveAmazonUrl(href: string | null | undefined, fallbackDp: string): string {
  const fallbackUrl = `${AMAZON_BR_BASE_URL}/dp/${fallbackDp}`;
  if (!href) return fallbackUrl;

  try {
    return assertAllowedAmazonUrl(href).toString();
  } catch {
    return fallbackUrl;
  }
}

const ASSOCIATE_TAG_REGEX = /^[a-zA-Z0-9._-]{2,64}$/;

export function normalizeAssociateTag(tag?: string | null): string | null {
  if (!tag) return null;
  const cleaned = tag.trim();
  if (!cleaned || !ASSOCIATE_TAG_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function applyAssociateTag(rawUrl: string, associateTag?: string | null): string {
  const cleanTag = normalizeAssociateTag(associateTag);
  if (!cleanTag) return rawUrl;

  try {
    const parsed = assertAllowedAmazonUrl(rawUrl);
    parsed.searchParams.set('tag', cleanTag);
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function validateDp(val: unknown, avisos: string[]): string | null {
  const cleaned = cleanText(val)?.toUpperCase() ?? null;
  if (!cleaned) return null;
  if (!/^[A-Z0-9]{10}$/.test(cleaned)) {
    avisos.push(`DP inválido descartado: "${cleaned}"`);
    return null;
  }
  return cleaned;
}

function validateIsbn10(val: unknown, avisos: string[]): string | null {
  const cleaned = cleanText(val)?.replace(/[-\s]/g, '').toUpperCase() ?? null;
  if (!cleaned) return null;
  if (!isValidIsbn10Checksum(cleaned)) {
    avisos.push(`ISBN-10 com formato ou dígito verificador inválido descartado: "${String(val)}"`);
    return null;
  }
  return cleaned;
}

function validateIsbn13(val: unknown, avisos: string[]): string | null {
  const cleaned = cleanText(val)?.replace(/[-\s]/g, '') ?? null;
  if (!cleaned) return null;
  if (!isValidIsbn13Checksum(cleaned)) {
    avisos.push(`ISBN-13 com formato ou dígito verificador inválido descartado: "${String(val)}"`);
    return null;
  }
  return cleaned;
}

export function validateCoverUrl(val: unknown, avisos: string[] = []): string | null {
  const cleaned = cleanText(val);
  if (!cleaned) return null;
  if (cleaned.startsWith('data:image')) {
    avisos.push('Imagem em base64 (pixel placeholder) descartada');
    return null;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      avisos.push(`Protocolo inválido na URL da capa: "${cleaned}"`);
      return null;
    }
    return parsed.toString();
  } catch {
    avisos.push(`URL da capa inválida descartada: "${cleaned}"`);
    return null;
  }
}

export function normalizePaginas(val: unknown, avisos: string[] = []): number | null {
  const cleaned = cleanText(val);
  if (!cleaned) return null;

  // Suporta separador de milhar com ponto ("1.248 páginas") ou vírgula ("1,248 pages")
  const match = cleaned.match(/(\d{1,3}(?:[.,]\d{3})+|\d+)/);
  if (!match) {
    avisos.push(`Número de páginas inválido descartado: "${cleaned}"`);
    return null;
  }

  const normalizedDigits = match[1].replace(/[.,]/g, '');
  const num = Number.parseInt(normalizedDigits, 10);
  if (!Number.isInteger(num) || num <= 0 || num > 50000) {
    avisos.push(`Número de páginas fora do intervalo válido descartado: "${cleaned}"`);
    return null;
  }
  return num;
}

function finalizeDate(isoCandidate: string, rawInput: string, avisos: string[]): string | null {
  if (!isValidCalendarDate(isoCandidate)) {
    avisos.push(`Data inexistente no calendário descartada: "${rawInput}" -> "${isoCandidate}"`);
    return null;
  }
  return isoCandidate;
}

export function normalizeDataPublicacao(val: unknown, avisos: string[] = []): string | null {
  const cleaned = cleanText(val);
  if (!cleaned) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return finalizeDate(cleaned, cleaned, avisos);
  }

  if (/^\d{4}-\d{2}$/.test(cleaned)) {
    const candidate = `${cleaned}-01`;
    const valid = finalizeDate(candidate, cleaned, avisos);
    if (valid) {
      avisos.push(`Data de publicação continha apenas mês/ano ("${cleaned}"); dia aproximado para 01`);
    }
    return valid;
  }

  if (/^\d{4}$/.test(cleaned)) {
    const candidate = `${cleaned}-01-01`;
    const valid = finalizeDate(candidate, cleaned, avisos);
    if (valid) {
      avisos.push(`Data de publicação continha apenas o ano ("${cleaned}"); aproximada para 01-01`);
    }
    return valid;
  }

  // Formato PT/ES/FR/DE/IT: "24 agosto 2020", "10 mar. 2022", "24 de outubro de 2019", "24 août 2020"
  const dmyMatch = cleaned
    .toLowerCase()
    .match(/(\d{1,2})\.?\s+(?:de\s+|del\s+)?([a-zà-ÿç]+)\.?\s+(?:de\s+)?(\d{4})/);

  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = MESES_MULTILINGUE[dmyMatch[2]];
    const year = dmyMatch[3];
    if (month) {
      return finalizeDate(`${year}-${month}-${day}`, cleaned, avisos);
    }
  }

  // Formato inglês: "August 24, 2020" ou "Aug. 4, 2021"
  const mdyMatch = cleaned.toLowerCase().match(/([a-zà-ÿ]+)\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (mdyMatch) {
    const month = MESES_MULTILINGUE[mdyMatch[1]];
    if (month) {
      const day = mdyMatch[2].padStart(2, '0');
      return finalizeDate(`${mdyMatch[3]}-${month}-${day}`, cleaned, avisos);
    }
  }

  // Formato DD/MM/YYYY ou D/M/YYYY
  const brSlash = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (brSlash) {
    const day = brSlash[1].padStart(2, '0');
    const month = brSlash[2].padStart(2, '0');
    return finalizeDate(`${brSlash[3]}-${month}-${day}`, cleaned, avisos);
  }

  avisos.push(`Data de publicação não pôde ser convertida para ISO: "${cleaned}"`);
  return null;
}

function extractBestSrcFromSrcset(srcset?: string | null): string | null {
  if (!srcset) return null;
  const candidates = srcset
    .split(',')
    .map((part) => part.trim().split(/\s+/))
    .filter(([url]) => Boolean(url))
    .map(([url, descriptor]) => {
      const weight = descriptor ? Number.parseFloat(descriptor) || 1 : 1;
      return { url, weight };
    })
    .sort((a, b) => b.weight - a.weight);

  return candidates[0]?.url ?? null;
}

export function parseSearchResults(
  html: string,
  options: { limit?: number; logger?: LoggerAdapter } = {}
): ItemBusca[] {
  const limit = Math.max(1, Math.min(options.limit ?? 10, 30));
  const log = options.logger ?? new SilentLogger();
  const $ = cheerio.load(html);
  // Remove scripts, estilos e noscript para que .text() nunca capture JS/CSS inline da Amazon
  $('script, style, noscript').remove();
  const cards = $('div[data-component-type="s-search-result"]');

  log.info('Cards brutos encontrados na busca', { totalBruto: cards.length });

  const resultados: ItemBusca[] = [];

  cards.each((_, el) => {
    if (resultados.length >= limit) return false;

    const card = $(el);

    const isSponsored =
      card.hasClass('AdHolder') ||
      card.find('.puis-sponsored-label-text').length > 0 ||
      /patrocinado|sponsored/i.test(card.find('.s-label-popover-default').text());

    if (isSponsored) return;

    const titulo = cleanText(card.find('h2').first().text());
    if (!titulo) return;

    if (isMultiBookBundle(titulo)) {
      log.info('Item descartado por filtro contextual de box/coleção', { titulo });
      return;
    }

    const rawAsin = cleanText(card.attr('data-asin'));
    const linkHref =
      card.find('h2 a').attr('href') ||
      card.find('a:has(h2)').attr('href') ||
      card.find('a[href*="/dp/"]').first().attr('href');

    const dp =
      rawAsin && /^[A-Z0-9]{10}$/i.test(rawAsin)
        ? rawAsin.toUpperCase()
        : extractDpFromUrl(linkHref);

    if (!dp) return;
    if (resultados.some((item) => item.dp === dp)) return;

    const url = resolveAmazonUrl(linkHref, dp);

    let autor: string | null = null;
    const authorRows = card.find('.a-row.a-size-base.a-color-secondary');
    authorRows.each((__, rowEl) => {
      if (autor) return false;
      const row = $(rowEl);
      const text = cleanText(row.text());
      if (!text) return;

      // Evita linhas que contêm apenas formato/preço/data sem autor
      if (/^(capa comum|capa dura|ebook kindle|r\$|\d+\s+de\s)/i.test(text)) {
        return;
      }

      const authorLinks = row
        .find('a.a-size-base')
        .map((___, a) => cleanText($(a).text()))
        .get()
        .filter((name): name is string => Boolean(name && !/^(capa|ebook|kindle)/i.test(name)));

      if (authorLinks.length > 0) {
        autor = [...new Set(authorLinks)].join(', ');
        return false;
      }

      const candidate = text
        .replace(/^(por|by)\s+/i, '')
        .split('|')[0]
        .replace(/^(por|by)\s+/i, '')
        .trim();

      if (candidate && !/^\d{1,2}\s+[a-z]{3,}/i.test(candidate)) {
        autor = candidate;
        return false;
      }
    });

    const imgEl = card.find('img.s-image').first();
    const highResSrc = extractBestSrcFromSrcset(imgEl.attr('srcset'));
    const capa =
      validateCoverUrl(highResSrc) || validateCoverUrl(imgEl.attr('src'));

    resultados.push({
      dp,
      titulo,
      autor,
      capa,
      url,
      origem: 'amazon',
    });
  });

  log.info('Resultados orgânicos válidos filtrados', { totalFiltrado: resultados.length });
  return resultados;
}

/**
 * Extrai dinamicamente as facetas de idioma (`p_n_feature_nine_browse-bin`) exibidas
 * exclusivamente no bloco lateral de refinamento de idioma da Amazon Brasil.
 */
export function extractAvailableLanguageFacets(html: string): IdiomaDisponivel[] {
  const $ = cheerio.load(html);
  const facetas: IdiomaDisponivel[] = [];
  const seenIds = new Set<string>();

  const pushFacet = (browseBinId: string, rawLabel: string | null) => {
    if (!browseBinId || seenIds.has(browseBinId)) return;
    const nome = cleanText(rawLabel);
    if (!nome || nome.length > 40 || /^(ver mais|limpar|clear|qualquer idioma)/i.test(nome)) return;
    seenIds.add(browseBinId);
    facetas.push({
      nome,
      browseBinId,
      idiomaId: getLanguageByBrowseBinId(browseBinId),
    });
  };

  // Camada 1: itens oficiais <li id="p_n_feature_nine_browse-bin/<id>"> na sidebar de idioma
  $(`[id^="${AMAZON_BR_LANGUAGE_FACET_KEY}/"]`).each((_, el) => {
    const item = $(el);
    const attrId = item.attr('id') || '';
    const match = attrId.match(new RegExp(`^${AMAZON_BR_LANGUAGE_FACET_KEY}/([0-9]+)$`));
    if (!match) return;

    const label =
      item.find('span.a-size-base').first().text() ||
      item.find('a').first().text() ||
      item.text();
    pushFacet(match[1], label);
  });

  // Camada 2: links dentro do container específico de refinamento de idioma
  if (facetas.length === 0) {
    const facetRegex = new RegExp(`${AMAZON_BR_LANGUAGE_FACET_KEY}:([0-9]+)`, 'i');
    $(`#filter-${AMAZON_BR_LANGUAGE_FACET_KEY} a, #${AMAZON_BR_LANGUAGE_FACET_KEY} a`).each(
      (_, el) => {
        const link = $(el);
        const rawHref = link.attr('href');
        if (!rawHref) return;
        const decoded = safeDecodeURIComponent(rawHref);
        const match = decoded.match(facetRegex);
        if (!match) return;
        pushFacet(match[1], link.text());
      }
    );
  }

  return facetas;
}

interface JsonLdNode {
  '@type'?: string | string[];
  '@graph'?: JsonLdNode[];
  name?: string;
  author?: string | { name?: string } | Array<string | { name?: string }>;
  image?: string | string[];
  isbn?: string;
  numberOfPages?: number | string;
}

function isBookNode(item: JsonLdNode | null | undefined): boolean {
  if (!item || !item['@type']) return false;
  const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']];
  return types.some((t) => t === 'Book' || t === 'Product');
}

function extractJsonLd($: CheerioAPI): JsonLdNode | null {
  const scripts = $('script[type="application/ld+json"]');
  for (let i = 0; i < scripts.length; i += 1) {
    try {
      const raw = $(scripts[i]).html();
      if (!raw) continue;
      const parsed = JSON.parse(raw) as JsonLdNode | JsonLdNode[];
      const topLevel = Array.isArray(parsed) ? parsed : [parsed];

      for (const node of topLevel) {
        if (isBookNode(node)) return node;
        if (Array.isArray(node['@graph'])) {
          const nested = node['@graph'].find((child) => isBookNode(child));
          if (nested) return nested;
        }
      }
    } catch {
      // Ignora JSON-LD malformado
    }
  }
  return null;
}

function extractHighResCover($: CheerioAPI, jsonLd: JsonLdNode | null, avisos: string[]): string | null {
  const imgEl = $('#landingImage, #imgBlkFront, #ebooksImgBlkFront').first();
  const dynamicAttr = imgEl.attr('data-a-dynamic-image');

  if (dynamicAttr) {
    try {
      const imageMap = JSON.parse(dynamicAttr) as Record<string, [number, number]>;
      const entries = Object.entries(imageMap);
      if (entries.length > 0) {
        entries.sort((a, b) => {
          const areaA = (a[1]?.[0] || 0) * (a[1]?.[1] || 0);
          const areaB = (b[1]?.[0] || 0) * (b[1]?.[1] || 0);
          return areaB - areaA;
        });
        const bestUrl = validateCoverUrl(entries[0][0], avisos);
        if (bestUrl) return bestUrl;
      }
    } catch {
      avisos.push('Falha ao parsear JSON de data-a-dynamic-image');
    }
  }

  return (
    validateCoverUrl(imgEl.attr('src'), avisos) ||
    validateCoverUrl($('meta[property="og:image"]').attr('content'), avisos) ||
    validateCoverUrl(
      Array.isArray(jsonLd?.image) ? jsonLd.image[0] : jsonLd?.image,
      avisos
    )
  );
}

function cleanFormatLabel(raw: string | null): string | null {
  if (!raw) return null;
  // Remove preços acidentalmente concatenados (ex: "Capa comum R$ 49,90" -> "Capa comum")
  const withoutPrice = raw
    .replace(/R\$\s*[\d.,]+.*$/i, '')
    .replace(/a partir de.*$/i, '')
    .replace(/—.*$/, '')
    .trim();
  return cleanText(withoutPrice);
}

function extractOutrasEdicoes($: CheerioAPI, currentDp: string): OutraEdicao[] {
  const edicoes: OutraEdicao[] = [];
  const seenDps = new Set<string>();

  // Suporta tanto o layout clássico (#tmmSwatches li.swatchElement) quanto o grid moderno (#tmm-grid-swatch-*)
  const swatchNodes = $(
    '#tmmSwatches li.swatchElement, #tmmSwatches .swatchElement, [id^="tmm-grid-swatch-"]'
  );

  swatchNodes.each((_, el) => {
    const item = $(el);
    const ativo =
      item.hasClass('selected') ||
      item.find('.a-button-selected').length > 0 ||
      item.attr('aria-current') === 'true';

    const cleanItem = item.clone();
    cleanItem.find('script, style, noscript').remove();

    const formatoRaw =
      cleanItem.find('.slot-title span').first().text() ||
      cleanItem.find('.slot-title').first().text() ||
      cleanItem.find('.a-button-text > span').first().text() ||
      cleanItem.find('a.a-button-text').first().text();

    const formato = cleanFormatLabel(cleanText(formatoRaw));
    if (!formato) return;

    const href =
      item.find('a[href*="/dp/"], a[href*="/gp/product/"]').first().attr('href') ||
      item.attr('data-url');
    const dp = ativo ? currentDp : extractDpFromUrl(href);

    if (!dp || seenDps.has(dp)) return;
    seenDps.add(dp);

    const url = ativo
      ? `${AMAZON_BR_BASE_URL}/dp/${dp}`
      : resolveAmazonUrl(href, dp);

    edicoes.push({
      formato,
      dp,
      url,
      ativo,
    });
  });

  return edicoes;
}

interface DetailPair {
  label: string;
  value: string;
  source: string;
}

function normalizeLabelKey(label: string): string {
  return label
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Mescla TODAS as 3 camadas de detalhes técnicos em ordem de prioridade,
 * sem retorno antecipado na Camada 1 — garantindo que campos presentes apenas
 * em #detailBullets_feature_div ou tabelas técnicas nunca sejam perdidos.
 */
function collectDetailPairs($: CheerioAPI): {
  pairs: DetailPair[];
  fontesUsadas: string[];
} {
  const pairs: DetailPair[] = [];
  const seenKeys = new Set<string>();
  const fontesUsadas = new Set<string>();

  const pushPair = (label: string | null, value: string | null, source: string) => {
    if (!label || !value) return;
    const key = normalizeLabelKey(label);
    if (!key || seenKeys.has(key)) return;
    seenKeys.add(key);
    fontesUsadas.add(source);
    pairs.push({ label, value, source });
  };

  // Camada 1: #richProductInformation / #richProductInformation_feature_div
  const rpiContainer = $('#richProductInformation, #richProductInformation_feature_div');
  if (rpiContainer.length > 0) {
    rpiContainer.find('.rpi-attribute-content, li, .a-carousel-card').each((_, el) => {
      const node = $(el);
      const label = cleanText(node.find('.rpi-attribute-label').text());
      const value = cleanText(node.find('.rpi-attribute-value').text());
      pushPair(label, value, 'richProductInformation');
    });
  }

  // Camada 2: #detailBullets_feature_div (clonando e removendo <ul>/<style>/<script> aninhados)
  const bulletsContainer = $('#detailBullets_feature_div');
  if (bulletsContainer.length > 0) {
    bulletsContainer.find('li').each((_, el) => {
      const li = $(el).clone();
      li.find('ul, style, script').remove();

      const boldEl = li.find('span.a-text-bold').first();
      const boldText = cleanText(boldEl.text());
      if (!boldText) return;

      const label = boldText.replace(/[:\s]+$/, '').trim();
      boldEl.remove();
      const value = cleanText(li.text().replace(/^[:\s]+/, ''));
      pushPair(label, value, 'detailBullets_feature_div');
    });
  }

  // Camada 3: Tabelas técnicas
  const tableContainer = $(
    '#productDetails_detailBullets_sections1, #productDetails_techSpec_section_1'
  );
  if (tableContainer.length > 0) {
    tableContainer.find('tr').each((_, tr) => {
      const th = cleanText($(tr).find('th').text());
      const tdEl = $(tr).find('td').clone();
      tdEl.find('style, script').remove();
      const td = cleanText(tdEl.text());
      if (th && td) {
        pushPair(th.replace(/[:\s]+$/, ''), td, 'productDetails_table');
      }
    });
  }

  return { pairs, fontesUsadas: [...fontesUsadas] };
}

function findByLabelRegex(pairs: DetailPair[], regex: RegExp): string | null {
  const found = pairs.find((p) => regex.test(p.label));
  return found ? found.value : null;
}

export function parseProductDetails(
  html: string,
  dpConsultado: string,
  idiomaBusca: IdiomaId = DEFAULT_LANGUAGE_ID
): EnvelopeDetalhes {
  const $ = cheerio.load(html);
  const avisos: string[] = [];
  const jsonLd = extractJsonLd($);

  // Após extrair JSON-LD, remove todos os <script>, <style> e <noscript> do DOM
  // para impedir vazamento de snippets (ex.: uet() da Audible) em qualquer campo textual
  $('script, style, noscript').remove();

  // Título
  let titulo = cleanText($('#productTitle, #ebooksProductTitle').first().text());
  if (!titulo && jsonLd?.name) {
    titulo = cleanText(jsonLd.name);
    avisos.push('Título extraído via fallback JSON-LD');
  }
  if (!titulo) {
    const ogTitle = cleanText($('meta[property="og:title"]').attr('content'));
    if (ogTitle) {
      titulo = ogTitle.replace(/\s*\|\s*Amazon\.com\.br.*$/i, '').trim();
      avisos.push('Título extraído via fallback og:title');
    }
  }

  // Autor
  let autor: string | null = null;
  const authorLinks = $('#bylineInfo .author a')
    .map((_, a) => cleanText($(a).text()))
    .get()
    .filter((name): name is string => Boolean(name && !/^visite a p[áa]gina/i.test(name)));

  if (authorLinks.length > 0) {
    autor = [...new Set(authorLinks)].join(', ');
  } else if (jsonLd?.author) {
    const authors = Array.isArray(jsonLd.author) ? jsonLd.author : [jsonLd.author];
    const names = authors
      .map((a) => cleanText(typeof a === 'string' ? a : a?.name))
      .filter((n): n is string => Boolean(n));
    if (names.length > 0) {
      autor = [...new Set(names)].join(', ');
      avisos.push('Autor extraído via fallback JSON-LD');
    }
  }

  // Capa
  const capa = extractHighResCover($, jsonLd, avisos);

  // Outras edições e formato ativo
  const outrasEdicoes = extractOutrasEdicoes($, dpConsultado);
  const edicaoAtiva = outrasEdicoes.find((e) => e.ativo);

  let formato = edicaoAtiva?.formato ?? null;
  if (!formato) {
    const subtitle = cleanText($('#productSubtitle').text());
    if (subtitle) {
      formato = subtitle.split('–')[0].split('-')[0].trim() || null;
    }
  }

  // Mesclagem multi-camadas dos detalhes técnicos
  const { pairs, fontesUsadas } = collectDetailPairs($);
  const fonteDetalhes = fontesUsadas.length > 0 ? fontesUsadas.join(' + ') : null;
  if (!fonteDetalhes) {
    avisos.push('Nenhum bloco de detalhes técnicos encontrado no HTML');
  }

  const rawPaginas =
    findByLabelRegex(
      pairs,
      /(n[úu]mero de p[áa]ginas|print length|capa comum|capa dura|paperback|hardcover)/i
    ) || (jsonLd?.numberOfPages ? String(jsonLd.numberOfPages) : null);

  const rawIdioma = findByLabelRegex(pairs, /^(idioma|language)$/i);
  const rawEditora = findByLabelRegex(pairs, /^(editora|publisher)$/i);
  let rawDataPub = findByLabelRegex(pairs, /(data da publica[çc][ãa]o|publication date)/i);
  const rawIdade = findByLabelRegex(pairs, /(idade de leitura|reading age)/i);
  const rawIsbn10 = findByLabelRegex(pairs, /isbn-?10/i);
  const rawIsbn13 = findByLabelRegex(pairs, /isbn-?13/i);

  let editoraLimpa = rawEditora;
  if (rawEditora) {
    const parenDate = rawEditora.match(/\(([^)]+\d{4}[^)]*)\)/);
    if (!rawDataPub && parenDate) {
      rawDataPub = parenDate[1];
    }
    editoraLimpa = cleanText(rawEditora.split(';')[0].replace(/\([^)]*\)/g, ''));
  }

  const validDp = validateDp(dpConsultado, avisos) || dpConsultado;
  let isbn10 = validateIsbn10(rawIsbn10, avisos);
  let isbn13 = validateIsbn13(rawIsbn13, avisos);

  // Fallback de ISBN via JSON-LD ou derivação matemática cruzada (ISBN-10 <-> ISBN-13 / DP)
  if (!isbn13 && jsonLd?.isbn) {
    isbn13 = validateIsbn13(jsonLd.isbn, avisos);
  }
  if (!isbn10 && isValidIsbn10Checksum(validDp)) {
    isbn10 = validDp;
    avisos.push('ISBN-10 derivado do DP consultado');
  }
  if (!isbn13 && isbn10) {
    isbn13 = isbn10To13(isbn10);
    if (isbn13) avisos.push('ISBN-13 calculado a partir do ISBN-10');
  }
  if (!isbn10 && isbn13) {
    isbn10 = isbn13To10(isbn13);
    if (isbn10) avisos.push('ISBN-10 calculado a partir do ISBN-13');
  }

  const dados = {
    dp: validDp,
    titulo,
    autor,
    capa,
    formato,
    numeroPaginas: normalizePaginas(rawPaginas, avisos),
    idioma: normalizeLanguageName(rawIdioma),
    editora: editoraLimpa,
    dataPublicacao: normalizeDataPublicacao(rawDataPub, avisos),
    idadeLeitura: rawIdade,
    isbn10,
    isbn13,
    outrasEdicoes,
  };

  const camposAusentes = Object.entries(dados)
    .filter(([key, value]) => key !== 'outrasEdicoes' && value === null)
    .map(([key]) => key);

  return {
    dados,
    meta: {
      dpConsultado: validDp,
      idiomaBusca,
      dominio: AMAZON_BR_DOMAIN,
      origem: 'amazon',
      fonteDetalhes,
      camposAusentes,
      avisos,
    },
  };
}
