/**
 * Gera as funções de servidor que levam regras do aplicativo embutidas:
 *
 *   supabase/functions/apurar-ponto/index.ts        de src/servidor/funcaoApurarPonto.ts
 *   supabase/functions/lembrar-pendencias/index.ts  de src/servidor/funcaoLembrarPendencias.ts
 *   supabase/functions/escrever-com-ia/index.ts     de src/servidor/funcaoEscreverComIa.ts
 *   supabase/functions/receber-parcelas-cartao/index.ts  de src/servidor/funcaoReceberParcelasCartao.ts
 *   supabase/functions/receber-situacao-encomendas/index.ts  de src/servidor/funcaoReceberSituacaoEncomendas.ts
 *   supabase/functions/enviar-encomendas-notas/index.ts  de src/servidor/funcaoEnviarEncomendasNotas.ts
 *
 * O Supabase recebe a função colada no painel, num arquivo só — e as
 * regras moram em `src/servicos/` (`apuracaoDoDia.ts`, `mural.ts`), que o
 * aplicativo também usa. Copiá-las à mão seria a mesma regra em dois
 * lugares; este script junta tudo, e os testes falham se o gerado ficar
 * para trás do código.
 *
 *   bun scripts/gerar-funcao-apurar.ts
 */
import { writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';

export const DESTINO = 'supabase/functions/apurar-ponto/index.ts';
export const DESTINO_LEMBRETES = 'supabase/functions/lembrar-pendencias/index.ts';

const gerar = async (fonte: string, nome: string): Promise<string> => {
  const r = await Bun.build({
    entrypoints: [fonte],
    target: 'browser',
    format: 'esm',
    minify: false,
  });
  if (!r.success) throw new Error(r.logs.map(String).join('\n'));
  const codigo = await r.outputs[0].text();
  return `// @ts-nocheck
/**
 * GERADO — NÃO EDITE. Fonte: ${fonte}
 * Para atualizar: bun scripts/gerar-funcao-apurar.ts, e cole este arquivo
 * inteiro em Edge Functions → ${nome} → Code.
 */
${codigo.replace(/\r\n/g, '\n')}`;
};

export const gerarFuncaoApurar = (): Promise<string> =>
  gerar('src/servidor/funcaoApurarPonto.ts', 'apurar-ponto');

export const gerarFuncaoLembretes = (): Promise<string> =>
  gerar('src/servidor/funcaoLembrarPendencias.ts', 'lembrar-pendencias');

export const DESTINO_ESCRITA = 'supabase/functions/escrever-com-ia/index.ts';

export const gerarFuncaoEscrita = (): Promise<string> =>
  gerar('src/servidor/funcaoEscreverComIa.ts', 'escrever-com-ia');

export const DESTINO_CARTOES = 'supabase/functions/receber-parcelas-cartao/index.ts';

export const gerarFuncaoCartoes = (): Promise<string> =>
  gerar('src/servidor/funcaoReceberParcelasCartao.ts', 'receber-parcelas-cartao');

export const DESTINO_ENCOMENDAS_NOTAS = 'supabase/functions/receber-situacao-encomendas/index.ts';

export const gerarFuncaoEncomendasNotas = (): Promise<string> =>
  gerar('src/servidor/funcaoReceberSituacaoEncomendas.ts', 'receber-situacao-encomendas');

export const DESTINO_ENVIO_NOTAS = 'supabase/functions/enviar-encomendas-notas/index.ts';

export const gerarFuncaoEnvioNotas = (): Promise<string> =>
  gerar('src/servidor/funcaoEnviarEncomendasNotas.ts', 'enviar-encomendas-notas');

if (import.meta.main) {
  for (const [destino, gerador] of [
    [DESTINO, gerarFuncaoApurar],
    [DESTINO_LEMBRETES, gerarFuncaoLembretes],
    [DESTINO_ESCRITA, gerarFuncaoEscrita],
    [DESTINO_CARTOES, gerarFuncaoCartoes],
    [DESTINO_ENCOMENDAS_NOTAS, gerarFuncaoEncomendasNotas],
    [DESTINO_ENVIO_NOTAS, gerarFuncaoEnvioNotas],
  ] as const) {
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, await gerador());
    console.log(`Gerado: ${destino}`);
  }
}
