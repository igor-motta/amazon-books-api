export type AuditSeverity = 'critico' | 'alto' | 'medio';

export type AuditCategory =
  | 'Parser e Extração'
  | 'Sessão e Concorrência'
  | 'Cache e Opções'
  | 'Segurança'
  | 'Fallback Inteligente'
  | 'Arquitetura de Pacote';

export interface AuditFinding {
  id: string;
  code: string;
  file: string;
  severity: AuditSeverity;
  category: AuditCategory;
  title: string;
  summary: string;
  impactScenario: string;
  fixExplanation: string;
  beforeCode: string;
  afterCode: string;
}

export const ORIGINAL_FILES_AUDITED = [
  'cache.js',
  'cli.js',
  'fallbackApi.js',
  'http.js',
  'locales.js',
  'logger.js',
  'parser.js',
  'schema.js',
  'scraper.js',
] as const;

export const AUDIT_FINDINGS: AuditFinding[] = [
  {
    id: 'parser-early-return',
    code: 'AUD-01',
    file: 'parser.js',
    severity: 'critico',
    category: 'Parser e Extração',
    title: 'Retorno antecipado descarta camadas de ficha técnica',
    summary:
      'collectDetailPairs() interrompe a coleta logo após encontrar qualquer atributo na Camada 1 (#richProductInformation), ignorando #detailBullets_feature_div e as tabelas técnicas.',
    impactScenario:
      'Na Amazon Brasil, o carrossel superior frequentemente exibe apenas páginas, idioma e editora, enquanto ISBN-10, ISBN-13 e idade de leitura estão exclusivamente em #detailBullets_feature_div. O resultado devolve múltiplos campos como null mesmo com os dados presentes no HTML.',
    fixExplanation:
      'A função passou a mesclar todas as 3 camadas em ordem de prioridade usando um conjunto normalizado de chaves, além de clonar cada <li> e remover <ul>/<style>/<script> aninhados antes de extrair o valor.',
    beforeCode: `// Camada 1: retorna imediatamente e perde Camadas 2 e 3
if (pairs.length > 0) {
  fonteDetalhes = 'richProductInformation';
  return { pairs, fonteDetalhes };
}`,
    afterCode: `// Mescla todas as 3 camadas sem duplicar chaves já extraídas
const pushPair = (label, value, source) => {
  const key = normalizeLabelKey(label);
  if (!key || seenKeys.has(key)) return;
  seenKeys.add(key);
  fontesUsadas.add(source);
  pairs.push({ label, value, source });
};
// Percorre Camada 1, Camada 2 (limpando ul/style/script) e Camada 3`,
  },
  {
    id: 'parser-bundle-false-positive',
    code: 'AUD-02',
    file: 'parser.js',
    severity: 'critico',
    category: 'Parser e Extração',
    title: 'Filtro de coleções rejeita livros individuais legítimos',
    summary:
      'MULTI_LIVRO_REGEX contém palavras isoladas como "livros", "books" e "volume(s)", eliminando obras avulsas cujo título inclui essas palavras.',
    impactScenario:
      'Buscas reais por "A Menina que Roubava Livros", "O Livro dos Espíritos", "Books of Blood" ou "Duna - Volume 1" são silenciosamente descartadas como se fossem boxes ou kits.',
    fixExplanation:
      'Substituído por isMultiBookBundle(), que bloqueia apenas padrões inequívocos de conjunto (box, kit, combo, pack, coleção completa, trilogia completa ou quantidade explícita como "3 livros" / "2 volumes").',
    beforeCode: `const MULTI_LIVRO_REGEX =
  /\\b(box|kit|cole[çc][ãa]o|...|volumes?|livros|books|libros|livres)\\b/i;

// "A Menina que Roubava Livros" -> DESCARTADO!`,
    afterCode: `const EXPLICIT_BUNDLE_REGEX =
  /\\b(box|boxset|kit\\s+com|cole[çc][ãa]o\\s+completa|trilogia\\s+completa|...)\\b/i;
const MULTI_COUNT_BUNDLE_REGEX =
  /\\b([2-9]|\\d{2,})\\s+(livros|books|volumes?)\\b|\\b(kit|box|combo|pack)\\b/i;

// "A Menina que Roubava Livros" -> PRESERVADO!`,
  },
  {
    id: 'http-global-state-race',
    code: 'AUD-03',
    file: 'http.js · scraper.js',
    severity: 'critico',
    category: 'Sessão e Concorrência',
    title: 'Estado global mutável gera condições de corrida em servidor',
    summary:
      'cookieJar, sessionWarmedUp, lastVisitedUrl, syncedBrowserProfile e lastSearchUrl vivem no escopo de módulo e são compartilhados entre todas as requisições.',
    impactScenario:
      'Em um backend Express recebendo duas consultas simultâneas, um bloqueio em uma requisição dispara resetSession() e apaga os cookies da outra requisição em andamento, além de enviar o Referer de uma busca para o produto de outro usuário.',
    fixExplanation:
      'Todo o estado foi encapsulado na classe AmazonBooksClient / HttpSessionClient com CookieJar isolado por instância e lock de warm-up (warmupPromise) que coalescem inicializações paralelas sem duplicar chamadas.',
    beforeCode: `let cookieJar = new CookieJar();
let sessionWarmedUp = false;
let lastVisitedUrl = \`\${AMAZON_BR_BASE_URL}/\`;
let lastSearchUrl = null; // compartilhado entre todos os usuários`,
    afterCode: `export class HttpSessionClient {
  private cookieJar = new CookieJar();
  private sessionWarmedUp = false;
  private warmupPromise: Promise<void> | null = null;
  private lastVisitedUrl = \`\${AMAZON_BR_BASE_URL}/\`;
}`,
  },
  {
    id: 'ssrf-candidate-url',
    code: 'AUD-04',
    file: 'scraper.js · parser.js',
    severity: 'critico',
    category: 'Segurança',
    title: 'Ausência de validação de host em URLs de produto (risco de SSRF)',
    summary:
      'resolveProductTarget() aceita qualquer candidateUrl válida via new URL() sem verificar se o host pertence à Amazon Brasil ou se usa protocolo HTTPS.',
    impactScenario:
      'Ao expor buscarDetalhesPorDp em uma API web onde o cliente envia { dp, url }, um endereço malicioso como http://169.254.169.254/latest/meta-data/ ou http://localhost:5432 seria requisitado diretamente pelo servidor.',
    fixExplanation:
      'Criada assertAllowedAmazonUrl(), aplicada na resolução da URL e também após redirecionamentos HTTP, aceitando apenas https:// para www.amazon.com.br ou amazon.com.br e rejeitando credenciais embutidas.',
    beforeCode: `if (candidateUrl) {
  const parsed = new URL(candidateUrl, AMAZON_BR_BASE_URL);
  parsed.hash = '';
  productUrl = parsed.toString(); // aceita qualquer domínio ou IP interno!
}`,
    afterCode: `export function assertAllowedAmazonUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl, AMAZON_BR_BASE_URL);
  if (parsed.protocol !== 'https:') throw new Error('Protocolo não permitido');
  if (parsed.username || parsed.password) throw new Error('Credenciais bloqueadas');
  if (!ALLOWED_AMAZON_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error('Host fora da lista permitida da Amazon Brasil');
  }
  return parsed;
}`,
  },
  {
    id: 'fallback-kindle-asin',
    code: 'AUD-05',
    file: 'fallbackApi.js',
    severity: 'alto',
    category: 'Fallback Inteligente',
    title: 'Fallback aborta em ASINs Kindle (B0...) e silencia erros',
    summary:
      'fetchFromPublicIsbnApis() retorna null imediatamente quando o DP não tem formato de ISBN-10, deixando e-books Kindle sem fallback, além de engolir exceções com .catch(() => null) e fixar idioma "Português" na BrasilAPI.',
    impactScenario:
      'Quase todos os eBooks Kindle usam ASINs iniciados por B0 (ex.: B07X2Y...). Se a Amazon bloquear a requisição, o fallback falha 100% das vezes mesmo quando o título e autor já vieram da Parte 1. E quando Google Books retorna language: "pt", o campo diverge do padrão "Português".',
    fixExplanation:
      'Adicionado fallback por título + autor no Google Books com pontuação de similaridade de tokens (scoreVolumeMatch >= 0.5) para ASINs Kindle, normalização de códigos ISO de idioma, avisos explícitos para datas aproximadas e logs estruturados de erro.',
    beforeCode: `if (!isValidIsbn10(normalizedDp)) {
  return null; // Kindle B0... sempre falha aqui
}
// BrasilAPI fixa idioma: 'Português' e silencia erros:
result = await fn().catch(() => null);`,
    afterCode: `if (isValidIsbn10Checksum(normalizedDp)) {
  // Estratégia 1: BrasilAPI + Google Books por ISBN-10
}
if (context.titulo) {
  // Estratégia 2 (Kindle ASIN): busca intitle/inauthor com score de similaridade
  return fetchGoogleBooksByMetadata(normalizedDp, context.titulo, context.autor, ...);
}`,
  },
  {
    id: 'cache-nocache-write-bug',
    code: 'AUD-06',
    file: 'http.js · scraper.js · cache.js',
    severity: 'alto',
    category: 'Cache e Opções',
    title: 'noCache continua gravando em disco e opções não são propagadas',
    summary:
      'fetchHtml() ignora o flag noCache ao chamar writeCache(), e scraper.js descarta browserWarmup, browserFallback e maxRetries ao repassar opções para fetchHtml().',
    impactScenario:
      'Mesmo rodando com noCache: true para evitar persistência ou testes limpos, o sistema sobrescreve arquivos na pasta .cache. Além disso, chamadas programáticas com { browserWarmup: true, maxRetries: 4 } não surtem efeito algum.',
    fixExplanation:
      'HttpSessionClient só lê e grava quando !noCache, inclui idioma na chave de cache de produto, usa escrita atômica via arquivo temporário + rename no FileCacheAdapter e recebe todas as opções propagadas pelo AmazonBooksClient.',
    beforeCode: `// scraper.js descarta browserWarmup, browserFallback e maxRetries
const html = await fetchHtml(productUrl, {
  cacheNamespace: 'product',
  cacheKey: dp,
  referer,
  noCache: options.noCache,
});
// http.js grava mesmo com noCache = true:
await writeCache(cacheNamespace, cacheKey, html);`,
    afterCode: `// client.ts propaga todas as opções e inclui idioma na chave
const { html } = await this.http.fetchHtml(productUrl, {
  cacheNamespace: 'product',
  cacheKey: \`\${langConfig.id}:\${dp}\`,
  noCache: options.noCache,
  maxRetries: options.maxRetries,
  browserWarmup: options.browserWarmup,
  browserFallback: options.browserFallback,
});
// http.ts respeita noCache também na escrita:
if (!noCache) await this.cache.set(cacheNamespace, cacheKey, response.body);`,
  },
  {
    id: 'parser-decode-uri-crash',
    code: 'AUD-07',
    file: 'parser.js',
    severity: 'alto',
    category: 'Parser e Extração',
    title: 'decodeURIComponent sem proteção derruba o parse de busca',
    summary:
      'extractDpFromUrl() chama decodeURIComponent(href) diretamente; qualquer link de rastreamento da Amazon com sequência "%" malformada lança URIError não capturado.',
    impactScenario:
      'Um único link com parâmetro quebrado (ex.: ".../dp/8501012076?qid=100%off") aborta o loop inteiro de cards e faz buscarLivros() falhar por completo.',
    fixExplanation:
      'Criada função safeDecodeURIComponent() encapsulada em try/catch que faz fallback seguro para a URL original antes de aplicar a regex de extração de DP.',
    beforeCode: `export function extractDpFromUrl(href) {
  if (!href) return null;
  const decoded = decodeURIComponent(href); // Lança URIError!
  const match = decoded.match(/\\/(?:dp|gp\\/product)\\/([A-Z0-9]{10})/i);
  return match ? match[1].toUpperCase() : null;
}`,
    afterCode: `export function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}`,
  },
  {
    id: 'parser-modern-swatches-and-numbers',
    code: 'AUD-08',
    file: 'parser.js · schema.js',
    severity: 'alto',
    category: 'Parser e Extração',
    title: 'Seletores de edição desatualizados, páginas com vírgula e ISBN sem dígito verificador',
    summary:
      'extractOutrasEdicoes() busca apenas #tmmSwatches li.swatchElement, normalizePaginas() quebra em "1,248 pages", datas aceitam "31 fevereiro" e ISBNs validam apenas regex sem dígito verificador.',
    impactScenario:
      'Livros novos na Amazon BR usam #tmm-grid-swatch-PAPERBACK e retornam outrasEdicoes vazio; livros importados de 1,248 páginas são salvos como 1 página; ISBNs digitados com erro passam pela validação Zod.',
    fixExplanation:
      'Adicionados seletores #tmm-grid-swatch-* com limpeza de preço, suporte a separadores de milhar "." e ",", validação matemática de dígito verificador ISBN-10 (mod 11) e ISBN-13 (mod 10) com derivação cruzada, validação real de calendário e suporte a @graph em JSON-LD.',
    beforeCode: `// Quebra em "1,248 pages" -> retorna 1
const match = cleaned.match(/(\\d[\\d.]*)/);
// Regex aceita ISBN-10 com dígito verificador falso e data 2020-02-31
isbn10: z.string().regex(/^[0-9]{9}[0-9X]$/).nullable()`,
    afterCode: `// Suporta "1.248 páginas" e "1,248 pages" -> 1248
const match = cleaned.match(/(\\d{1,3}(?:[.,]\\d{3})+|\\d+)/);
// Validação real de módulo 11/10 e calendário UTC
isbn10: z.string().refine(isValidIsbn10Checksum).nullable(),
dataPublicacao: z.string().refine(isValidCalendarDate).nullable()`,
  },
  {
    id: 'architecture-cli-coupling-sync-io',
    code: 'AUD-09',
    file: 'logger.js · cache.js · http.js · scraper.js',
    severity: 'medio',
    category: 'Arquitetura de Pacote',
    title: 'Acoplamento a process.argv e I/O síncrono bloqueando o event loop',
    summary:
      'Os módulos de núcleo leem flags de linha de comando (process.argv) diretamente e logger.js usa fs.appendFileSync / fs.writeFileSync em cada evento.',
    impactScenario:
      'Ao importar o código em um servidor Node.js, flags de outro processo podem ativar comportamentos inesperados, objetos circulares descartam todo o log e gravações síncronas em disco bloqueiam outras requisições HTTP.',
    fixExplanation:
      'Todas as dependências de CLI foram removidas do pacote; configuração é injetada no construtor de AmazonBooksClient, o logger passou a usar interface assíncrona com serialização segura contra referências circulares e o cache suporta adaptadores plugáveis (Memória LRU ou Disco atômico).',
    beforeCode: `// Acoplado ao CLI e bloqueando o event loop
const isDebugEnabled = () => process.argv.includes('--debug');
fs.appendFileSync(file, \`\${formatted}\\n\`, 'utf8');`,
    afterCode: `// Injeção explícita de adaptadores e I/O assíncrono seguro
const client = createAmazonBooksClient({
  cache: new MemoryCacheAdapter({ maxEntries: 300 }),
  logger: new ConsoleLogger({ enabled: false }),
});`,
  },
  {
    id: 'locales-accent-suffix',
    code: 'AUD-10',
    file: 'locales.js · scraper.js',
    severity: 'alto',
    category: 'Arquitetura de Pacote',
    title: 'Busca por idioma baseada em sufixo textual ("em inglês") polui resultados',
    summary:
      'buildSearchTermWithLanguage() anexa "em inglês" ou "em japonês" diretamente no termo k=, além de deixar pt-BR sem filtro e duplicar sufixos sem acento.',
    impactScenario:
      'Em testes reais na Amazon BR, "the name of the wind em inglês" trouxe edições em alemão e espanhol no topo, e "norwegian wood em japonês" retornou zero livros em japonês.',
    fixExplanation:
      'Substituído pelo filtro estruturado nativo da Amazon Brasil (rh=n:6740748011,p_n_feature_nine_browse-bin:<id>) para 13 idiomas + opção "all", mantendo k= limpo, extraindo idiomasDisponiveis dinamicamente do HTML e alinhando Open Library/Google Books com ISO 639-2 e prefixos ISBN.',
    beforeCode: `// Sufixo textual polui k= e falha para japonês/inglês:
const termoFinal = buildSearchTermWithLanguage(termo, langConfig);
const searchUrl = \`\${AMAZON_BR_BASE_URL}/s?k=\${encodeURIComponent(termoFinal)}&i=stripbooks\`;`,
    afterCode: `// Query limpa + faceta nativa oficial da Amazon BR:
const rh = \`n:6740748011,p_n_feature_nine_browse-bin:\${langConfig.amazonBrowseBinId}\`;
const searchUrl = \`\${AMAZON_BR_BASE_URL}/s?k=\${encodeURIComponent(termoLimpo)}&i=stripbooks&rh=\${encodeURIComponent(rh)}\`;`,
  },
  {
    id: 'http-home-warmup-202-trap',
    code: 'AUD-11',
    file: 'http.js',
    severity: 'critico',
    category: 'Sessão e Concorrência',
    title: 'Warm-up HTTP na home (/) recebe desafio AWS WAF 202 e provoca 503 em seguida',
    summary:
      'warmUpWithHttp() acessa https://www.amazon.com.br/ antes da busca e só considera erro quando statusCode >= 400. Em IPs de servidor/nuvem, a home devolve HTTP 202 (desafio JS do AWS WAF sem cookies), envenenando as requisições seguintes com HTTP 503.',
    impactScenario:
      'Ao rodar em servidor/nuvem, o warm-up recebe 202 sem emitir session-id, e logo depois o cliente envia Referer: https://www.amazon.com.br/ sem cookies para /s ou /dp — disparando 503 imediato. Acessar /s ou /dp diretamente com got-scraping retorna 200 OK com session-id válido.',
    fixExplanation:
      'got-scraping foi mantido como transporte padrão (TLS/HTTP2 de Chrome), o warm-up HTTP na home passou a ser desativado por padrão (httpWarmup: false), o status 202 é detectado como WAF_CHALLENGE_202 e o cabeçalho Referer só é enviado quando há cookies reais de sessão no CookieJar.',
    beforeCode: `// Home retorna 202 (WAF JS Challenge, 0 cookies), mas passa em statusCode >= 400
const blockOnHome = res.statusCode >= 400 ? \`HTTP_\${res.statusCode}\` : detectAmazonBlock(homeHtml);
// Próxima requisição envia Referer da home sem cookies -> 503!`,
    afterCode: `// Acessa /s ou /dp diretamente via got-scraping; cookies reais vêm na 1ª resposta 200
if (response.statusCode === 202) {
  throw new AmazonBlockError(safeUrl, 'WAF_CHALLENGE_202', snapshotPath);
}
// Referer só é enviado quando hasSessionCookies() === true`,
  },
];
