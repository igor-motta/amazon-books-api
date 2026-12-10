import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AuditoriaView } from './components/AuditoriaView';
import { ConsultasView } from './components/ConsultasView';
import { PacoteView } from './components/PacoteView';
import { TestadorView } from './components/TestadorView';

type TabId = 'auditoria' | 'consultas' | 'testador' | 'pacote';

const NAV_ITEMS: Array<{ id: TabId; label: string }> = [
  { id: 'auditoria', label: 'Auditoria' },
  { id: 'consultas', label: 'Consultas' },
  { id: 'testador', label: 'Testador HTML' },
  { id: 'pacote', label: 'Pacote' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('auditoria');

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#141413]">
      {/* Barra superior editorial estrita em 3 zonas */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-[#E5E5E0]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zona 1: Marca em linha única */}
          <button
            type="button"
            onClick={() => setActiveTab('auditoria')}
            className="font-editorial text-2xl font-medium tracking-tight text-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Folio
          </button>

          {/* Zona 2: 4 links limpos de navegação em linha única */}
          <nav
            aria-label="Navegação principal"
            className="flex items-center gap-6 overflow-x-auto"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'border-[#1E3A8A] text-[#141413] font-medium'
                      : 'border-transparent text-[#5C5C57] hover:text-[#141413]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zona 3: 1 ação primária */}
          <div className="shrink-0 hidden sm:block">
            <a
              href="/api/package/download"
              download="folio-amazon-books-br-v2.zip"
              className="inline-flex items-center px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] transition-colors whitespace-nowrap shrink-0"
            >
              Exportar Pacote
            </a>
          </div>
        </div>
      </header>

      {/* Conteúdo principal */}
      <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-8 py-10 sm:py-12">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeTab === 'auditoria' && <AuditoriaView />}
            {activeTab === 'consultas' && <ConsultasView />}
            {activeTab === 'testador' && <TestadorView />}
            {activeTab === 'pacote' && <PacoteView />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Rodapé editorial discreto */}
      <footer className="border-t border-[#E5E5E0] mt-12">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#5C5C57]">
          <p>
            Folio · Revisão arquitetural e biblioteca reutilizável{' '}
            <span className="font-mono text-[#141413]">@folio/amazon-books-br</span>
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('consultas')}
              className="hover:text-[#141413] cursor-pointer"
            >
              Testar consultas
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('testador')}
              className="hover:text-[#141413] cursor-pointer"
            >
              Validar HTML
            </button>
            <a
              href="/api/package/download"
              download="folio-amazon-books-br-v2.zip"
              className="text-[#1E3A8A] hover:underline"
            >
              Baixar .zip
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
