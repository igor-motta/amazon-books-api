import { useState } from 'react';
import { Play, CheckCircle2, XCircle } from 'lucide-react';
import { HTML_FIXTURES, type HtmlFixture } from '../data/htmlFixtures';
import { LANGUAGE_OPTIONS, type IdiomaId } from '../types';

interface ValidatorResponse {
  isbn: {
    cleaned: string;
    validIsbn10: boolean | null;
    validIsbn13: boolean | null;
    convertedTo13: string | null;
    convertedTo10: string | null;
  } | null;
  date: {
    normalized: string | null;
    avisos: string[];
  } | null;
  pages: {
    normalized: number | null;
    avisos: string[];
  } | null;
  bundleFilter: {
    isRejectedBundle: boolean;
  } | null;
  urlDp: {
    extractedDp: string | null;
  } | null;
}

export function TestadorView() {
  const [selectedFixtureId, setSelectedFixtureId] = useState<string>(HTML_FIXTURES[0].id);
  const [mode, setMode] = useState<'search' | 'product'>(HTML_FIXTURES[0].mode);
  const [dp, setDp] = useState<string>(HTML_FIXTURES[0].dp ?? '8535914846');
  const [idioma, setIdioma] = useState<IdiomaId>(HTML_FIXTURES[0].idioma);
  const [html, setHtml] = useState<string>(HTML_FIXTURES[0].html);

  const [running, setRunning] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<{
    mode: string;
    durationMs: number;
    output: unknown;
  } | null>(null);

  // Bancada de validadores unitários
  const [isbnInput, setIsbnInput] = useState('8535914846');
  const [dateInput, setDateInput] = useState('31 fevereiro 2021');
  const [pagesInput, setPagesInput] = useState('1,248 pages');
  const [titleInput, setTitleInput] = useState('A Menina que Roubava Livros');
  const [urlInput, setUrlInput] = useState(
    'https://www.amazon.com.br/Livro/dp/8598078174?promo=20%off'
  );
  const [valLoading, setValLoading] = useState(false);
  const [valResult, setValResult] = useState<ValidatorResponse | null>(null);

  const activeFixture = HTML_FIXTURES.find((f) => f.id === selectedFixtureId) ?? null;

  const applyFixture = (fixture: HtmlFixture) => {
    setSelectedFixtureId(fixture.id);
    setMode(fixture.mode);
    setDp(fixture.dp ?? '8535914846');
    setIdioma(fixture.idioma);
    setHtml(fixture.html);
    setParseResult(null);
    setParseError(null);
  };

  const runHtmlParser = async () => {
    setRunning(true);
    setParseError(null);
    try {
      const res = await fetch('/api/parser/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html, mode, dp, idioma }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.details?.join('; ') || data.error || 'Falha ao executar parser');
      }
      setParseResult(data);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Erro inesperado');
    } finally {
      setRunning(false);
    }
  };

  const runValidators = async () => {
    setValLoading(true);
    try {
      const res = await fetch('/api/validators/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isbn: isbnInput,
          dateInput,
          pagesInput,
          titleInput,
          urlInput,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setValResult(data);
      }
    } finally {
      setValLoading(false);
    }
  };

  return (
    <section className="space-y-12">
      <div className="border-b border-[#E5E5E0] pb-8">
        <p className="text-xs tracking-[0.12em] uppercase text-[#5C5C57]">
          Laboratório do Parser · Execução real no backend
        </p>
        <h1 className="mt-3 text-3xl sm:text-4xl font-editorial font-medium tracking-tight text-[#141413] max-w-3xl">
          Testador de HTML bruto e validadores bibliográficos
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[#5C5C57] max-w-2xl">
          Carregue cenários de borda que quebravam o scraper original ou cole qualquer HTML salvo da
          Amazon Brasil para inspecionar a saída validada pelo Zod em tempo real.
        </p>
      </div>

      {/* Seletor de fixtures pré-montados */}
      <div className="space-y-4">
        <h2 className="text-lg font-editorial font-medium text-[#141413]">
          01. Cenários de prova do parser
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {HTML_FIXTURES.map((fixture) => {
            const active = selectedFixtureId === fixture.id;
            return (
              <button
                key={fixture.id}
                type="button"
                onClick={() => applyFixture(fixture)}
                className={`text-left p-4 border transition-colors cursor-pointer ${
                  active
                    ? 'border-[#1E3A8A] bg-[#F7F7F5]'
                    : 'border-[#E5E5E0] bg-white hover:bg-[#F7F7F5]/60'
                }`}
              >
                <div className="text-xs text-[#5C5C57]">
                  <span>{fixture.mode === 'product' ? 'Página de Produto' : 'Página de Busca'}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono">{fixture.idioma}</span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-[#141413] leading-snug">
                  {fixture.label}
                </p>
                <p className="mt-1.5 text-xs text-[#5C5C57] leading-relaxed">
                  {fixture.description}
                </p>
              </button>
            );
          })}
        </div>

        {activeFixture && (
          <div className="bg-[#F7F7F5] border border-[#E5E5E0] px-4 py-3 text-xs text-[#5C5C57]">
            <span className="font-semibold text-[#141413]">O que este teste comprova: </span>
            {activeFixture.highlights.join(' · ')}
          </div>
        )}
      </div>

      {/* Editor HTML + Resultado JSON */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-0.5 bg-[#F7F7F5] border border-[#E5E5E0] rounded">
              <button
                type="button"
                onClick={() => setMode('product')}
                className={`px-3 py-1.5 text-xs rounded cursor-pointer whitespace-nowrap ${
                  mode === 'product'
                    ? 'bg-white text-[#141413] font-medium shadow-xs'
                    : 'text-[#5C5C57]'
                }`}
              >
                Produto (Parte 2)
              </button>
              <button
                type="button"
                onClick={() => setMode('search')}
                className={`px-3 py-1.5 text-xs rounded cursor-pointer whitespace-nowrap ${
                  mode === 'search'
                    ? 'bg-white text-[#141413] font-medium shadow-xs'
                    : 'text-[#5C5C57]'
                }`}
              >
                Busca (Parte 1)
              </button>
            </div>

            <div className="flex items-center gap-2">
              {mode === 'product' && (
                <input
                  type="text"
                  value={dp}
                  onChange={(e) => setDp(e.target.value.toUpperCase())}
                  maxLength={10}
                  aria-label="DP de referência"
                  placeholder="DP (10 chars)"
                  className="w-32 px-2.5 py-1.5 text-xs font-mono border border-[#E5E5E0] bg-white rounded focus:outline-none focus:border-[#1E3A8A]"
                />
              )}
              <select
                value={idioma}
                onChange={(e) => setIdioma(e.target.value as IdiomaId)}
                aria-label="Idioma"
                className="px-2.5 py-1.5 text-xs border border-[#E5E5E0] bg-white rounded focus:outline-none focus:border-[#1E3A8A]"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <textarea
            value={html}
            onChange={(e) => setHtml(e.target.value)}
            rows={16}
            spellCheck={false}
            aria-label="Código HTML para análise"
            className="w-full p-4 text-xs font-mono leading-relaxed border border-[#E5E5E0] bg-[#F7F7F5] text-[#141413] focus:outline-none focus:border-[#1E3A8A] focus:bg-white"
          />

          <div className="flex items-center justify-between">
            <span className="text-xs text-[#5C5C57] font-mono tabular-nums">
              {html.length.toLocaleString('pt-BR')} caracteres
            </span>
            <button
              type="button"
              onClick={runHtmlParser}
              disabled={running || html.trim().length < 10}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] disabled:opacity-50 rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? 'Analisando HTML...' : 'Executar Parser Revisado'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 border border-[#E5E5E0] bg-white min-h-[395px] flex flex-col">
          <div className="px-4 py-3 border-b border-[#E5E5E0] flex items-center justify-between text-xs text-[#5C5C57]">
            <span className="font-medium text-[#141413]">Saída validada (Zod)</span>
            {parseResult && (
              <span className="font-mono tabular-nums">
                {parseResult.mode} · {parseResult.durationMs} ms
              </span>
            )}
          </div>

          <div className="p-4 flex-1 overflow-auto max-h-[460px]">
            {parseError && (
              <div className="p-3 border border-[#B91C1C]/30 bg-[#FAF7F7] text-xs text-[#B91C1C]">
                {parseError}
              </div>
            )}

            {!parseResult && !parseError && (
              <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center px-6">
                <p className="font-editorial text-base text-[#141413]">
                  Pronto para validar o HTML
                </p>
                <p className="mt-1.5 text-xs text-[#5C5C57] max-w-xs leading-relaxed">
                  Clique em “Executar Parser Revisado” para processar o HTML no servidor usando o
                  pacote <span className="font-mono">@folio/amazon-books-br</span>.
                </p>
              </div>
            )}

            {parseResult && (
              <pre className="text-xs font-mono leading-relaxed text-[#141413] whitespace-pre-wrap break-words">
                <code>{JSON.stringify(parseResult.output, null, 2)}</code>
              </pre>
            )}
          </div>
        </div>
      </div>

      {/* Bancada de validadores individuais */}
      <div className="pt-8 border-t border-[#E5E5E0] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-editorial font-medium text-[#141413]">
              02. Bancada de validadores unitários
            </h2>
            <p className="mt-1 text-sm text-[#5C5C57]">
              Teste diretamente dígito verificador de ISBN-10/ISBN-13, validação de calendário,
              contagem de páginas, filtro de coleções e decodificação segura de URL.
            </p>
          </div>
          <button
            type="button"
            onClick={runValidators}
            disabled={valLoading}
            className="px-4 py-2 text-xs font-medium text-white bg-[#141413] hover:bg-[#2a2a28] rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            {valLoading ? 'Verificando...' : 'Testar validadores'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#5C5C57]">ISBN-10 ou ISBN-13</span>
            <input
              type="text"
              value={isbnInput}
              onChange={(e) => setIsbnInput(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-[#E5E5E0] bg-white focus:outline-none focus:border-[#1E3A8A]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#5C5C57]">Data de publicação</span>
            <input
              type="text"
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E5E5E0] bg-white focus:outline-none focus:border-[#1E3A8A]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#5C5C57]">Texto de páginas</span>
            <input
              type="text"
              value={pagesInput}
              onChange={(e) => setPagesInput(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E5E5E0] bg-white focus:outline-none focus:border-[#1E3A8A]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#5C5C57]">Título (filtro de coleções)</span>
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E5E5E0] bg-white focus:outline-none focus:border-[#1E3A8A]"
            />
          </label>
          <label className="block space-y-1.5 md:col-span-2">
            <span className="text-xs font-medium text-[#5C5C57]">
              URL com possível % malformado
            </span>
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-[#E5E5E0] bg-white focus:outline-none focus:border-[#1E3A8A]"
            />
          </label>
        </div>

        {valResult && (
          <dl className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 border-t border-[#E5E5E0] pt-5 text-xs">
            <div className="space-y-1">
              <dt className="text-[#5C5C57]">ISBN / Conversão</dt>
              <dd className="font-mono text-[#141413]">
                {valResult.isbn?.validIsbn10 ? (
                  <span className="text-[#15803D] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> ISBN-10 válido →{' '}
                    {valResult.isbn.convertedTo13}
                  </span>
                ) : valResult.isbn?.validIsbn13 ? (
                  <span className="text-[#15803D] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> ISBN-13 válido →{' '}
                    {valResult.isbn.convertedTo10 ?? 'prefixo 979'}
                  </span>
                ) : (
                  <span className="text-[#B91C1C] inline-flex items-center gap-1">
                    <XCircle className="w-3.5 h-3.5" /> Dígito verificador inválido
                  </span>
                )}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[#5C5C57]">Data normalizada</dt>
              <dd className="font-mono text-[#141413]">
                {valResult.date?.normalized ?? (
                  <span className="text-[#B91C1C]">Rejeitada (inválida)</span>
                )}
                {valResult.date?.avisos[0] && (
                  <p className="font-sans text-[11px] text-[#5C5C57] mt-0.5">
                    {valResult.date.avisos[0]}
                  </p>
                )}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[#5C5C57]">Páginas</dt>
              <dd className="font-mono text-[#141413] tabular-nums">
                {valResult.pages?.normalized ?? 'null'}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[#5C5C57]">Filtro de Box/Kit</dt>
              <dd className="font-medium">
                {valResult.bundleFilter?.isRejectedBundle ? (
                  <span className="text-[#B45309]">Descartado (Box/Coleção)</span>
                ) : (
                  <span className="text-[#15803D]">Preservado (Livro individual)</span>
                )}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[#5C5C57]">DP extraído da URL</dt>
              <dd className="font-mono text-[#141413]">
                {valResult.urlDp?.extractedDp ?? 'Não encontrado'}
              </dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  );
}
