export const AMAZON_BR_DOMAIN = 'www.amazon.com.br';
export const AMAZON_BR_BASE_URL = `https://${AMAZON_BR_DOMAIN}`;
export const AMAZON_BR_BOOKS_NODE_ID = '6740748011';
export const AMAZON_BR_LANGUAGE_FACET_KEY = 'p_n_feature_nine_browse-bin';

export const ALLOWED_AMAZON_HOSTS = new Set([
  'www.amazon.com.br',
  'amazon.com.br',
]);

export type IdiomaId =
  | 'all'
  | 'pt-BR'
  | 'en-US'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE'
  | 'it-IT'
  | 'ja-JP'
  | 'zh-CN'
  | 'ko-KR'
  | 'ru-RU'
  | 'la-LA'
  | 'nl-NL'
  | 'pl-PL';

export type LanguageFilterMode = 'facet' | 'none' | 'suffix';

export const DEFAULT_LANGUAGE_ID: IdiomaId = 'pt-BR';

export interface LanguageConfig {
  id: IdiomaId;
  isoCode: string | null;
  iso639_2: string | null;
  amazonBrowseBinId: string | null;
  isbnPrefixes: string[];
  nome: string;
  aliases: string[];
  searchSuffix: string | null;
  defaultSearchTerm: string;
}

export const IDIOMAS: Record<IdiomaId, LanguageConfig> = {
  all: {
    id: 'all',
    isoCode: null,
    iso639_2: null,
    amazonBrowseBinId: null,
    isbnPrefixes: ['85', '65'],
    nome: 'Todos os idiomas',
    aliases: ['all', 'todos', 'any', 'qualquer'],
    searchSuffix: null,
    defaultSearchTerm: 'dom casmurro',
  },
  'pt-BR': {
    id: 'pt-BR',
    isoCode: 'pt',
    iso639_2: 'por',
    amazonBrowseBinId: '9754444011',
    isbnPrefixes: ['85', '65', '972', '989'],
    nome: 'Português',
    aliases: ['pt', 'pt-br', 'portugues', 'português', 'por'],
    searchSuffix: null,
    defaultSearchTerm: 'vidas secas',
  },
  'en-US': {
    id: 'en-US',
    isoCode: 'en',
    iso639_2: 'eng',
    amazonBrowseBinId: '8529758011',
    isbnPrefixes: ['0', '1'],
    nome: 'Inglês',
    aliases: ['en', 'en-us', 'en-gb', 'ingles', 'inglês', 'english', 'eng'],
    searchSuffix: 'em inglês',
    defaultSearchTerm: 'the name of the wind',
  },
  'es-ES': {
    id: 'es-ES',
    isoCode: 'es',
    iso639_2: 'spa',
    amazonBrowseBinId: '8529759011',
    isbnPrefixes: ['84', '607', '950', '987', '968'],
    nome: 'Espanhol',
    aliases: ['es', 'es-es', 'espanhol', 'español', 'spanish', 'spa'],
    searchSuffix: 'em espanhol',
    defaultSearchTerm: 'cien años de soledad',
  },
  'fr-FR': {
    id: 'fr-FR',
    isoCode: 'fr',
    iso639_2: 'fre',
    amazonBrowseBinId: '8529788011',
    isbnPrefixes: ['2'],
    nome: 'Francês',
    aliases: ['fr', 'fr-fr', 'frances', 'francês', 'français', 'french', 'fra', 'fre'],
    searchSuffix: 'em francês',
    defaultSearchTerm: 'le petit prince',
  },
  'de-DE': {
    id: 'de-DE',
    isoCode: 'de',
    iso639_2: 'ger',
    amazonBrowseBinId: '8529760011',
    isbnPrefixes: ['3'],
    nome: 'Alemão',
    aliases: ['de', 'de-de', 'alemao', 'alemão', 'deutsch', 'german', 'deu', 'ger'],
    searchSuffix: 'em alemão',
    defaultSearchTerm: 'der stechlin',
  },
  'it-IT': {
    id: 'it-IT',
    isoCode: 'it',
    iso639_2: 'ita',
    amazonBrowseBinId: '8529761011',
    isbnPrefixes: ['88'],
    nome: 'Italiano',
    aliases: ['it', 'it-it', 'italiano', 'italian', 'ita'],
    searchSuffix: 'em italiano',
    defaultSearchTerm: 'il nome della rosa',
  },
  'ja-JP': {
    id: 'ja-JP',
    isoCode: 'ja',
    iso639_2: 'jpn',
    amazonBrowseBinId: '8529762011',
    isbnPrefixes: ['4'],
    nome: 'Japonês',
    aliases: ['ja', 'ja-jp', 'japones', 'japonês', 'japanese', 'jpn'],
    searchSuffix: 'em japonês',
    defaultSearchTerm: 'norwegian wood',
  },
  'zh-CN': {
    id: 'zh-CN',
    isoCode: 'zh',
    iso639_2: 'chi',
    amazonBrowseBinId: '8529773011',
    isbnPrefixes: ['7', '957', '986'],
    nome: 'Chinês',
    aliases: ['zh', 'zh-cn', 'chines', 'chinês', 'chinese', 'chi', 'zho'],
    searchSuffix: 'em chinês',
    defaultSearchTerm: 'three body problem',
  },
  'ko-KR': {
    id: 'ko-KR',
    isoCode: 'ko',
    iso639_2: 'kor',
    amazonBrowseBinId: '8529776011',
    isbnPrefixes: ['89'],
    nome: 'Coreano',
    aliases: ['ko', 'ko-kr', 'coreano', 'korean', 'kor'],
    searchSuffix: 'em coreano',
    defaultSearchTerm: 'the vegetarian',
  },
  'ru-RU': {
    id: 'ru-RU',
    isoCode: 'ru',
    iso639_2: 'rus',
    amazonBrowseBinId: '8529819011',
    isbnPrefixes: ['5'],
    nome: 'Russo',
    aliases: ['ru', 'ru-ru', 'russo', 'russian', 'rus'],
    searchSuffix: 'em russo',
    defaultSearchTerm: 'crime and punishment',
  },
  'la-LA': {
    id: 'la-LA',
    isoCode: 'la',
    iso639_2: 'lat',
    amazonBrowseBinId: '8529806011',
    isbnPrefixes: [],
    nome: 'Latim',
    aliases: ['la', 'la-la', 'latim', 'latin', 'lat'],
    searchSuffix: 'em latim',
    defaultSearchTerm: 'aeneis',
  },
  'nl-NL': {
    id: 'nl-NL',
    isoCode: 'nl',
    iso639_2: 'dut',
    amazonBrowseBinId: '8529798011',
    isbnPrefixes: ['90'],
    nome: 'Holandês',
    aliases: ['nl', 'nl-nl', 'holandes', 'holandês', 'dutch', 'dut', 'nld'],
    searchSuffix: 'em holandês',
    defaultSearchTerm: 'het achterhuis',
  },
  'pl-PL': {
    id: 'pl-PL',
    isoCode: 'pl',
    iso639_2: 'pol',
    amazonBrowseBinId: '8529817011',
    isbnPrefixes: ['83'],
    nome: 'Polonês',
    aliases: ['pl', 'pl-pl', 'polones', 'polonês', 'polish', 'pol'],
    searchSuffix: 'em polonês',
    defaultSearchTerm: 'wiedzmin',
  },
};

