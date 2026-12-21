/**
 * O IMPORTADOR DA ESCALA — das planilhas da Dani ao SQL que o Elias roda.
 *
 *   bun scripts/importar-escala.ts <pasta das planilhas> <ligacao.json> <saida.sql> [ano do 1º mês]
 *
 * Lê os dois formatos de planilha (21/12/2026):
 *   - RODÍZIO (Pirassununga, Porto Ferreira): abas "Escala <mês>"; linha 4 é o
 *     cabeçalho (Nome, Horário, um dia por coluna, "Faz rodízio de sábado?");
 *     linhas só com o nome são o setor.
 *   - 5x2 (Descalvado, Palmeiras, Santa Rita): a primeira aba; linha 3 tem os
 *     dias, colunas B (horário) e C (almoço); as pessoas a partir da linha 5.
 *
 * A LIGAÇÃO (fora do repositório: tem nomes de pessoas) diz quem da planilha
 * é qual colaborador — e só quem está nela entra. Pode trocar o horário e o
 * rodízio de alguém (Isaac André, Sarah: decisões do Elias de 21/12/2026):
 *   [{ "loja": "...", "nome": "...", "colaboradorId": "...",
 *      "horario"?: { "entrada": "08:30", ... }, "fazRodizio"?: false }]
 *
 * O SQL troca, numa transação, a escala das pessoas da ligação no período da
 * planilha, e termina com a conferência. Ninguém grava a escala pela API.
 */
import * as XLSX from 'xlsx';
import { readFileSync, readdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { lerCodigoDaPlanilha, lerHorarioDaPlanilha, type CodigoDaEscala, type HorarioDaEscala } from '../src/servicos/escala';

export interface PessoaDaPlanilha {
  loja: string;
  nome: string;
  horario: HorarioDaEscala | null;
  /** "Sim" na coluna do rodízio; a 5x2 não faz */
  fazRodizio: boolean;
  dias: { dia: string; codigo: CodigoDaEscala }[];
}

export interface Ligacao {
  loja: string;
  nome: string;
  colaboradorId: string;
  horario?: HorarioDaEscala;
  fazRodizio?: boolean;
}

/**
 * "Seg\n14/12" → "2026-12-14". O ano vem de fora (a planilha não o escreve
 * na coluna): o primeiro mês da planilha é do `ano`; um mês menor que ele
 * depois disso já é do ano seguinte (dezembro → janeiro).
 */
export const datasDoCabecalho = (cabecalho: unknown[], ano: number): (string | null)[] => {
  let primeiroMes: number | null = null;
  return cabecalho.map((c) => {
    const m = String(c ?? '').match(/(\d{2})\/(\d{2})/);
    if (!m) return null;
    const mes = Number(m[2]);
    primeiroMes ??= mes;
    const anoDoDia = mes < primeiroMes ? ano + 1 : ano;
    return `${anoDoDia}-${m[2]}-${m[1]}`;
  });
};

const linhas = (ws: XLSX.WorkSheet): unknown[][] => XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: false });

