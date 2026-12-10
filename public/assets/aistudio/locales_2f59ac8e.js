export const AMAZON_BR_DOMAIN = 'www.amazon.com.br';
export const AMAZON_BR_BASE_URL = 'https://www.amazon.com.br';
export const DEFAULT_LANGUAGE_ID = 'pt-BR';

export const IDIOMAS = {
  'pt-BR': {
    id: 'pt-BR',
    nome: 'Português',
    aliases: ['pt', 'pt-br', 'portugues', 'português'],
    searchSuffix: null,
    defaultSearchTerm: 'vidas secas',
  },
  'en-US': {
    id: 'en-US',
    nome: 'Inglês',
    aliases: ['en', 'en-us', 'ingles', 'inglês', 'english'],
    searchSuffix: 'em inglês',
    defaultSearchTerm: 'the name of the wind',
  },
  'es-ES': {
    id: 'es-ES',
    nome: 'Espanhol',
    aliases: ['es', 'es-es', 'espanhol', 'español', 'spanish'],
    searchSuffix: 'em espanhol',
    defaultSearchTerm: 'cien años de soledad',
  },
  'fr-FR': {
    id: 'fr-FR',
    nome: 'Francês',
    aliases: ['fr', 'fr-fr', 'frances', 'francês', 'français', 'french'],
    searchSuffix: 'em francês',
    defaultSearchTerm: 'le petit prince',
  },
  'de-DE': {
    id: 'de-DE',
    nome: 'Alemão',
    aliases: ['de', 'de-de', 'alemao', 'alemão', 'deutsch', 'german'],
    searchSuffix: 'em alemão',
    defaultSearchTerm: 'der stechlin',
  },
  'it-IT': {
    id: 'it-IT',
    nome: 'Italiano',
    aliases: ['it', 'it-it', 'italiano', 'italian'],
    searchSuffix: 'em italiano',
    defaultSearchTerm: 'il nome della rosa',
  },
  'ja-JP': {
    id: 'ja-JP',
    nome: 'Japonês',
    aliases: ['ja', 'ja-jp', 'japones', 'japonês', 'japanese'],
    searchSuffix: 'em japonês',
    defaultSearchTerm: 'norwegian wood',
  },
};

export function getLanguage(input) {
  if (!input) return IDIOMAS[DEFAULT_LANGUAGE_ID];

  const normalized = input.trim();
  if (IDIOMAS[normalized]) {
    return IDIOMAS[normalized];
  }

  const lower = normalized.toLowerCase();
  const found = Object.values(IDIOMAS).find(
    (lang) =>
      lang.id.toLowerCase() === lower ||
      lang.nome.toLowerCase() === lower ||
      lang.aliases.includes(lower)
  );

  if (!found) {
    const validos = Object.values(IDIOMAS)
      .map((l) => `${l.id} (${l.nome})`)
      .join(', ');
    throw new Error(`Idioma inválido: "${input}". Opções válidas: ${validos}`);
  }

  return found;
}

export function buildSearchTermWithLanguage(termo, langConfig = IDIOMAS[DEFAULT_LANGUAGE_ID]) {
  const termoLimpo = (termo || '').trim() || langConfig.defaultSearchTerm;
  if (!langConfig.searchSuffix) {
    return termoLimpo;
  }

  const suffixLower = langConfig.searchSuffix.toLowerCase();
  if (termoLimpo.toLowerCase().endsWith(suffixLower)) {
    return termoLimpo;
  }

  return `${termoLimpo} ${langConfig.searchSuffix}`;
}