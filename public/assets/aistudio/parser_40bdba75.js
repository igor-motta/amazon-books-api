import * as cheerio from 'cheerio';
import { AMAZON_BR_BASE_URL, AMAZON_BR_DOMAIN, DEFAULT_LANGUAGE_ID } from './locales.js';
import { logger } from './logger.js';

const MESES_PT_EN = {
  jan: '01',
  janeiro: '01',
  january: '01',
  fev: '02',
  fevereiro: '02',
  feb: '02',
  february: '02',
  mar: '03',
  marco: '03',
  março: '03',
  march: '03',
  abr: '04',
  abril: '04',
  apr: '04',
  april: '04',
  mai: '05',
  maio: '05',
  may: '05',
  jun: '06',
  junho: '06',
  june: '06',
  jul: '07',
  julho: '07',
  july: '07',
  ago: '08',
  agosto: '08',
  aug: '08',
  august: '08',
  set: '09',
  setembro: '09',
  sep: '09',
  sept: '09',
  september: '09',
  out: '10',
  outubro: '10',
  oct: '10',
  october: '10',
  nov: '11',
  novembro: '11',
  november: '11',
  dez: '12',
  dezembro: '12',
  dec: '12',
  december: '12',
};

const MULTI_LIVRO_REGEX =
  /\b(box|kit|cole[çc][ãa]o|colecci[óo]n|collection|trilogia|trilogy|tetralogia|combo|pack|bundle|boxset|coffret|volumes?|livros|books|libros|livres)\b/i;

export function cleanText(str) {
  if (typeof str !== 'string') return null;
  const cleaned = str
    .replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

export function extractDpFromUrl(href) {
  if (!href) return null;
  const decoded = decodeURIComponent(href);
  const match = decoded.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?#]|$)/i);
  return match ? match[1].toUpperCase() : null;
}

function resolveAmazonUrl(href, fallbackDp) {
  const fallbackUrl = `${AMAZON_BR_BASE_URL}/dp/${fallbackDp}`;
  if (!href) return fallbackUrl;

  try {
    const resolved = new URL(href, AMAZON_BR_BASE_URL);
    resolved.hash = '';
    return resolved.toString();
  } catch {
    return fallbackUrl;
  }
}

function validateDp(val, avisos) {
  const cleaned = cleanText(val)?.toUpperCase() ?? null;
  if (!cleaned) return null;
  if (!/^[A-Z0-9]{10}$/.test(cleaned)) {
    avisos.push(`DP inválido descartado: "${cleaned}"`);
    return null;
  }
  return cleaned;
}

function validateIsbn10(val, avisos) {
  const cleaned = cleanText(val)?.replace(/[-\s]/g, '').toUpperCase() ?? null;
  if (!cleaned) return null;
  if (!/^[0-9]{9}[0-9X]$/.test(cleaned)) {
    avisos.push(`ISBN-10 inválido descartado: "${val}"`);
    return null;
  }
  return cleaned;
}

function validateIsbn13(val, avisos) {
  const cleaned = cleanText(val)?.replace(/[-\s]/g, '') ?? null;
  if (!cleaned) return null;
  if (!/^(978|979)[0-9]{10}$/.test(cleaned)) {
    avisos.push(`ISBN-13 inválido descartado: "${val}"`);
    return null;
  }
  return cleaned;
}

function validateCoverUrl(val, avisos) {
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

function normalizePaginas(val, avisos) {
  const cleaned = cleanText(val);
  if (!cleaned) return null;
  const match = cleaned.match(/(\d[\d.]*)/);
  if (!match) {
    avisos.push(`Número de páginas inválido descartado: "${cleaned}"`);
    return null;
  }
  const num = Number.parseInt(match[1].replace(/\./g, ''), 10);
  if (!Number.isInteger(num) || num <= 0) {
    avisos.push(`Número de páginas não positivo descartado: "${cleaned}"`);
    return null;
  }
  return num;
}

export function normalizeDataPublicacao(val, avisos = []) {
  const cleaned = cleanText(val);
  if (!cleaned) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return cleaned;
  }

  // Formato PT-BR: "24 agosto 2020" ou "10 mar. 2022"
  const ptMatch = cleaned
    .toLowerCase()
    .match(/(\d{1,2})\s+(?:de\s+)?([a-zç]+)\.?\s+(?:de\s+)?(\d{4})/);

  if (ptMatch) {
    const day = ptMatch[1].padStart(2, '0');
    const month = MESES_PT_EN[ptMatch[2]];
    const year = ptMatch[3];
    if (month) {
      return `${year}-${month}-${day}`;
    }
  }

  // Formato inglês (comum em importados na Amazon BR): "August 24, 2020"
  const enMatch = cleaned.toLowerCase().match(/([a-z]+)\.?\s+(\d{1,2}),\s*(\d{4})/);
  if (enMatch) {
    const month = MESES_PT_EN[enMatch[1]];
    if (month) {
      return `${enMatch[3]}-${month}-${enMatch[2].padStart(2, '0')}`;
    }
  }

  // Formato DD/MM/YYYY
  const brSlash = cleaned.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brSlash) {
    return `${brSlash[3]}-${brSlash[2]}-${brSlash[1]}`;
  }

  avisos.push(`Data de publicação não pôde ser convertida para ISO: "${cleaned}"`);
  return null;
}

