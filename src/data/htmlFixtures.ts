export interface HtmlFixture {
  id: string;
  label: string;
  mode: 'search' | 'product';
  dp?: string;
  idioma: 'pt-BR' | 'en-US';
  description: string;
  highlights: string[];
  html: string;
}

export const HTML_FIXTURES: HtmlFixture[] = [
  {
    id: 'product-multilayer-grid',
    label: 'Produto: Mesclagem 3 camadas + Grid moderno + Páginas com vírgula',
    mode: 'product',
    dp: '8535914846',
    idioma: 'pt-BR',
    description:
      'Reproduz uma página da Amazon BR com #richProductInformation incompleto (sem ISBN-13 e sem idade de leitura), #detailBullets_feature_div contendo os campos restantes com <ul> aninhada, novo seletor #tmm-grid-swatch-* e contagem "1,248 pages".',
    highlights: [
      'Mescla #richProductInformation + #detailBullets_feature_div sem retorno antecipado',
      'Extrai edições do grid moderno #tmm-grid-swatch-* limpando preços',
      'Converte "1,248 pages" em 1248 e valida dígito verificador do ISBN-10/ISBN-13',
    ],
    html: `<!doctype html>
<html lang="pt-BR">
<head>
  <title>A Menina que Roubava Livros | Amazon.com.br</title>
  <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebPage", "name": "Amazon" },
        { "@type": "Book", "name": "A Menina que Roubava Livros", "author": { "name": "Markus Zusak" } }
      ]
    }
  </script>
</head>
<body>
  <div id="dp-container">
    <span id="productTitle"> A Menina que Roubava Livros </span>
    <div id="bylineInfo">
      <span class="author"><a href="/Markus-Zusak">Markus Zusak</a></span>
    </div>
    <img id="landingImage" data-a-dynamic-image='{"https://m.media-amazon.com/images/I/61L+4OBIz-L._SY342_.jpg":[220,342],"https://m.media-amazon.com/images/I/61L+4OBIz-L._SY522_.jpg":[350,522]}' src="https://m.media-amazon.com/images/I/61L+4OBIz-L._SY342_.jpg" />

    <div id="tmm-grid-swatch-PAPERBACK" class="selected" aria-current="true">
      <span class="slot-title"><span>Capa comum R$ 49,90</span></span>
      <a href="/dp/8535914846">Capa comum</a>
    </div>
    <div id="tmm-grid-swatch-KINDLE">
      <span class="slot-title"><span>eBook Kindle R$ 34,90</span></span>
      <a href="/dp/B00A3D1Y3K?ref=tmm_kin_swatch_0">eBook Kindle</a>
    </div>
    <div id="tmm-grid-swatch-HARDCOVER">
      <span class="slot-title"><span>Capa dura R$ 89,90</span></span>
      <a href="/dp/858057451X?ref=tmm_hrd_swatch_0">Capa dura</a>
    </div>

    <!-- Camada 1: possui apenas páginas e idioma -->
    <div id="richProductInformation_feature_div">
      <div class="rpi-attribute-content">
        <span class="rpi-attribute-label">Print length</span>
        <span class="rpi-attribute-value">1,248 pages</span>
      </div>
      <div class="rpi-attribute-content">
        <span class="rpi-attribute-label">Idioma</span>
        <span class="rpi-attribute-value">Português</span>
      </div>
    </div>

    <!-- Camada 2: contém editora, data, ISBN e idade que o parser antigo perdia -->
    <div id="detailBullets_feature_div">
      <ul>
        <li>
          <span class="a-text-bold">Editora ‏ : ‎ </span>
          <span>Intrínseca; 1ª edição (15 outubro 2013)</span>
        </li>
        <li>
          <span class="a-text-bold">ISBN-10 ‏ : ‎ </span>
          <span>8535914846</span>
        </li>
        <li>
          <span class="a-text-bold">Idade de leitura ‏ : ‎ </span>
          <span>14 anos e acima</span>
          <ul><li>Sub-lista aninhada que não deve vazar para o valor</li></ul>
        </li>
      </ul>
    </div>
  </div>
</body>
</html>`,
  },
  {
    id: 'search-bundle-and-malformed-url',
    label: 'Busca: Títulos com "Livros" + Box real + URL com "%" malformado',
    mode: 'search',
    idioma: 'pt-BR',
    description:
      'Testa a correção de falsos positivos no filtro de coleções, remoção de patrocinados e decodificação segura de URL com "%off" inválido.',
    highlights: [
      'Preserva "A Menina que Roubava Livros" e "O Livro dos Espíritos"',
      'Descarta "Box Trilogia O Senhor dos Anéis - 3 Livros" e item patrocinado',
      'Não lança URIError na URL com "%off" malformado',
    ],
    html: `<!doctype html>
<html lang="pt-BR">
<body>
  <div data-component-type="s-search-result" data-asin="858057451X" class="AdHolder">
    <h2><a href="/dp/858057451X">Anúncio Patrocinado — Livro Teste</a></h2>
  </div>

  <div data-component-type="s-search-result" data-asin="8598078174">
    <h2><a href="/Menina-que-Roubava-Livros/dp/8598078174?promo=20%off">A Menina que Roubava Livros</a></h2>
    <div class="a-row a-size-base a-color-secondary">
      <span>por </span><a class="a-size-base" href="/author">Markus Zusak</a>
    </div>
    <img class="s-image" src="https://m.media-amazon.com/images/I/61L+4OBIz-L._AC_UY218_.jpg" srcset="https://m.media-amazon.com/images/I/61L+4OBIz-L._AC_UY218_.jpg 1x, https://m.media-amazon.com/images/I/61L+4OBIz-L._AC_UY436_.jpg 2x" />
  </div>

  <div data-component-type="s-search-result" data-asin="8595086354">
    <h2><a href="/dp/8595086354">Box Trilogia O Senhor dos Anéis - 3 Livros + Mapa</a></h2>
    <div class="a-row a-size-base a-color-secondary">
      <a class="a-size-base" href="/author">J.R.R. Tolkien</a>
    </div>
    <img class="s-image" src="https://m.media-amazon.com/images/I/81hCVEC0ExL._AC_UY218_.jpg" />
  </div>

  <div data-component-type="s-search-result" data-asin="857328725X">
    <h2><a href="/dp/857328725X">O Livro dos Espíritos - Edição Histórica</a></h2>
    <div class="a-row a-size-base a-color-secondary">
      <span>por Allan Kardec | 12 mar. 2020</span>
    </div>
    <img class="s-image" src="https://m.media-amazon.com/images/I/71kxa1-0mfL._AC_UY218_.jpg" />
  </div>
</body>
</html>`,
  },
  {
    id: 'product-invalid-date-isbn',
    label: 'Produto: Data inexistente (31 fev) + ISBN adulterado + Derivação cruzada',
    mode: 'product',
    dp: '8535909559',
    idioma: 'en-US',
    description:
      'Demonstra a rejeição matemática de um ISBN-13 com dígito verificador adulterado, rejeição da data impossível "31 fevereiro 2021" e derivação automática do ISBN-10/ISBN-13 válidos a partir do DP.',
    highlights: [
      'Rejeita "31 fevereiro 2021" em vez de gravar "2021-02-31"',
      'Descarta ISBN-13 com dígito verificador inválido e registra aviso claro',
      'Deriva ISBN-10 e ISBN-13 matematicamente corretos a partir do DP',
    ],
    html: `<!doctype html>
<html lang="en-US">
<body>
  <div id="dp-container">
    <span id="productTitle">Dom Casmurro (Edição Bilíngue)</span>
    <div id="bylineInfo">
      <span class="author"><a href="/machado">Machado de Assis</a></span>
    </div>
    <div id="detailBullets_feature_div">
      <ul>
        <li><span class="a-text-bold">Publisher : </span><span>Penguin Companhia (31 fevereiro 2021)</span></li>
        <li><span class="a-text-bold">Language : </span><span>Portuguese</span></li>
        <li><span class="a-text-bold">Paperback : </span><span>320 pages</span></li>
        <li><span class="a-text-bold">ISBN-13 : </span><span>978-8535909550</span></li>
      </ul>
    </div>
  </div>
</body>
</html>`,
  },
];
