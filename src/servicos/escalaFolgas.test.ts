/**
 * Verificação da aba "Escala de folgas" — CONECTA
 *
 * Desde 21/12/2026 a aba é a ESCALA DO MÊS (pessoa × dia), montada ali mesmo.
 * O quadro de sábados que ela era saiu, e com ele o pedido de folga de sábado
 * (Elias, 21/12/2026: "Essa aba já pode ser removida"). O que fica aqui é o
 * que continua valendo daquela tela, e as travas para o quadro não voltar.
 */
import { test, expect } from 'bun:test';
import { existsSync } from 'node:fs';

const lerTela = async (): Promise<string> =>
  Bun.file(new URL('../componentes/EscalaDeFolgas.tsx', import.meta.url)).text();

/** O código sem os comentários, para a verificação não achar a explicação. */
const semComentarios = (fonte: string): string =>
  fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

test('O QUADRO DE SÁBADOS SAIU: a aba não marca nem aprova folga de sábado', async () => {
  const codigo = semComentarios(await lerTela());
  expect(existsSync('src/componentes/QuadroEscalaFolgas.tsx')).toBe(false);
  expect(codigo).not.toContain('QuadroEscalaFolgas');
  expect(codigo).not.toContain("'folga_sabado'");
  expect(codigo).not.toContain('salvarEscalaDeFolgas');
  expect(codigo).not.toContain('decidirAusencia');
});

test('Justificar não oferece mais a folga de sábado — a ninguém', async () => {
  const justificar = semComentarios(await Bun.file('src/componentes/AbaJustificar.tsx').text());
  expect(justificar).toContain("MOTIVOS.filter((m) => m.tipo !== 'folga_sabado')");
  // Sem exceção por pessoa: o filtro não pergunta quem é
  expect(justificar).not.toContain('podePedirFolgaDeSabado');
});

test('A ESCALA SAI NO PADRÃO DOS DOCUMENTOS DO SISTEMA', async () => {
  /**
   * O papel da escala monta a folha pelo módulo comum, como o espelho de
   * ponto: na mesa do RH os dois precisam parecer sair do mesmo sistema. A
   * escala não pode voltar a ter HTML e estilo próprios.
   */
  const codigo = semComentarios(await Bun.file('src/servicos/documentoDaEscala.ts').text());
  expect(codigo).toContain('montarDocumento({');
  expect(codigo).toContain('cabecalho({');
  expect(codigo).toContain('assinaturas(');
  expect(codigo).toContain('rodape(');
  expect(codigo).toContain("orientacao: 'paisagem'");
  expect(codigo).not.toContain('<!doctype html>');
  expect(codigo).not.toContain('@page');
  expect(codigo).not.toContain('font-family');
  // E a tela imprime por ele, sem montar papel próprio
  expect(semComentarios(await lerTela())).not.toContain('montarDocumento(');
});

test('o estilo dos documentos mora num lugar só', async () => {
  const documento = await Bun.file('src/servicos/documento.ts').text();

  // As cores precisam sair na impressora, senão o papel sai cinza
  expect(documento).toContain('print-color-adjust: exact');
  // A régua preta do cabeçalho é o que dá cara de documento
  expect(documento).toContain('border-bottom: 2px solid #111');

  // E o espelho de ponto, que é o documento mais impresso, usa o mesmo
  const ponto = await Bun.file('src/servicos/ponto.ts').text();
  expect(ponto).toContain('montarDocumento({');
  expect(ponto).not.toContain('<!doctype html>');
});

test('A ESCALA NÃO EXCLUI QUEM A ABRE', async () => {
  /**
   * A lista vinha com um `filter` tirando o próprio da relação, escrito
   * quando ninguém decidia sobre a própria jornada. Quem decide quem entra é
   * `podeDecidirSobre`, a MESMA função da fila de aprovação; quem pode
   * ALTERAR é outra pergunta, feita a `podeEditarEscalaDe`.
   */
  const codigo = semComentarios(await lerTela());

  expect(codigo).toContain('.filter((c) => servicoPonto.podeDecidirSobre(c))');
  // O critério escrito à mão não pode voltar
  expect(codigo).not.toContain('c.id !== colaboradorAtual.id');
});

test('o catalogo de ferramentas NAO ganhou porta nova', async () => {
  /**
   * Férias saiu para uma tela própria, mas DENTRO do RH — que já é uma
   * ferramenta. Uma chave nova no catálogo criaria uma segunda permissão
   * para o mesmo trabalho.
   */
  const ferramentas = await Bun.file('src/servicos/ferramentas.ts').text();
  expect(ferramentas).not.toContain("chave: 'escala_ferias'");
});