/** Uma planilha do rodízio (todas as abas "Escala ..."), na ordem dos meses. */
export const lerPlanilhaDeRodizio = (wb: XLSX.WorkBook, loja: string, ano: number): PessoaDaPlanilha[] => {
  const pessoas = new Map<string, PessoaDaPlanilha>();
  let anoDaAba = ano;
  let mesAnterior = 0;
  for (const nomeDaAba of wb.SheetNames.filter((n) => n.startsWith('Escala'))) {
    const tabela = linhas(wb.Sheets[nomeDaAba]);
    const cabecalho = tabela[3] ?? [];
    // O ano de cada aba: o primeiro mês dela, contado a partir da anterior
    const primeiro = String(cabecalho.find((c) => /\d{2}\/\d{2}/.test(String(c ?? ''))) ?? '').match(/\/(\d{2})/);
    const mes = primeiro ? Number(primeiro[1]) : mesAnterior;
    if (mes < mesAnterior) anoDaAba++;
    mesAnterior = mes;
    const datas = datasDoCabecalho(cabecalho, anoDaAba);
    const colunaDoRodizio = cabecalho.findIndex((c) => /rod[ií]zio/i.test(String(c ?? '')));
    for (const linha of tabela.slice(4)) {
      const nome = String(linha[0] ?? '').trim();
      // Pessoa tem horário na coluna B; o setor e a legenda do rodapé não
      if (!nome || !String(linha[1] ?? '').trim()) continue;
      const pessoa = pessoas.get(nome) ?? {
        loja,
        nome,
        horario: lerHorarioDaPlanilha(linha[1]),
        fazRodizio: colunaDoRodizio >= 0 && String(linha[colunaDoRodizio] ?? '').trim().toLowerCase() === 'sim',
        dias: [],
      };
      datas.forEach((dia, i) => {
        const codigo = dia ? lerCodigoDaPlanilha(linha[i]) : null;
        if (dia && codigo) pessoa.dias.push({ dia, codigo });
      });
      pessoas.set(nome, pessoa);
    }
  }
  return [...pessoas.values()];
};

/** Uma planilha da 5x2 (a primeira aba). */
export const lerPlanilha5x2 = (wb: XLSX.WorkBook, loja: string, ano: number): PessoaDaPlanilha[] => {
  const tabela = linhas(wb.Sheets[wb.SheetNames[0]]);
  const datas = datasDoCabecalho(tabela[2] ?? [], ano);
  return tabela
    .slice(4)
    .filter((l) => String(l[0] ?? '').trim() && datas.some((d, i) => d && l[i] != null && l[i] !== ''))
    .map((l) => ({
      loja,
      nome: String(l[0]).trim(),
      horario: lerHorarioDaPlanilha(`${l[1] ?? ''} almoço ${l[2] ?? ''}`),
      fazRodizio: false,
      dias: datas.flatMap((dia, i) => {
        const codigo = dia ? lerCodigoDaPlanilha(l[i]) : null;
        return dia && codigo ? [{ dia, codigo }] : [];
      }),
    }));
};

const texto = (v: string | undefined | null): string => (v == null ? 'null' : `'${v.replace(/'/g, "''")}'`);

/**
 * O SQL da importação: só as pessoas da ligação; o horário e o rodízio da
 * ligação vencem os da planilha. Sem horário (nem na planilha, nem na
 * ligação), a pessoa não entra — e o erro diz quem.
 */
