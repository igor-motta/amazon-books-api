import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  AUDIT_FINDINGS,
  ORIGINAL_FILES_AUDITED,
  type AuditCategory,
  type AuditSeverity,
} from '../data/auditData';

const SEVERITY_LABELS: Record<AuditSeverity, { label: string; colorClass: string }> = {
  critico: { label: 'Crítico', colorClass: 'text-[#B91C1C]' },
  alto: { label: 'Alto', colorClass: 'text-[#B45309]' },
  medio: { label: 'Médio', colorClass: 'text-[#1E3A8A]' },
};

const CATEGORIES: Array<'Todas' | AuditCategory> = [
  'Todas',
  'Parser e Extração',
  'Sessão e Concorrência',
  'Cache e Opções',
  'Segurança',
  'Fallback Inteligente',
  'Arquitetura de Pacote',
];

export function AuditoriaView() {
  const [severityFilter, setSeverityFilter] = useState<'todos' | AuditSeverity>('todos');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | AuditCategory>('Todas');
  const [selectedId, setSelectedId] = useState<string>(AUDIT_FINDINGS[0].id);
  const [diffLayout, setDiffLayout] = useState<'split' | 'stacked'>('split');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const counts = useMemo(() => {
    return {
      total: AUDIT_FINDINGS.length,
      critico: AUDIT_FINDINGS.filter((f) => f.severity === 'critico').length,
      alto: AUDIT_FINDINGS.filter((f) => f.severity === 'alto').length,
      medio: AUDIT_FINDINGS.filter((f) => f.severity === 'medio').length,
    };
  }, []);

  const filtered = useMemo(() => {
    return AUDIT_FINDINGS.filter((item) => {
      if (severityFilter !== 'todos' && item.severity !== severityFilter) return false;
      if (categoryFilter !== 'Todas' && item.category !== categoryFilter) return false;
      return true;
    });
  }, [severityFilter, categoryFilter]);

  const activeFinding =
    filtered.find((f) => f.id === selectedId) ?? filtered[0] ?? AUDIT_FINDINGS[0];

  const handleCopyAfter = async (code: string, id: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard indisponível
    }
  };

  return (
    <section className="space-y-10">
      {/* Cabeçalho editorial e síntese quantitativa */}
      <div className="border-b border-[#E5E5E0] pb-8">
        <p className="text-xs tracking-[0.12em] uppercase text-[#5C5C57]">
          Revisão técnica completa · {ORIGINAL_FILES_AUDITED.length} módulos originais analisados
        </p>
        <h1 className="mt-3 text-3xl sm:text-4xl font-editorial font-medium tracking-tight text-[#141413] max-w-3xl">
          Diagnóstico dos bugs estruturais e refatoração para servidor
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-[#5C5C57] max-w-2xl">
          Cada achado abaixo foi identificado diretamente no código enviado e já está corrigido no
          pacote reutilizável <span className="font-mono text-[13px] text-[#141413]">@folio/amazon-books-br</span> que
          alimenta esta aplicação.
        </p>

        {/* Faixa de contagem objetiva sem cápsulas */}
        <dl className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-6 pt-6 border-t border-[#E5E5E0]">
          <div>
            <dt className="text-xs text-[#5C5C57]">Achados corrigidos</dt>
            <dd className="mt-1 font-mono text-2xl font-medium text-[#141413] tabular-nums">
              {counts.total}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#5C5C57]">Severidade crítica</dt>
            <dd className="mt-1 font-mono text-2xl font-medium text-[#B91C1C] tabular-nums">
              {counts.critico}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#5C5C57]">Severidade alta</dt>
            <dd className="mt-1 font-mono text-2xl font-medium text-[#B45309] tabular-nums">
              {counts.alto}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#5C5C57]">Melhorias médias</dt>
            <dd className="mt-1 font-mono text-2xl font-medium text-[#1E3A8A] tabular-nums">
              {counts.medio}
            </dd>
          </div>
        </dl>
      </div>

      {/* Filtros interativos */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F7F7F5] border border-[#E5E5E0] rounded-md w-fit">
          {(['todos', 'critico', 'alto', 'medio'] as const).map((sev) => {
            const label =
              sev === 'todos' ? 'Todas severidades' : SEVERITY_LABELS[sev].label;
            const active = severityFilter === sev;
            return (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#141413] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'text-[#5C5C57] hover:text-[#141413]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="audit-category-select" className="text-xs text-[#5C5C57]">
            Categoria
          </label>
          <select
            id="audit-category-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'Todas' | AuditCategory)}
            className="px-3 py-1.5 text-xs bg-white border border-[#E5E5E0] rounded-md text-[#141413] focus:outline-none focus:border-[#1E3A8A]"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Layout Mestre-Detalhe Editorial */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Lista de achados */}
        <div className="lg:col-span-5 border-t border-[#E5E5E0] divide-y divide-[#E5E5E0]">
          {filtered.length === 0 ? (
            <div className="py-10 text-sm text-[#5C5C57]">
              Nenhum achado encontrado para esta combinação de filtros.
            </div>
          ) : (
            filtered.map((item) => {
              const isSelected = activeFinding.id === item.id;
              const sev = SEVERITY_LABELS[item.severity];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full text-left py-4 px-3 transition-colors cursor-pointer block ${
                    isSelected ? 'bg-[#F7F7F5]' : 'hover:bg-[#F7F7F5]/60'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs text-[#5C5C57]">
                    <span className="font-mono tabular-nums text-[#141413]">{item.code}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-medium ${sev.colorClass}`}>{sev.label}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono truncate">{item.file}</span>
                  </div>
                  <h2
                    className={`mt-1.5 font-sans text-sm leading-snug ${
                      isSelected ? 'font-semibold text-[#1E3A8A]' : 'font-medium text-[#141413]'
                    }`}
                  >
                    {item.title}
                  </h2>
                  <p className="mt-1 text-xs text-[#5C5C57] line-clamp-2 leading-relaxed">
                    {item.summary}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Painel de leitura detalhada + Diff */}
        <article className="lg:col-span-7 border border-[#E5E5E0] bg-white p-6 sm:p-8 space-y-6">
          <div className="border-b border-[#E5E5E0] pb-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5C57]">
              <span className="font-mono text-[#141413] tabular-nums">{activeFinding.code}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${SEVERITY_LABELS[activeFinding.severity].colorClass}`}>
                Severidade: {SEVERITY_LABELS[activeFinding.severity].label}
              </span>
              <span aria-hidden="true">·</span>
              <span>{activeFinding.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#141413]">{activeFinding.file}</span>
            </div>

            <h2 className="mt-3 text-2xl font-editorial font-medium text-[#141413] leading-snug">
              {activeFinding.title}
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[#141413]/90">
              {activeFinding.summary}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm leading-relaxed">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#5C5C57]">
                Cenário real de falha
              </h3>
              <p className="mt-2 text-[#141413]/85">{activeFinding.impactScenario}</p>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#15803D]">
                Correção aplicada no pacote
              </h3>
              <p className="mt-2 text-[#141413]/85">{activeFinding.fixExplanation}</p>
            </div>
          </div>

          {/* Comparação Antes / Depois */}
          <div className="pt-4 border-t border-[#E5E5E0] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#5C5C57]">
                Comparação de código
              </h3>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 p-0.5 bg-[#F7F7F5] border border-[#E5E5E0] rounded">
                  <button
                    type="button"
                    onClick={() => setDiffLayout('split')}
                    className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                      diffLayout === 'split'
                        ? 'bg-white text-[#141413] font-medium shadow-xs'
                        : 'text-[#5C5C57] hover:text-[#141413]'
                    }`}
                  >
                    Lado a lado
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiffLayout('stacked')}
                    className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                      diffLayout === 'stacked'
                        ? 'bg-white text-[#141413] font-medium shadow-xs'
                        : 'text-[#5C5C57] hover:text-[#141413]'
                    }`}
                  >
                    Empilhado
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopyAfter(activeFinding.afterCode, activeFinding.id)}
                  className="inline-flex items-center gap-1.5 text-xs text-[#1E3A8A] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {copiedId === activeFinding.id ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copiar correção
                    </>
                  )}
                </button>
              </div>
            </div>

            <div
              className={`grid gap-4 ${
                diffLayout === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              <div className="border border-[#E5E5E0] bg-[#FAF7F7] overflow-hidden">
                <div className="px-3 py-2 border-b border-[#E5E5E0] flex items-center justify-between text-xs">
                  <span className="font-medium text-[#B91C1C]">Original</span>
                  <span className="font-mono text-[#5C5C57]">{activeFinding.file}</span>
                </div>
                <pre className="p-3.5 text-xs font-mono leading-relaxed text-[#141413] overflow-x-auto">
                  <code>{activeFinding.beforeCode}</code>
                </pre>
              </div>

              <div className="border border-[#E5E5E0] bg-[#F5F9F6] overflow-hidden">
                <div className="px-3 py-2 border-b border-[#E5E5E0] flex items-center justify-between text-xs">
                  <span className="font-medium text-[#15803D]">Revisado (@folio/amazon-books-br)</span>
                  <span className="font-mono text-[#5C5C57]">v2.0</span>
                </div>
                <pre className="p-3.5 text-xs font-mono leading-relaxed text-[#141413] overflow-x-auto">
                  <code>{activeFinding.afterCode}</code>
                </pre>
              </div>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
