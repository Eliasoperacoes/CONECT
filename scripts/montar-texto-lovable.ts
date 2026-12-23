/**
 * MONTA O TEXTO PARA COLAR NO LOVABLE (o sistema das notas), a partir dos
 * arquivos testados aqui:
 *
 *   integracoes/sistema-das-notas/conecta-encomendas.sql      (a migration)
 *   integracoes/sistema-das-notas/rota-do-app/conecta.server.ts
 *   integracoes/sistema-das-notas/rota-do-app/conecta-encomendas.ts
 *   integracoes/sistema-das-notas/rota-do-app/conecta-eventos.ts
 *
 * O texto não é escrito à mão: o que vai para lá é o mesmo código que
 * src/servicos/conversaComSistemaDasNotas.test.ts e
 * src/servicos/rotasDoSistemaDasNotas.test.ts provam. Um teste falha se o
 * texto ficar para trás.
 *
 *   bun scripts/montar-texto-lovable.ts
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

const PASTA = join(import.meta.dir, '..', 'integracoes', 'sistema-das-notas');
export const DESTINO_TEXTO_LOVABLE = join(PASTA, 'COLAR-NO-LOVABLE.txt');

const ler = (arquivo: string) => readFileSync(join(PASTA, arquivo), 'utf8').replace(/\r\n/g, '\n').trimEnd();

const LINHA = '==================================================================';

export const montarTextoLovable = (): string =>
  [
    'Preciso que este app converse com o CONECTA, o aplicativo da nossa rede onde o vendedor cota a peça e Compras faz o pedido ao fornecedor. Duas coisas:',
    '',
    '1. O CONECTA manda para cá as encomendas que Compras pediu ao fornecedor, e elas aparecem em Encomendas como as que são digitadas hoje (pendentes, com o pedido já enviado). Ninguém precisa digitar de novo.',
    '2. O CONECTA vem buscar, de minuto em minuto no horário das lojas, o que aconteceu com a nota de cada uma dessas encomendas: nota lançada, em conferência, conferida, e quanto veio.',
    '',
    'São 3 partes. Faça exatamente o que está abaixo e não mude nenhuma outra tabela, política de acesso, status ou tela. As telas não mudam nada.',
    '',
    LINHA,
    'PARTE 1: o banco (migration)',
    LINHA,
    '',
    'Crie uma migration com exatamente este SQL. Ele só acrescenta: a coluna conecta_id na encomenda, a tabela encomenda_notas, a fila conecta_eventos, os gatilhos que enchem a fila e as funções que as rotas chamam. A função receber_encomendas_parcial é recriada IGUAL à de hoje, com uma única linha a mais no fim do laço (o INSERT em encomenda_notas), para guardar em qual nota cada peça veio.',
    '',
    ler('conecta-encomendas.sql'),
    '',
    LINHA,
    'PARTE 2: as duas rotas (três arquivos novos)',
    LINHA,
    '',
    'As rotas não podem exigir login do app: quem chama é o servidor do CONECTA, e a proteção é a chave no cabeçalho x-chave, comparada com o segredo CONECTA_CHAVE. É um segredo NOVO, diferente de COMPRAS_LEITURA_CHAVE e de COMPRAS_ORDEM_CHAVE. Me peça o valor desse segredo para eu colar.',
    '',
    'Crie também o segredo CONECTA_USUARIO_ID: o id (uuid) do usuário de Compras deste app em nome de quem as encomendas do CONECTA entram (é quem poderá corrigir o código da peça delas, como hoje). Me peça esse valor também.',
    '',
    '=== Arquivo 1: src/lib/conecta.server.ts ===',
    '',
    ler('rota-do-app/conecta.server.ts'),
    '',
    '=== Arquivo 2: src/routes/api/public/conecta/encomendas.ts ===',
    '',
    ler('rota-do-app/conecta-encomendas.ts'),
    '',
    '=== Arquivo 3: src/routes/api/public/conecta/eventos.ts ===',
    '',
    ler('rota-do-app/conecta-eventos.ts'),
    '',
    LINHA,
    'PARTE 3: conferir e publicar',
    LINHA,
    '',
    'Não mude nenhuma tela. Depois de publicar, me diga os dois endereços completos das rotas (devem terminar em /api/public/conecta/encomendas e /api/public/conecta/eventos) e confirme que as duas respondem 401 sem a chave.',
    '',
  ].join('\n');

if (import.meta.main) {
  writeFileSync(DESTINO_TEXTO_LOVABLE, montarTextoLovable());
  console.log(`Gerado: ${DESTINO_TEXTO_LOVABLE}`);
}