const ISO_TO_LANGUAGE_NAME: Record<string, string> = {
  pt: 'Português',
  por: 'Português',
  'pt-br': 'Português',
  'pt-pt': 'Português',
  en: 'Inglês',
  eng: 'Inglês',
  'en-us': 'Inglês',
  'en-gb': 'Inglês',
  es: 'Espanhol',
  spa: 'Espanhol',
  fr: 'Francês',
  fre: 'Francês',
  fra: 'Francês',
  de: 'Alemão',
  ger: 'Alemão',
  deu: 'Alemão',
  it: 'Italiano',
  ita: 'Italiano',
  ja: 'Japonês',
  jpn: 'Japonês',
  ru: 'Russo',
  rus: 'Russo',
  zh: 'Chinês',
  chi: 'Chinês',
  zho: 'Chinês',
  ko: 'Coreano',
  kor: 'Coreano',
  la: 'Latim',
  lat: 'Latim',
  nl: 'Holandês',
  dut: 'Holandês',
  nld: 'Holandês',
  pl: 'Polonês',
  pol: 'Polonês',
};

const BROWSE_BIN_TO_LANGUAGE_ID = new Map<string, IdiomaId>(
  Object.values(IDIOMAS)
    .filter((l): l is LanguageConfig & { amazonBrowseBinId: string } => Boolean(l.amazonBrowseBinId))
    .map((l) => [l.amazonBrowseBinId, l.id])
);

