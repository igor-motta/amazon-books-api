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

export interface IdiomaDisponivel {
  nome: string;
  browseBinId: string;
  idiomaId: IdiomaId | null;
}

export interface ItemBusca {
  dp: string;
  titulo: string;
  autor: string | null;
  capa: string | null;
  url: string;
  origem?: 'amazon' | 'google-books' | 'open-library';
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

export interface OutraEdicao {
  formato: string;
  dp: string;
  url: string;
  ativo: boolean;
}

export interface DetalhesLivroDados {
  dp: string;
  titulo: string | null;
  autor: string | null;
  capa: string | null;
  formato: string | null;
  numeroPaginas: number | null;
  idioma: string | null;
  editora: string | null;
  dataPublicacao: string | null;
  idadeLeitura: string | null;
  isbn10: string | null;
  isbn13: string | null;
  outrasEdicoes: OutraEdicao[];
}

export interface EnvelopeDetalhes {
  dados: DetalhesLivroDados;
  meta: {
    dpConsultado: string;
    urlConsultada?: string;
    idiomaBusca: IdiomaId;
    dominio: string;
    origem: 'amazon' | 'brasilapi' | 'google-books' | 'open-library';
    fonteDetalhes: string | null;
    camposAusentes: string[];
    avisos: string[];
    cacheHit?: boolean;
    tempoMs?: number;
  };
}

export interface CacheStats {
  adapter: string;
  entries: number;
  hits: number;
  misses: number;
}

export interface PackageFile {
  name: string;
  language: string;
  size: number;
  lines: number;
  content: string;
}

export const LANGUAGE_OPTIONS: Array<{ id: IdiomaId; label: string; sample: string }> = [
  { id: 'all', label: 'Todos os idiomas', sample: 'dom casmurro' },
  { id: 'pt-BR', label: 'Português (BR)', sample: 'vidas secas' },
  { id: 'en-US', label: 'Inglês', sample: 'the name of the wind' },
  { id: 'es-ES', label: 'Espanhol', sample: 'cien años de soledad' },
  { id: 'fr-FR', label: 'Francês', sample: 'le petit prince' },
  { id: 'de-DE', label: 'Alemão', sample: 'der stechlin' },
  { id: 'it-IT', label: 'Italiano', sample: 'il nome della rosa' },
  { id: 'ja-JP', label: 'Japonês', sample: 'norwegian wood' },
  { id: 'zh-CN', label: 'Chinês', sample: 'three body problem' },
  { id: 'ko-KR', label: 'Coreano', sample: 'the vegetarian' },
  { id: 'ru-RU', label: 'Russo', sample: 'crime and punishment' },
  { id: 'la-LA', label: 'Latim', sample: 'aeneis' },
  { id: 'nl-NL', label: 'Holandês', sample: 'het achterhuis' },
  { id: 'pl-PL', label: 'Polonês', sample: 'wiedzmin' },
];
