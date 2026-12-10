import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import {
  IDIOMAS,
  DEFAULT_LANGUAGE_ID,
  getLanguage,
  buildSearchTermWithLanguage,
  AMAZON_BR_DOMAIN,
} from './locales.js';
import { buscarLivros, buscarDetalhesPorDp } from './scraper.js';
import { logger } from './logger.js';

function getLangFlagFromArgv() {
  const arg = process.argv.find((a) => a.startsWith('--lang='));
  return arg ? arg.split('=')[1] : null;
}

async function escolherIdioma(rl) {
  const langFlag = getLangFlagFromArgv();
  if (langFlag) {
    return getLanguage(langFlag);
  }

  const lista = Object.values(IDIOMAS);
  console.log('\nEscolha o idioma do livro para a busca:');
  lista.forEach((lang, idx) => {
    const tagPadrao = lang.id === DEFAULT_LANGUAGE_ID ? ' (padrão)' : '';
    const tagSufixo = lang.searchSuffix ? ` -> adiciona "${lang.searchSuffix}"` : '';
    console.log(`  [${idx + 1}] ${lang.nome} [${lang.id}]${tagSufixo}${tagPadrao}`);
  });

  const resposta = (await rl.question('\nOpção [1]: ')).trim();
  if (!resposta) {
    return getLanguage(DEFAULT_LANGUAGE_ID);
  }

  const num = Number.parseInt(resposta, 10);
  if (!Number.isNaN(num) && num >= 1 && num <= lista.length) {
    return lista[num - 1];
  }

  return getLanguage(resposta);
}

async function consultarEdicaoComNavegacao(rl, targetInicial, langConfig) {
  let targetAtual = targetInicial;

  while (targetAtual) {
    const resultado = await buscarDetalhesPorDp(targetAtual, { idioma: langConfig.id });
    console.log('\n=== DETALHES DA EDIÇÃO ===');
    console.log(JSON.stringify(resultado, null, 2));

    const alternativas = resultado.dados.outrasEdicoes.filter((ed) => !ed.ativo);
    if (alternativas.length === 0) {
      break;
    }

    console.log('\nOutras edições disponíveis neste título:');
    alternativas.forEach((ed, idx) => {
      console.log(`  [${idx + 1}] ${ed.formato} — DP: ${ed.dp}`);
    });

    const resp = (
      await rl.question(
        '\nDeseja consultar uma dessas edições? Digite o número, o DP ou Enter para encerrar: '
      )
    ).trim();

    if (!resp) break;

    const index = Number.parseInt(resp, 10);
    if (!Number.isNaN(index) && index >= 1 && index <= alternativas.length) {
      const escolhida = alternativas[index - 1];
      targetAtual = { dp: escolhida.dp, url: escolhida.url };
    } else {
      targetAtual = resp.toUpperCase();
    }
  }
}

async function run() {
  const rl = readline.createInterface({ input, output });

  try {
    console.log(`=== Amazon Books Scraper (${AMAZON_BR_DOMAIN}) ===`);
    console.log('1 - Buscar livros por termo (Parte 1 -> Parte 2)');
    console.log('2 - Consultar detalhes diretamente por DP (Parte 2)');

    const modo = ((await rl.question('\nEscolha o modo [1]: ')) || '1').trim();

    if (modo === '2') {
      const langFlag = getLangFlagFromArgv();
      const langConfig = getLanguage(langFlag || DEFAULT_LANGUAGE_ID);
      const dpDireto = (await rl.question('Informe o DP (10 caracteres): ')).trim();
      if (!dpDireto) {
        console.error('DP não informado.');
        return;
      }
      await consultarEdicaoComNavegacao(rl, dpDireto, langConfig);
      return;
    }

    const langConfig = await escolherIdioma(rl);
    console.log(`Idioma selecionado: ${langConfig.nome} (${langConfig.id})`);

    const termoDigitado =
      (await rl.question(`Termo de busca [${langConfig.defaultSearchTerm}]: `)).trim() ||
      langConfig.defaultSearchTerm;

    const termoComIdioma = buildSearchTermWithLanguage(termoDigitado, langConfig);

    console.log(`\nBuscando "${termoComIdioma}" em ${AMAZON_BR_DOMAIN}...`);
    const livros = await buscarLivros(termoDigitado, { idioma: langConfig.id });

    if (livros.length === 0) {
      console.log('Nenhum livro individual encontrado para o termo informado.');
      return;
    }

    console.log(`\n=== RESULTADOS (${livros.length}) ===`);
    livros.forEach((livro, index) => {
      console.log(`\n[${index + 1}] ${livro.titulo}`);
      console.log(`    Autor: ${livro.autor ?? 'Não informado'}`);
      console.log(`    DP:    ${livro.dp}`);
      console.log(`    Capa:  ${livro.capa ?? 'Não disponível'}`);
      console.log(`    URL:   ${livro.url}`);
    });

    const escolha = (
      await rl.question(
        '\nEscolha o número da lista (1-10) ou digite um DP diretamente para ver detalhes (Enter para sair): '
      )
    ).trim();

    if (!escolha) return;

    const num = Number.parseInt(escolha, 10);
    const targetSelecionado =
      !Number.isNaN(num) && num >= 1 && num <= livros.length
        ? livros[num - 1]
        : escolha.toUpperCase();

    await consultarEdicaoComNavegacao(rl, targetSelecionado, langConfig);
  } catch (err) {
    logger.error('Erro fatal na execução do CLI', err);
    console.error(`\n[ERRO] ${err.message}`);
    process.exitCode = 1;
  } finally {
    rl.close();
  }
}

run();