export function parseSearchResults(html) {
  const $ = cheerio.load(html);
  const cards = $('div[data-component-type="s-search-result"]');

  logger.info('Cards brutos encontrados na busca', { totalBruto: cards.length });

  const resultados = [];

  cards.each((_, el) => {
    if (resultados.length >= 10) return false;

    const card = $(el);

    const isSponsored =
      card.hasClass('AdHolder') ||
      card.find('.puis-sponsored-label-text').length > 0 ||
      /patrocinado/i.test(card.find('.s-label-popover-default').text());

    if (isSponsored) return;

    const titulo = cleanText(card.find('h2').text());
    if (!titulo) return;

    if (MULTI_LIVRO_REGEX.test(titulo)) {
      logger.info('Item descartado por filtro de box/coleção', { titulo });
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

    let autor = null;
    const authorRow = card.find('.a-row.a-size-base.a-color-secondary').first();
    if (authorRow.length) {
      const authorLinks = authorRow
        .find('a.a-size-base')
        .map((__, a) => cleanText($(a).text()))
        .get()
        .filter(Boolean);

      if (authorLinks.length > 0) {
        autor = authorLinks.join(', ');
      } else {
        const rawAuthorText = cleanText(authorRow.text());
        if (rawAuthorText) {
          const cleanedAuthor = rawAuthorText
            .replace(/^(por|by)\s+/i, '')
            .split('|')[0]
            .trim();
          autor = cleanedAuthor || null;
        }
      }
    }

    const imgEl = card.find('img.s-image').first();
    const capa = validateCoverUrl(imgEl.attr('src'), []);

    resultados.push({
      dp,
      titulo,
      autor,
      capa,
      url,
    });
  });

  logger.info('Resultados orgânicos válidos filtrados', { totalFiltrado: resultados.length });
  return resultados;
}

function extractJsonLd($) {
  const scripts = $('script[type="application/ld+json"]');
  for (let i = 0; i < scripts.length; i += 1) {
    try {
      const raw = $(scripts[i]).html();
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      const book = items.find(
        (item) =>
          item['@type'] === 'Book' ||
          item['@type'] === 'Product' ||
          (Array.isArray(item['@type']) && item['@type'].includes('Book'))
      );
      if (book) return book;
    } catch {
      // Ignora JSON-LD malformado
    }
  }
  return null;
}

function extractHighResCover($, jsonLd, avisos) {
  const imgEl = $('#landingImage, #imgBlkFront').first();
  const dynamicAttr = imgEl.attr('data-a-dynamic-image');

  if (dynamicAttr) {
    try {
      const imageMap = JSON.parse(dynamicAttr);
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

function extractOutrasEdicoes($, currentDp) {
  const edicoes = [];
  const seenDps = new Set();

  $('#tmmSwatches li.swatchElement, #tmmSwatches .swatchElement').each((_, el) => {
    const item = $(el);
    const ativo =
      item.hasClass('selected') || item.find('.a-button-selected').length > 0;

    const formatoRaw =
      item.find('.a-button-text > span').first().text() ||
      item.find('.slot-title').first().text() ||
      item.find('a.a-button-text').first().text();

    const formato = cleanText(formatoRaw);
    if (!formato) return;

    const href = item.find('a[href*="/dp/"], a[href*="/gp/product/"]').attr('href');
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

function collectDetailPairs($) {
  const pairs = [];
  let fonteDetalhes = null;

  // Camada 1: #richProductInformation / #richProductInformation_feature_div
  const rpiContainer = $('#richProductInformation, #richProductInformation_feature_div');
  if (rpiContainer.length > 0) {
    rpiContainer.find('.rpi-attribute-content, li, .a-carousel-card').each((_, el) => {
      const node = $(el);
      const label = cleanText(node.find('.rpi-attribute-label').text());
      const value = cleanText(node.find('.rpi-attribute-value').text());
      if (label && value) {
        pairs.push({ label, value });
      }
    });
    if (pairs.length > 0) {
      fonteDetalhes = 'richProductInformation';
      return { pairs, fonteDetalhes };
    }
  }

  // Camada 2: #detailBullets_feature_div
  const bulletsContainer = $('#detailBullets_feature_div');
  if (bulletsContainer.length > 0) {
    bulletsContainer.find('li').each((_, el) => {
      const li = $(el);
      const boldText = cleanText(li.find('span.a-text-bold').first().text());
      if (!boldText) return;

      const label = boldText.replace(/[:\s]+$/, '').trim();
      const fullText = cleanText(li.text()) || '';
      const value = cleanText(fullText.replace(boldText, '').replace(/^[:\s]+/, ''));
      if (label && value) {
        pairs.push({ label, value });
      }
    });
    if (pairs.length > 0) {
      fonteDetalhes = 'detailBullets_feature_div';
      return { pairs, fonteDetalhes };
    }
  }

  // Camada 3: Tabelas técnicas
  const tableContainer = $('#productDetails_detailBullets_sections1, #productDetails_techSpec_section_1');
  if (tableContainer.length > 0) {
    tableContainer.find('tr').each((_, tr) => {
      const th = cleanText($(tr).find('th').text());
      const td = cleanText($(tr).find('td').text());
      if (th && td) {
        pairs.push({ label: th.replace(/[:\s]+$/, ''), value: td });
      }
    });
    if (pairs.length > 0) {
      fonteDetalhes = 'productDetails_table';
    }
  }

  return { pairs, fonteDetalhes };
}

function findByLabelRegex(pairs, regex) {
  const found = pairs.find((p) => regex.test(p.label));
  return found ? found.value : null;
}

export function parseProductDetails(html, dpConsultado, idiomaBusca = DEFAULT_LANGUAGE_ID) {
  const $ = cheerio.load(html);
  const avisos = [];
  const jsonLd = extractJsonLd($);

  // Título
  let titulo = cleanText($('#productTitle').text());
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
  let autor = null;
  const authorLinks = $('#bylineInfo .author a')
    .map((_, a) => cleanText($(a).text()))
    .get()
    .filter((name) => name && !/^visite a p[áa]gina/i.test(name));

  if (authorLinks.length > 0) {
    autor = [...new Set(authorLinks)].join(', ');
  } else if (jsonLd?.author) {
    const authors = Array.isArray(jsonLd.author) ? jsonLd.author : [jsonLd.author];
    const names = authors.map((a) => cleanText(typeof a === 'string' ? a : a?.name)).filter(Boolean);
    if (names.length > 0) {
      autor = names.join(', ');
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

  // Detalhes técnicos por rótulo (PT-BR e EN para livros importados vendidos na Amazon BR)
  const { pairs, fonteDetalhes } = collectDetailPairs($);
  if (!fonteDetalhes) {
    avisos.push('Nenhum bloco de detalhes técnicos encontrado no HTML');
  }

  const rawPaginas = findByLabelRegex(
    pairs,
    /(n[úu]mero de p[áa]ginas|print length|capa comum|capa dura|paperback|hardcover)/i
  );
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

  const dados = {
    dp: validateDp(dpConsultado, avisos) || dpConsultado,
    titulo,
    autor,
    capa,
    formato,
    numeroPaginas: normalizePaginas(rawPaginas, avisos),
    idioma: rawIdioma,
    editora: editoraLimpa,
    dataPublicacao: normalizeDataPublicacao(rawDataPub, avisos),
    idadeLeitura: rawIdade,
    isbn10: validateIsbn10(rawIsbn10, avisos),
    isbn13: validateIsbn13(rawIsbn13, avisos),
    outrasEdicoes,
  };

  const camposAusentes = Object.entries(dados)
    .filter(([key, value]) => key !== 'outrasEdicoes' && value === null)
    .map(([key]) => key);

  return {
    dados,
    meta: {
      dpConsultado,
      idiomaBusca,
      dominio: AMAZON_BR_DOMAIN,
      origem: 'amazon',
      fonteDetalhes,
      camposAusentes,
      avisos,
    },
  };
}