export const montarSqlDaImportacao = (planilha: PessoaDaPlanilha[], ligacao: Ligacao[]): { sql: string; pessoas: number; dias: number } => {
  const entram = ligacao.map((l) => {
    const p = planilha.find((x) => x.loja === l.loja && x.nome === l.nome);
    if (!p) throw new Error(`Na ligação mas não na planilha: ${l.loja} · ${l.nome}`);
    const horario = l.horario ?? p.horario;
    if (!horario) throw new Error(`Sem horário na planilha nem na ligação: ${l.loja} · ${l.nome}`);
    return { id: l.colaboradorId, horario, fazRodizio: l.fazRodizio ?? p.fazRodizio, dias: p.dias };
  });
  const repetidos = entram.map((e) => e.id).filter((id, i, todos) => todos.indexOf(id) !== i);
  if (repetidos.length) throw new Error(`Colaborador ligado duas vezes: ${[...new Set(repetidos)].join(', ')}`);

  const todasAsDatas = entram.flatMap((e) => e.dias.map((d) => d.dia)).sort();
  const desde = todasAsDatas[0], ate = todasAsDatas[todasAsDatas.length - 1];
  const ids = entram.map((e) => texto(e.id)).join(', ');
  const pessoas = entram
    .map(
      (e) =>
        `  (${texto(e.id)}, ${e.fazRodizio}, ${texto(e.horario.entrada)}, ${texto(e.horario.saida)}, ${texto(e.horario.intervaloSaida)}, ${texto(e.horario.intervaloRetorno)}, '${desde}')`
    )
    .join(',\n');
  const dias = entram.flatMap((e) => e.dias.map((d) => `  (${texto(e.id)}, '${d.dia}', '${d.codigo}')`));

  const sql = `-- ============================================================
-- IMPORTAÇÃO DA ESCALA: ${entram.length} pessoas, de ${desde} a ${ate}
-- Gerado por scripts/importar-escala.ts. Troca, numa transação, a escala
-- destas pessoas neste período. Depende de escala-importada.sql e de
-- escala-editavel.sql (o horário vale a partir do primeiro dia importado,
-- e o que a tela mudou dentro do período dá lugar à planilha).
-- ============================================================

begin;

delete from public.escala_pessoas
 where colaborador_id in (${ids})
   and desde > '${desde}' and desde <= '${ate}';

insert into public.escala_pessoas (colaborador_id, faz_rodizio, entrada, saida, intervalo_saida, intervalo_retorno, desde) values
${pessoas}
on conflict (colaborador_id, desde) do update
   set faz_rodizio = excluded.faz_rodizio, entrada = excluded.entrada, saida = excluded.saida,
       intervalo_saida = excluded.intervalo_saida, intervalo_retorno = excluded.intervalo_retorno,
       fora = false, importado_em = now();

delete from public.escala_dias
 where colaborador_id in (${ids})
   and dia between '${desde}' and '${ate}';

insert into public.escala_dias (colaborador_id, dia, codigo) values
${dias.join(',\n')};

commit;

-- Conferência: ${entram.length} pessoas e ${dias.length} dias neste período
select (select count(distinct colaborador_id) from public.escala_pessoas where colaborador_id in (${ids})) as pessoas,
       (select count(*) from public.escala_dias where colaborador_id in (${ids}) and dia between '${desde}' and '${ate}') as dias;
`;
  return { sql, pessoas: entram.length, dias: dias.length };
};

if (import.meta.main) {
  const [pasta, arquivoDaLigacao, saida, ano = '2026'] = process.argv.slice(2);
  if (!pasta || !arquivoDaLigacao || !saida) {
    console.error('Uso: bun scripts/importar-escala.ts <pasta> <ligacao.json> <saida.sql> [ano do 1º mês]');
    process.exit(1);
  }
  const planilha: PessoaDaPlanilha[] = [];
  for (const arquivo of readdirSync(pasta).filter((a) => a.toLowerCase().endsWith('.xlsx') && !a.startsWith('~') && !a.startsWith('ligacao'))) {
    const wb = XLSX.read(readFileSync(join(pasta, arquivo)));
    const loja = (arquivo.match(/ESCALA (?:5X2 )?(.+)\.xlsx$/i)?.[1] ?? '').trim();
    const lojaBonita = ({ PIRASSUNUNGA: 'Pirassununga', 'PORTO FERREIRA': 'Porto Ferreira', DESCALVADO: 'Descalvado', PALMEIRAS: 'Palmeiras', 'SANTA RITA': 'Santa Rita' } as Record<string, string>)[loja.toUpperCase()];
    if (!lojaBonita) throw new Error(`Loja não reconhecida no nome do arquivo: ${arquivo}`);
    const rodizio = wb.SheetNames.some((n) => n.startsWith('Escala'));
    planilha.push(...(rodizio ? lerPlanilhaDeRodizio(wb, lojaBonita, Number(ano)) : lerPlanilha5x2(wb, lojaBonita, Number(ano))));
  }
  const ligacao = JSON.parse(readFileSync(arquivoDaLigacao, 'utf8')) as Ligacao[];
  const r = montarSqlDaImportacao(planilha, ligacao);
  writeFileSync(saida, r.sql);
  console.log(`${r.pessoas} pessoas, ${r.dias} dias → ${saida}`);
}
