import { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { PackageFile } from '../types';

const INTEGRATION_SNIPPETS = {
  express: `import express from 'express';
import {
  createAmazonBooksClient,
  MemoryCacheAdapter,
  ConsoleLogger,
} from './amazon-books-br/index.ts';

const app = express();

// Instância isolada por servidor (sem estado global mutável)
const booksClient = createAmazonBooksClient({
  defaultLanguage: 'pt-BR',
  apiFallback: true,
  cache: new MemoryCacheAdapter({ maxEntries: 500 }),
  logger: new ConsoleLogger({ enabled: process.env.DEBUG === 'true' }),
});

app.get('/books', async (req, res) => {
  const result = await booksClient.buscarLivros(String(req.query.q ?? ''), {
    idioma: String(req.query.lang ?? 'pt-BR'),
  });
  res.json(result);
});

app.get('/books/:dp', async (req, res) => {
  const details = await booksClient.buscarDetalhesPorDp({
    dp: req.params.dp,
    titulo: req.query.titulo ? String(req.query.titulo) : undefined,
    autor: req.query.autor ? String(req.query.autor) : undefined,
  });
  res.json(details);
});`,
  nextjs: `// app/api/books/[dp]/route.ts
import { NextResponse } from 'next/server';
import { createAmazonBooksClient } from '@/lib/amazon-books-br';

const client = createAmazonBooksClient({
  apiFallback: true,
  timeoutMs: 10000,
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ dp: string }> }
) {
  const { dp } = await params;
  const { searchParams } = new URL(request.url);

  const envelope = await client.buscarDetalhesPorDp({
    dp,
    titulo: searchParams.get('titulo'),
    autor: searchParams.get('autor'),
  });

  return NextResponse.json(envelope);
}`,
  redisCache: `import type { CacheAdapter, CacheStats } from './amazon-books-br/index.ts';

// Exemplo de adaptador plugável para Redis / Upstash / Banco de Dados
export class RedisCacheAdapter implements CacheAdapter {
  constructor(private redis: any, private ttlSeconds = 86400) {}

  async get(ns: string, key: string) {
    return (await this.redis.get(\`amazon:\${ns}:\${key}\`)) ?? null;
  }

  async set(ns: string, key: string, value: string) {
    await this.redis.set(\`amazon:\${ns}:\${key}\`, value, 'EX', this.ttlSeconds);
  }

  async delete(ns: string, key: string) {
    await this.redis.del(\`amazon:\${ns}:\${key}\`);
  }

  async clear() {
    // Limpeza opcional por prefixo
  }

  async stats(): Promise<CacheStats> {
    return { adapter: 'redis', entries: 0, hits: 0, misses: 0 };
  }
}`,
};

export function PacoteView() {
  const [files, setFiles] = useState<PackageFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedName, setSelectedName] = useState<string>('client.ts');
  const [activeSnippet, setActiveSnippet] = useState<'express' | 'nextjs' | 'redisCache'>(
    'express'
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/package/files')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data.files)) {
          setFiles(data.files);
          setSelectedName(data.files[0]?.name ?? 'index.ts');
        } else {
          setError('Não foi possível listar os módulos do pacote.');
        }
      })
      .catch(() => {
        if (active) setError('Erro ao carregar os módulos do pacote.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const currentFile = files.find((f) => f.name === selectedName) ?? files[0] ?? null;
  const totalLines = files.reduce((acc, f) => acc + f.lines, 0);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignora erro de clipboard
    }
  };

  return (
    <section className="space-y-12">
      {/* Cabeçalho */}
      <div className="border-b border-[#E5E5E0] pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <p className="text-xs tracking-[0.12em] uppercase text-[#5C5C57]">
            Pacote reutilizável para servidor · Node.js 20+ · TypeScript ESM
          </p>
          <h1 className="mt-3 text-3xl sm:text-4xl font-editorial font-medium tracking-tight text-[#141413]">
            @folio/amazon-books-br
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[#5C5C57] max-w-2xl">
            Versão refatorada e desacoplada do seu projeto, pronta para ser importada em APIs
            Express, Next.js, Fastify ou workers de fila sem vazamento de sessão ou dependência de
            CLI.
          </p>
        </div>

        <a
          href="/api/package/download"
          download="folio-amazon-books-br-v2.zip"
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto"
        >
          <Download className="w-4 h-4" />
          Baixar pacote completo (.zip)
        </a>
      </div>

      {/* Guia de integração em servidores */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-editorial font-medium text-[#141413]">
            01. Como integrar em outros servidores
          </h2>

          <div className="flex items-center gap-1 p-1 bg-[#F7F7F5] border border-[#E5E5E0] rounded-md">
            {[
              { id: 'express', label: 'Express API' },
              { id: 'nextjs', label: 'Next.js Route Handler' },
              { id: 'redisCache', label: 'Adaptador Redis' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  setActiveSnippet(tab.id as 'express' | 'nextjs' | 'redisCache')
                }
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  activeSnippet === tab.id
                    ? 'bg-white text-[#141413] shadow-xs'
                    : 'text-[#5C5C57] hover:text-[#141413]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="border border-[#E5E5E0] bg-[#F7F7F5]">
          <div className="px-4 py-2.5 border-b border-[#E5E5E0] flex items-center justify-between text-xs text-[#5C5C57]">
            <span className="font-mono text-[#141413]">
              {activeSnippet === 'express'
                ? 'server-example.ts'
                : activeSnippet === 'nextjs'
                  ? 'app/api/books/[dp]/route.ts'
                  : 'redis-cache-adapter.ts'}
            </span>
            <button
              type="button"
              onClick={() => copyText(INTEGRATION_SNIPPETS[activeSnippet], `snippet-${activeSnippet}`)}
              className="inline-flex items-center gap-1.5 text-[#1E3A8A] hover:underline cursor-pointer"
            >
              {copiedKey === `snippet-${activeSnippet}` ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copiar exemplo
                </>
              )}
            </button>
          </div>
          <pre className="p-4 text-xs font-mono leading-relaxed text-[#141413] overflow-x-auto">
            <code>{INTEGRATION_SNIPPETS[activeSnippet]}</code>
          </pre>
        </div>
      </div>

      {/* Explorador dos módulos reais do pacote */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-editorial font-medium text-[#141413]">
            02. Código-fonte completo do pacote
          </h2>
          {!loading && (
            <span className="text-xs font-mono text-[#5C5C57] tabular-nums">
              {files.length} arquivos · {totalLines.toLocaleString('pt-BR')} linhas
            </span>
          )}
        </div>

        {error && (
          <div className="p-4 border border-[#B91C1C]/30 bg-[#FAF7F7] text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="h-96 border border-[#E5E5E0] bg-[#F7F7F5] animate-pulse" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 border border-[#E5E5E0] bg-white">
            <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-[#E5E5E0] divide-y divide-[#E5E5E0]">
              {files.map((file) => {
                const active = currentFile?.name === file.name;
                return (
                  <button
                    key={file.name}
                    type="button"
                    onClick={() => setSelectedName(file.name)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F7F7F5] text-[#1E3A8A] font-semibold'
                        : 'text-[#141413] hover:bg-[#F7F7F5]/60'
                    }`}
                  >
                    <span className="font-mono truncate">{file.name}</span>
                    <span className="font-mono text-[11px] text-[#5C5C57] tabular-nums ml-2">
                      {file.lines}L
                    </span>
                  </button>
                );
              })}
            </aside>

            <div className="lg:col-span-9 flex flex-col min-w-0">
              {currentFile && (
                <>
                  <div className="px-4 py-3 border-b border-[#E5E5E0] bg-[#F7F7F5]/60 flex items-center justify-between gap-4 text-xs">
                    <div className="flex items-center gap-2 text-[#5C5C57] min-w-0">
                      <span className="font-mono font-medium text-[#141413] truncate">
                        {currentFile.name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{currentFile.lines} linhas</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {(currentFile.size / 1024).toFixed(1)} KB
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => copyText(currentFile.content, currentFile.name)}
                      className="inline-flex items-center gap-1.5 text-[#1E3A8A] hover:underline cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {copiedKey === currentFile.name ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar módulo
                        </>
                      )}
                    </button>
                  </div>

                  <pre className="p-5 text-xs font-mono leading-relaxed text-[#141413] overflow-auto max-h-[620px] bg-white">
                    <code>{currentFile.content}</code>
                  </pre>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
