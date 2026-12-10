import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  LANGUAGE_OPTIONS,
  type CacheStats,
  type EnvelopeDetalhes,
  type IdiomaId,
  type ItemBusca,
  type LanguageFilterMode,
  type SearchBooksResponse,
} from '../types';
import { BookCover } from './BookCover';

const QUICK_EXAMPLES = [
  {
    label: 'Vidas Secas (PT-BR)',
    mode: 'search' as const,
    termo: 'vidas secas',
    idioma: 'pt-BR' as IdiomaId,
  },
  {
    label: 'The Name of the Wind (Inglês)',
    mode: 'search' as const,
    termo: 'the name of the wind',
    idioma: 'en-US' as IdiomaId,
  },
  {
    label: 'Norwegian Wood (Japonês)',
    mode: 'search' as const,
    termo: 'norwegian wood',
    idioma: 'ja-JP' as IdiomaId,
  },
  {
    label: 'ISBN-10 físico (8535914846)',
    mode: 'dp' as const,
    dp: '8535914846',
    titulo: '',
    autor: '',
    idioma: 'pt-BR' as IdiomaId,
  },
  {
    label: 'ASIN Kindle B0...',
    mode: 'dp' as const,
    dp: 'B00A3D1Y3K',
    titulo: 'A Menina que Roubava Livros',
    autor: 'Markus Zusak',
    idioma: 'pt-BR' as IdiomaId,
  },
];

function formatOriginLabel(origem: string) {
  if (origem === 'amazon') return 'Amazon Brasil';
  if (origem === 'brasilapi') return 'BrasilAPI (Fallback ISBN)';
  if (origem === 'google-books') return 'Google Books (Fallback)';
  if (origem === 'open-library') return 'Open Library (Fallback)';
  return origem;
}

const ASSOCIATE_TAG_STORAGE_KEY = 'folio_amazon_associate_tag';
const ASSOCIATE_TAG_REGEX = /^[a-zA-Z0-9._-]{2,64}$/;

