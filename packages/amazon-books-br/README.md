# @folio/amazon-books-br

Biblioteca modular e segura para consultas bibliográficas na Amazon Brasil (`www.amazon.com.br`), refatorada para uso em servidores Node.js (Express, Fastify, Next.js Route Handlers e workers) sem estado global mutável e sem acoplamento ao CLI.

## Principais melhorias incluídas

- **Sessão isolada por instância (`AmazonBooksClient`)**: `CookieJar`, histórico de `Referer` e lock de aquecimento (`warmupPromise`) são isolados por cliente, evitando condições de corrida sob requisições simultâneas.
- **Parser multi-camadas**: mescla `#richProductInformation`, `#detailBullets_feature_div` e tabelas técnicas em ordem de prioridade; suporta o grid moderno `#tmm-grid-swatch-*`, `@graph` em JSON-LD e filtro contextual que preserva títulos individuais como *"A Menina que Roubava Livros"*.
- **Validação rigorosa**: dígito verificador real de ISBN-10 (módulo 11) e ISBN-13 (módulo 10) com derivação cruzada, validação real de datas no calendário e suporte a separadores de milhar (`.` e `,`) no número de páginas.
- **Segurança contra SSRF**: todas as URLs de destino e redirecionamentos são validados contra a lista fechada de domínios da Amazon Brasil (`https://www.amazon.com.br`).
- **Cache plugável (`CacheAdapter`)**: adaptadores prontos em memória (LRU) e em disco (escrita atômica), respeitando `noCache` tanto na leitura quanto na escrita.
- **Filtro nativo de idiomas (`p_n_feature_nine_browse-bin`)**: substitui sufixos textuais (`"em inglês"`) pelo parâmetro oficial `rh=n:6740748011,p_n_feature_nine_browse-bin:<id>` da Amazon Brasil em 13 idiomas mapeados + modo `'all'`, extrai dinamicamente `meta.idiomasDisponiveis` da página de busca e alinha Open Library (ISO 639-2) e prefixos ISBN no fallback.
- **Tag de Associados da Amazon (`associateTag`)**: adiciona automaticamente `?tag=...` nos links gerados para `www.amazon.com.br` quando configurado na instância ou por requisição.
- **Fallback inteligente (inclusive ASIN Kindle)**: recorre à BrasilAPI, Google Books e Open Library por ISBN-10 e, para ASINs `B0...`, realiza correspondência por título e autor com pontuação de similaridade.

## Exemplo rápido em Express

```ts
import express from 'express';
import {
  createAmazonBooksClient,
  MemoryCacheAdapter,
  ConsoleLogger,
} from './packages/amazon-books-br/index.ts';

const app = express();
const booksClient = createAmazonBooksClient({
  defaultLanguage: 'pt-BR',
  defaultLanguageFilterMode: 'facet',
  associateTag: process.env.AMAZON_ASSOCIATE_TAG,
  apiFallback: true,
  cache: new MemoryCacheAdapter({ maxEntries: 500 }),
  logger: new ConsoleLogger({ enabled: process.env.DEBUG === 'true' }),
});

app.get('/api/books', async (req, res) => {
  const q = String(req.query.q ?? '');
  const result = await booksClient.buscarLivros(q, {
    idioma: String(req.query.lang ?? 'pt-BR'),
    languageFilterMode: 'facet', // 'facet' | 'none' | 'suffix'
  });
  res.json(result);
});

app.get('/api/books/:dp', async (req, res) => {
  const details = await booksClient.buscarDetalhesPorDp(
    {
      dp: req.params.dp,
      titulo: req.query.titulo ? String(req.query.titulo) : undefined,
      autor: req.query.autor ? String(req.query.autor) : undefined,
    },
    { idioma: String(req.query.lang ?? 'pt-BR') }
  );
  res.json(details);
});
```