function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function getLanguageByBrowseBinId(browseBinId: string): IdiomaId | null {
  return BROWSE_BIN_TO_LANGUAGE_ID.get(browseBinId.trim()) ?? null;
}

export function getLanguage(input?: string | null): LanguageConfig {
  if (!input) return IDIOMAS[DEFAULT_LANGUAGE_ID];

  const normalized = input.trim();
  if (normalized in IDIOMAS) {
    return IDIOMAS[normalized as IdiomaId];
  }

  const lower = normalized.toLowerCase();
  const asciiLower = stripDiacritics(lower);

  const found = Object.values(IDIOMAS).find(
    (lang) =>
      lang.id.toLowerCase() === lower ||
      lang.isoCode === lower ||
      lang.iso639_2 === lower ||
      stripDiacritics(lang.nome.toLowerCase()) === asciiLower ||
      lang.aliases.includes(lower) ||
      lang.aliases.includes(asciiLower)
  );

  if (!found) {
    const validos = Object.values(IDIOMAS)
      .map((l) => `${l.id} (${l.nome})`)
      .join(', ');
    throw new Error(`Idioma inválido: "${input}". Opções válidas: ${validos}`);
  }

  return found;
}

export function normalizeLanguageName(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (ISO_TO_LANGUAGE_NAME[lower]) {
    return ISO_TO_LANGUAGE_NAME[lower];
  }

  const asciiLower = stripDiacritics(lower);
  const matched = Object.values(IDIOMAS).find(
    (lang) =>
      stripDiacritics(lang.nome.toLowerCase()) === asciiLower ||
      lang.aliases.includes(asciiLower)
  );

  return matched ? matched.nome : trimmed;
}

export function buildSearchTermWithLanguage(
  termo: string | null | undefined,
  langConfig: LanguageConfig = IDIOMAS[DEFAULT_LANGUAGE_ID]
): string {
  const termoLimpo = (termo || '').trim() || langConfig.defaultSearchTerm;
  if (!langConfig.searchSuffix) {
    return termoLimpo;
  }

  const termoAscii = stripDiacritics(termoLimpo.toLowerCase());
  const suffixAscii = stripDiacritics(langConfig.searchSuffix.toLowerCase());

  if (termoAscii.endsWith(suffixAscii)) {
    return termoLimpo;
  }

  return `${termoLimpo} ${langConfig.searchSuffix}`;
}

export interface BuiltAmazonSearchUrl {
  url: string;
  termoLimpo: string;
  termoConsultado: string;
  rhParam: string | null;
  filterMode: LanguageFilterMode;
}

/**
 * Constrói a URL de busca na Amazon Brasil usando preferencialmente a faceta nativa de idioma
 * (`rh=n:6740748011,p_n_feature_nine_browse-bin:<id>`), mantendo a query `k=` limpa e sem
 * poluição textual. Suporta ainda modo `'none'` (sem filtro) e `'suffix'` (modo legado).
 */
export function buildAmazonSearchUrl(
  termo: string | null | undefined,
  langConfig: LanguageConfig = IDIOMAS[DEFAULT_LANGUAGE_ID],
  mode: LanguageFilterMode = 'facet'
): BuiltAmazonSearchUrl {
  const termoLimpo = (termo || '').trim() || langConfig.defaultSearchTerm;

  if (mode === 'suffix') {
    const termoConsultado = buildSearchTermWithLanguage(termoLimpo, langConfig);
    return {
      url: `${AMAZON_BR_BASE_URL}/s?k=${encodeURIComponent(termoConsultado)}&i=stripbooks`,
      termoLimpo,
      termoConsultado,
      rhParam: null,
      filterMode: 'suffix',
    };
  }

  if (mode === 'facet' && langConfig.amazonBrowseBinId) {
    const rhParam = `n:${AMAZON_BR_BOOKS_NODE_ID},${AMAZON_BR_LANGUAGE_FACET_KEY}:${langConfig.amazonBrowseBinId}`;
    return {
      url: `${AMAZON_BR_BASE_URL}/s?k=${encodeURIComponent(termoLimpo)}&i=stripbooks&rh=${encodeURIComponent(rhParam)}`,
      termoLimpo,
      termoConsultado: termoLimpo,
      rhParam,
      filterMode: 'facet',
    };
  }

  return {
    url: `${AMAZON_BR_BASE_URL}/s?k=${encodeURIComponent(termoLimpo)}&i=stripbooks`,
    termoLimpo,
    termoConsultado: termoLimpo,
    rhParam: null,
    filterMode: 'none',
  };
}