function buildAmazonAffiliateUrl(rawUrl: string, tag: string): string {
  const cleanTag = tag.trim();
  if (!cleanTag || !ASSOCIATE_TAG_REGEX.test(cleanTag)) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.amazon.com.br' || parsed.hostname === 'amazon.com.br')
    ) {
      parsed.searchParams.set('tag', cleanTag);
      return parsed.toString();
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

export function ConsultasView() {
  const [mode, setMode] = useState<'search' | 'dp'>('search');
  const [termo, setTermo] = useState('vidas secas');
  const [dpInput, setDpInput] = useState('8535914846');
  const [kindleTitle, setKindleTitle] = useState('');
  const [kindleAuthor, setKindleAuthor] = useState('');
  const [idioma, setIdioma] = useState<IdiomaId>('pt-BR');
  const [languageFilterMode, setLanguageFilterMode] = useState<LanguageFilterMode>('facet');
  const [associateTag, setAssociateTag] = useState<string>(() => {
    try {
      return window.localStorage.getItem(ASSOCIATE_TAG_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });

  const [noCache, setNoCache] = useState(false);
  const [apiFallback, setApiFallback] = useState(true);
  const [forceFallback, setForceFallback] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResponse, setSearchResponse] = useState<SearchBooksResponse | null>(null);

  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [selectedDetails, setSelectedDetails] = useState<EnvelopeDetalhes | null>(null);
  const [activeDp, setActiveDp] = useState<string | null>(null);
  const [showJson, setShowJson] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [clearingCache, setClearingCache] = useState(false);

  const refreshCacheStats = useCallback(async () => {
    try {
      const res = await fetch('/api/cache/stats');
      if (res.ok) {
        const data = (await res.json()) as CacheStats;
        setCacheStats(data);
      }
    } catch {
      // Ignora erro silencioso de stats
    }
  }, []);

  useEffect(() => {
    refreshCacheStats();
  }, [refreshCacheStats]);

  useEffect(() => {
    try {
      const cleaned = associateTag.trim();
      if (cleaned) {
        window.localStorage.setItem(ASSOCIATE_TAG_STORAGE_KEY, cleaned);
      } else {
        window.localStorage.removeItem(ASSOCIATE_TAG_STORAGE_KEY);
      }
    } catch {
      // Ignora erro de localStorage
    }
  }, [associateTag]);

  const validAssociateTag = ASSOCIATE_TAG_REGEX.test(associateTag.trim())
    ? associateTag.trim()
    : '';

  const fetchDetails = useCallback(
    async (target: {
      dp: string;
      url?: string | null;
      titulo?: string | null;
      autor?: string | null;
      overrideIdioma?: IdiomaId;
    }) => {
      setLoadingDetails(true);
      setDetailsError(null);
      setActiveDp(target.dp);

      try {
        const res = await fetch('/api/books/details', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dp: target.dp,
            url: target.url ?? undefined,
            titulo: target.titulo ?? undefined,
            autor: target.autor ?? undefined,
            idioma: target.overrideIdioma ?? idioma,
            associateTag: validAssociateTag || undefined,
            noCache,
            apiFallback,
            forceFallback,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            data.details?.join('; ') || data.error || 'Não foi possível consultar os detalhes.'
          );
        }
        setSelectedDetails(data as EnvelopeDetalhes);
        refreshCacheStats();
      } catch (err) {
        setDetailsError(err instanceof Error ? err.message : 'Erro ao consultar detalhes');
        setSelectedDetails(null);
      } finally {
        setLoadingDetails(false);
      }
    },
    [apiFallback, forceFallback, idioma, noCache, refreshCacheStats, validAssociateTag]
  );

  const runSearch = useCallback(
    async (queryTerm: string, queryLang: IdiomaId, overrideFilterMode?: LanguageFilterMode) => {
      const effectiveMode = overrideFilterMode ?? languageFilterMode;
      setSearching(true);
      setSearchError(null);
      try {
        const params = new URLSearchParams({
          q: queryTerm,
          idioma: queryLang,
          languageFilterMode: effectiveMode,
          limit: '10',
          noCache: String(noCache),
          apiFallback: String(apiFallback),
          forceFallback: String(forceFallback),
        });
        if (validAssociateTag) {
          params.set('associateTag', validAssociateTag);
        }
        const res = await fetch(`/api/books/search?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.details?.join('; ') || data.error || 'Falha ao buscar livros.');
        }
        setSearchResponse(data as SearchBooksResponse);
        refreshCacheStats();
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Erro na consulta');
      } finally {
        setSearching(false);
      }
    },
    [apiFallback, forceFallback, languageFilterMode, noCache, refreshCacheStats, validAssociateTag]
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'search') {
      if (!termo.trim()) return;
      await runSearch(termo.trim(), idioma);
    } else {
      if (!dpInput.trim()) return;
      await fetchDetails({
        dp: dpInput.trim().toUpperCase(),
        titulo: kindleTitle.trim() || undefined,
        autor: kindleAuthor.trim() || undefined,
      });
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      const res = await fetch('/api/cache/clear', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        if (data.stats) setCacheStats(data.stats);
      }
    } finally {
      setClearingCache(false);
    }
  };

  const handleCopyJson = async () => {
    if (!selectedDetails) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(selectedDetails, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Clipboard indisponível
    }
  };

  const applyExample = (ex: (typeof QUICK_EXAMPLES)[number]) => {
    setIdioma(ex.idioma);
    if (ex.mode === 'search') {
      setMode('search');
      setTermo(ex.termo);
      setLanguageFilterMode('facet');
      runSearch(ex.termo, ex.idioma, 'facet');
    } else {
      setMode('dp');
      setDpInput(ex.dp);
      setKindleTitle(ex.titulo);
      setKindleAuthor(ex.autor);
      fetchDetails({
        dp: ex.dp,
        titulo: ex.titulo || undefined,
        autor: ex.autor || undefined,
        overrideIdioma: ex.idioma,
      });
    }
  };

  const isKindleLike = /^B0[A-Z0-9]{0,8}$/i.test(dpInput.trim());

  return (
    <section className="space-y-10">
      {/* Cabeçalho editorial */}
      <div className="border-b border-[#E5E5E0] pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <p className="text-xs tracking-[0.12em] uppercase text-[#5C5C57]">
            Catálogo em tempo real · Amazon Brasil + Fallback Inteligente
          </p>
          <h1 className="mt-3 text-3xl sm:text-4xl font-editorial font-medium tracking-tight text-[#141413] max-w-2xl">
            Consulte livros, edições e fichas catalográficas
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[#5C5C57] max-w-2xl">
            Execute consultas reais usando a instância de servidor do pacote{' '}
            <span className="font-mono text-[13px] text-[#141413]">@folio/amazon-books-br</span>,
            navegue entre formatos e inspecione a resposta validada pelo Zod.
          </p>
        </div>

        {cacheStats && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#5C5C57] border-t lg:border-t-0 pt-4 lg:pt-0 border-[#E5E5E0]">
            <span className="font-mono tabular-nums">
              Cache ({cacheStats.adapter}): {cacheStats.entries} itens · {cacheStats.hits} hits ·{' '}
              {cacheStats.misses} misses
            </span>
            <button
              type="button"
              onClick={handleClearCache}
              disabled={clearingCache}
              className="inline-flex items-center gap-1.5 text-xs text-[#141413] hover:text-[#B91C1C] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {clearingCache ? 'Limpando...' : 'Limpar cache e sessão'}
            </button>
          </div>
        )}
      </div>

      {/* Formulário principal de consulta */}
      <form
        onSubmit={handleSubmit}
        className="border border-[#E5E5E0] bg-[#F7F7F5] p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-white border border-[#E5E5E0] rounded-md">
            <button
              type="button"
              onClick={() => setMode('search')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'search'
                  ? 'bg-[#141413] text-white'
                  : 'text-[#5C5C57] hover:text-[#141413]'
              }`}
            >
              Buscar por termo (Parte 1)
            </button>
            <button
              type="button"
              onClick={() => setMode('dp')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'dp'
                  ? 'bg-[#141413] text-white'
                  : 'text-[#5C5C57] hover:text-[#141413]'
              }`}
            >
              Consultar por DP / ASIN (Parte 2)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs text-[#141413]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={apiFallback}
                onChange={(e) => setApiFallback(e.target.checked)}
                className="accent-[#1E3A8A]"
              />
              <span>Fallback BrasilAPI / Google Books</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={noCache}
                onChange={(e) => setNoCache(e.target.checked)}
                className="accent-[#1E3A8A]"
              />
              <span>Ignorar cache (noCache)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={forceFallback}
                onChange={(e) => setForceFallback(e.target.checked)}
                className="accent-[#1E3A8A]"
              />
              <span>Forçar APIs públicas</span>
            </label>
          </div>
        </div>

        {mode === 'search' ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <label htmlFor="search-term" className="sr-only">
                Termo de busca
              </label>
              <input
                id="search-term"
                type="text"
                value={termo}
                onChange={(e) => setTermo(e.target.value)}
                placeholder="Ex.: vidas secas, norwegian wood, the name of the wind..."
                className="w-full px-4 py-2.5 text-sm bg-white border border-[#E5E5E0] text-[#141413] placeholder:text-[#5C5C57]/70 focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="search-lang" className="sr-only">
                Idioma da busca
              </label>
              <select
                id="search-lang"
                value={idioma}
                onChange={(e) => setIdioma(e.target.value as IdiomaId)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-[#E5E5E0] text-[#141413] focus:outline-none focus:border-[#1E3A8A]"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label htmlFor="search-lang-mode" className="sr-only">
                Modo de filtro de idioma
              </label>
              <select
                id="search-lang-mode"
                value={languageFilterMode}
                disabled={idioma === 'all'}
                onChange={(e) => setLanguageFilterMode(e.target.value as LanguageFilterMode)}
                title="Estratégia de filtro de idioma na Amazon Brasil"
                className="w-full px-3 py-2.5 text-sm bg-white border border-[#E5E5E0] text-[#141413] disabled:opacity-50 focus:outline-none focus:border-[#1E3A8A]"
              >
                <option value="facet">Filtro nativo (rh)</option>
                <option value="none">Sem filtro</option>
                <option value="suffix">Sufixo legado</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={searching || !termo.trim()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Search className="w-4 h-4" />
                {searching ? 'Buscando...' : 'Buscar'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-3">
                <label className="block text-xs text-[#5C5C57] mb-1">DP ou ASIN (10 chars)</label>
                <input
                  type="text"
                  value={dpInput}
                  onChange={(e) => setDpInput(e.target.value.toUpperCase())}
                  maxLength={10}
                  placeholder="8535914846 ou B0..."
                  className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-[#E5E5E0] text-[#141413] focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs text-[#5C5C57] mb-1">
                  Título (opcional — ativa fallback p/ Kindle)
                </label>
                <input
                  type="text"
                  value={kindleTitle}
                  onChange={(e) => setKindleTitle(e.target.value)}
                  placeholder="Ex.: A Menina que Roubava Livros"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#E5E5E0] text-[#141413] focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs text-[#5C5C57] mb-1">Autor (opcional)</label>
                <input
                  type="text"
                  value={kindleAuthor}
                  onChange={(e) => setKindleAuthor(e.target.value)}
                  placeholder="Ex.: Markus Zusak"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#E5E5E0] text-[#141413] focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={loadingDetails || dpInput.trim().length !== 10}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingDetails ? 'animate-spin' : ''}`} />
                  {loadingDetails ? 'Consultando...' : 'Consultar'}
                </button>
              </div>
            </div>

            {isKindleLike && !kindleTitle.trim() && (
              <p className="text-xs text-[#B45309]">
                Nota: DPs iniciados por B0 são ASINs Kindle (não são ISBN-10). Informe o título ao
                lado caso deseje habilitar o fallback inteligente no Google Books se a Amazon
                bloquear o acesso.
              </p>
            )}
          </div>
        )}

        {/* Exemplos rápidos + Tag de Associado */}
        <div className="pt-4 border-t border-[#E5E5E0] flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-[#5C5C57]">Exemplos rápidos:</span>
            {QUICK_EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => applyExample(ex)}
                className="text-[#1E3A8A] hover:underline cursor-pointer whitespace-nowrap"
              >
                {ex.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="associate-tag" className="text-[#5C5C57] whitespace-nowrap">
              Tag de associado:
            </label>
            <input
              id="associate-tag"
              type="text"
              value={associateTag}
              onChange={(e) => setAssociateTag(e.target.value)}
              placeholder="ex.: minha-tag-20"
              maxLength={64}
              className={`w-44 px-2.5 py-1.5 text-xs font-mono bg-white border text-[#141413] placeholder:text-[#5C5C57]/60 focus:outline-none ${
                associateTag.trim() && !validAssociateTag
                  ? 'border-[#B91C1C]'
                  : 'border-[#E5E5E0] focus:border-[#1E3A8A]'
              }`}
            />
          </div>
        </div>
      </form>

      {/* Área principal: Resultados à esquerda + Ficha Catalográfica à direita */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Coluna de resultados da busca */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E5E0] pb-3">
            <h2 className="text-base font-editorial font-medium text-[#141413]">
              Resultados da busca
            </h2>
            {searchResponse && (
              <span className="text-xs text-[#5C5C57] font-mono tabular-nums">
                {searchResponse.itens.length} livros · {formatOriginLabel(searchResponse.meta.origem)}{' '}
                · {searchResponse.meta.tempoMs} ms
                {searchResponse.meta.cacheHit ? ' · cache' : ''}
              </span>
            )}
          </div>

          {searchResponse &&
            (searchResponse.meta.filtroIdiomaRh ||
              (searchResponse.meta.idiomasDisponiveis &&
                searchResponse.meta.idiomasDisponiveis.length > 0)) && (
              <div className="space-y-1.5 text-xs text-[#5C5C57] border-b border-[#E5E5E0] pb-3">
                {searchResponse.meta.filtroIdiomaRh && (
                  <p className="font-mono text-[11px] text-[#5C5C57] break-all">
                    Filtro nativo: {searchResponse.meta.filtroIdiomaRh}
                  </p>
                )}
                {searchResponse.meta.idiomasDisponiveis &&
                  searchResponse.meta.idiomasDisponiveis.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 leading-relaxed">
                      <span className="text-[#5C5C57]">Idiomas nesta busca:</span>
                      <button
                        type="button"
                        onClick={() => {
                          setIdioma('all');
                          runSearch(searchResponse.meta.termoOriginal, 'all', 'facet');
                        }}
                        className={`cursor-pointer hover:underline ${
                          searchResponse.meta.idiomaBusca === 'all'
                            ? 'font-semibold text-[#1E3A8A]'
                            : 'text-[#141413]'
                        }`}
                      >
                        Todos
                      </button>
                      {searchResponse.meta.idiomasDisponiveis.map((facet) => {
                        const isActive =
                          facet.idiomaId !== null &&
                          facet.idiomaId === searchResponse.meta.idiomaBusca;
                        return (
                          <span
                            key={facet.browseBinId}
                            className="inline-flex items-center gap-2"
                          >
                            <span aria-hidden="true" className="text-[#E5E5E0]">
                              ·
                            </span>
                            {facet.idiomaId ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!facet.idiomaId) return;
                                  setIdioma(facet.idiomaId);
                                  setLanguageFilterMode('facet');
                                  runSearch(
                                    searchResponse.meta.termoOriginal,
                                    facet.idiomaId,
                                    'facet'
                                  );
                                }}
                                className={`cursor-pointer hover:underline ${
                                  isActive
                                    ? 'font-semibold text-[#1E3A8A]'
                                    : 'text-[#141413]'
                                }`}
                              >
                                {facet.nome}
                              </button>
                            ) : (
                              <span className="text-[#5C5C57]">{facet.nome}</span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  )}
              </div>
            )}

          {searchResponse?.meta.avisos && searchResponse.meta.avisos.length > 0 && (
            <div className="p-3 bg-[#F7F7F5] border border-[#E5E5E0] text-xs text-[#5C5C57] leading-relaxed">
              {searchResponse.meta.avisos.join(' ')}
            </div>
          )}

          {searchError && (
            <div className="p-4 border border-[#B91C1C]/30 bg-[#FAF7F7] text-xs text-[#B91C1C] leading-relaxed">
              {searchError}
            </div>
          )}

          {searching && (
            <div className="divide-y divide-[#E5E5E0]">
              {[1, 2, 3, 4].map((skeleton) => (
                <div key={skeleton} className="py-4 flex gap-4 animate-pulse">
                  <div className="w-14 h-20 bg-[#F7F7F5] border border-[#E5E5E0] shrink-0" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-4 bg-[#F7F7F5] w-4/5" />
                    <div className="h-3 bg-[#F7F7F5] w-1/2" />
                    <div className="h-3 bg-[#F7F7F5] w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!searching && !searchResponse && !searchError && (
            <div className="py-12 px-4 border border-dashed border-[#E5E5E0] text-center space-y-2">
              <p className="font-editorial text-base text-[#141413]">
                Nenhuma busca executada ainda
              </p>
              <p className="text-xs text-[#5C5C57] max-w-xs mx-auto leading-relaxed">
                Digite um título acima ou clique em um dos exemplos rápidos para testar a Parte 1 e
                explorar a ficha catalográfica completa.
              </p>
            </div>
          )}

          {!searching && searchResponse && searchResponse.itens.length === 0 && (
            <div className="py-10 px-4 border border-[#E5E5E0] text-center text-xs text-[#5C5C57]">
              Nenhum livro individual foi encontrado para o termo informado.
            </div>
          )}

          {!searching && searchResponse && searchResponse.itens.length > 0 && (
            <div className="divide-y divide-[#E5E5E0] border-b border-[#E5E5E0]">
              {searchResponse.itens.map((livro: ItemBusca) => {
                const isSelected = activeDp === livro.dp;
                return (
                  <button
                    key={livro.dp}
                    type="button"
                    onClick={() =>
                      fetchDetails({
                        dp: livro.dp,
                        url: livro.url,
                        titulo: livro.titulo,
                        autor: livro.autor,
                      })
                    }
                    className={`w-full text-left py-4 px-3 flex items-start gap-4 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#F7F7F5]' : 'hover:bg-[#F7F7F5]/60'
                    }`}
                  >
                    <BookCover
                      src={livro.capa}
                      title={livro.titulo}
                      author={livro.autor}
                      dp={livro.dp}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <h3
                        className={`text-sm leading-snug line-clamp-2 ${
                          isSelected
                            ? 'font-semibold text-[#1E3A8A]'
                            : 'font-medium text-[#141413]'
                        }`}
                      >
                        {livro.titulo}
                      </h3>
                      <p className="mt-1 text-xs text-[#5C5C57] truncate">
                        {livro.autor ?? 'Autor não informado'}
                      </p>
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] font-mono text-[#5C5C57] tabular-nums">
                        <span>DP {livro.dp}</span>
                        {livro.origem && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{livro.origem}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Coluna da Ficha Catalográfica (Accession Detail View) */}
        <div className="lg:col-span-7">
          {loadingDetails && (
            <div className="border border-[#E5E5E0] p-8 space-y-6 animate-pulse">
              <div className="flex gap-6">
                <div className="w-40 h-60 bg-[#F7F7F5] shrink-0" />
                <div className="flex-1 space-y-3">
                  <div className="h-3 bg-[#F7F7F5] w-1/3" />
                  <div className="h-7 bg-[#F7F7F5] w-4/5" />
                  <div className="h-4 bg-[#F7F7F5] w-1/2" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-6 border-t border-[#E5E5E0]">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="h-10 bg-[#F7F7F5]" />
                ))}
              </div>
            </div>
          )}

          {!loadingDetails && detailsError && (
            <div className="border border-[#B91C1C]/30 bg-[#FAF7F7] p-6 space-y-2">
              <h3 className="text-sm font-semibold text-[#B91C1C]">
                Não foi possível obter a ficha catalográfica
              </h3>
              <p className="text-xs text-[#141413]/85 leading-relaxed">{detailsError}</p>
            </div>
          )}

          {!loadingDetails && !detailsError && !selectedDetails && (
            <div className="border border-[#E5E5E0] bg-[#F7F7F5]/50 p-10 text-center space-y-2 min-h-[360px] flex flex-col items-center justify-center">
              <p className="font-editorial text-xl text-[#141413]">Ficha Catalográfica</p>
              <p className="text-sm text-[#5C5C57] max-w-md leading-relaxed">
                Selecione um livro na lista de resultados ou informe um DP/ISBN-10 diretamente para
                visualizar metadados bibliográficos, outras edições e o envelope JSON validado.
              </p>
            </div>
          )}

          {!loadingDetails && selectedDetails && (
            <article className="border border-[#E5E5E0] bg-white p-6 sm:p-8 space-y-8">
              {/* Topo da Ficha: Capa + Identificação Principal */}
              <div className="flex flex-col sm:flex-row gap-6 sm:gap-8 items-start">
                <div className="w-full sm:w-44 shrink-0">
                  <BookCover
                    src={selectedDetails.dados.capa}
                    title={selectedDetails.dados.titulo ?? selectedDetails.dados.dp}
                    author={selectedDetails.dados.autor}
                    dp={selectedDetails.dados.dp}
                    size="lg"
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5C57]">
                    <span className="font-mono text-[#141413] tabular-nums">
                      DP {selectedDetails.dados.dp}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#1E3A8A]">
                      {formatOriginLabel(selectedDetails.meta.origem)}
                    </span>
                    {selectedDetails.meta.tempoMs !== undefined && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {selectedDetails.meta.tempoMs} ms
                        </span>
                      </>
                    )}
                    {selectedDetails.meta.cacheHit && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#15803D]">Cache HIT</span>
                      </>
                    )}
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-editorial font-medium text-[#141413] leading-snug">
                    {selectedDetails.dados.titulo ?? 'Título não disponível'}
                  </h2>

                  <p className="text-base text-[#5C5C57]">
                    {selectedDetails.dados.autor ?? 'Autor não informado'}
                  </p>

                  <div className="pt-2 flex flex-wrap items-center gap-4 text-xs">
                    {selectedDetails.meta.urlConsultada && (() => {
                      const amazonHref = buildAmazonAffiliateUrl(
                        selectedDetails.meta.urlConsultada,
                        associateTag
                      );
                      return (
                        <>
                          <a
                            href={amazonHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#1E3A8A] hover:underline font-medium"
                          >
                            Abrir na Amazon Brasil
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </a>

                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(amazonHref);
                                setCopiedLink(true);
                                setTimeout(() => setCopiedLink(false), 1800);
                              } catch {
                                // Clipboard indisponível
                              }
                            }}
                            className="inline-flex items-center gap-1 text-[#5C5C57] hover:text-[#141413] cursor-pointer"
                          >
                            {copiedLink ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#15803D]" />
                                <span className="text-[#15803D]">Link copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>
                                  {validAssociateTag ? `Copiar (?tag=${validAssociateTag})` : 'Copiar link'}
                                </span>
                              </>
                            )}
                          </button>
                        </>
                      );
                    })()}

                    <button
                      type="button"
                      onClick={() => setShowJson((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 text-[#141413] hover:text-[#1E3A8A] cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      {showJson ? 'Ocultar JSON Zod' : 'Inspecionar JSON Zod'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Grade Catalográfica (Definition List com Hairline Dividers) */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 border-t border-[#E5E5E0] text-sm">
                {[
                  ['Formato', selectedDetails.dados.formato],
                  ['Editora', selectedDetails.dados.editora],
                  [
                    'Número de páginas',
                    selectedDetails.dados.numeroPaginas !== null
                      ? `${selectedDetails.dados.numeroPaginas} páginas`
                      : null,
                  ],
                  ['Idioma', selectedDetails.dados.idioma],
                  ['Data de publicação', selectedDetails.dados.dataPublicacao],
                  ['Idade de leitura', selectedDetails.dados.idadeLeitura],
                  ['ISBN-10', selectedDetails.dados.isbn10],
                  ['ISBN-13', selectedDetails.dados.isbn13],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="py-3 sm:pr-6 border-b border-[#E5E5E0] flex flex-col gap-0.5"
                  >
                    <dt className="text-xs text-[#5C5C57]">{label}</dt>
                    <dd
                      className={`text-sm ${
                        label?.includes('ISBN') || label === 'Data de publicação'
                          ? 'font-mono tabular-nums'
                          : ''
                      } ${value ? 'text-[#141413] font-medium' : 'text-[#5C5C57]/70 italic'}`}
                    >
                      {value ?? 'Não informado'}
                    </dd>
                  </div>
                ))}
              </dl>

              {/* Navegação entre Outras Edições */}
              {selectedDetails.dados.outrasEdicoes.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#5C5C57]">
                    Outras edições deste título
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {selectedDetails.dados.outrasEdicoes.map((ed) => (
                      <button
                        key={ed.dp}
                        type="button"
                        disabled={ed.ativo}
                        onClick={() =>
                          fetchDetails({
                            dp: ed.dp,
                            url: ed.url,
                            titulo: selectedDetails.dados.titulo,
                            autor: selectedDetails.dados.autor,
                          })
                        }
                        className={`px-3 py-2 text-xs border transition-colors text-left ${
                          ed.ativo
                            ? 'border-[#1E3A8A] bg-[#F7F7F5] text-[#141413] font-medium'
                            : 'border-[#E5E5E0] bg-white hover:border-[#141413] cursor-pointer text-[#141413]'
                        }`}
                      >
                        <span>{ed.formato}</span>
                        <span className="ml-2 font-mono text-[11px] text-[#5C5C57]">{ed.dp}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Metadados e Avisos da Extração */}
              <div className="space-y-2 pt-2 border-t border-[#E5E5E0] text-xs text-[#5C5C57]">
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    Fonte técnica:{' '}
                    <span className="font-mono text-[#141413]">
                      {selectedDetails.meta.fonteDetalhes ?? 'indisponível'}
                    </span>
                  </span>
                  {selectedDetails.meta.camposAusentes.length > 0 && (
                    <span>
                      Ausentes:{' '}
                      <span className="font-mono">
                        {selectedDetails.meta.camposAusentes.join(', ')}
                      </span>
                    </span>
                  )}
                </div>

                {selectedDetails.meta.avisos.length > 0 && (
                  <ul className="space-y-1 pt-1 text-[#B45309]">
                    {selectedDetails.meta.avisos.map((aviso, idx) => (
                      <li key={idx}>• {aviso}</li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Envelope JSON Validado */}
              {showJson && (
                <div className="border border-[#E5E5E0] bg-[#F7F7F5]">
                  <div className="px-4 py-2.5 border-b border-[#E5E5E0] flex items-center justify-between text-xs">
                    <span className="font-mono text-[#141413]">EnvelopeDetalhesSchema</span>
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="inline-flex items-center gap-1.5 text-[#1E3A8A] hover:underline cursor-pointer"
                    >
                      {copiedJson ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar JSON
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-4 text-xs font-mono leading-relaxed text-[#141413] overflow-x-auto max-h-96">
                    <code>{JSON.stringify(selectedDetails, null, 2)}</code>
                  </pre>
                </div>
              )}
            </article>
          )}
        </div>
      </div>
    </section>
  );
}
