/**
 * A ESCALA DO MÊS NO PAPEL E NA PLANILHA (Elias, 21/12/2026).
 *
 * Uma folha por loja, em paisagem: são 26 colunas de dia. Mesmo desenho do
 * espelho de ponto (`servicos/documento`): o papel do RH sai com a cara de
 * todos os outros. O que cada dia é já vem pronto de `montarEscalaDoMes`; a
 * sigla e o nome, de `ROTULO_DA_MARCA` — os mesmos da tela.
 */
import { assinaturas, cabecalho, emitidoHoje, montarDocumento, rodape } from './documento';
import { escapar } from './textoRico';
import { diaDaSemana } from './escala';
import { formatarDataBR } from './ponto';
import { ROTULO_DA_MARCA, textoDoHorario, trabalhaNoDia, type EscalaDoMes, type MarcaDoDia } from './escalaDoMes';

const NOME_DO_DIA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** As siglas que a nota do papel explica. */
const LEGENDA_DO_PAPEL: MarcaDoDia[] = ['trabalha', 'trabalha_9h', 'sabado', 'folga', 'meio_periodo', 'ferias', 'feriado'];

const ehSabado = (dia: string) => diaDaSemana(dia) === 6;

export const documentoDaEscalaDoMes = (escala: EscalaDoMes, mesPorExtenso: string): string => {
  const { dias, pessoas } = escala;

  const folhas = escala.lojas.map((loja) => {
    const daLoja = pessoas.filter((p) => p.colaborador.loja === loja);
    const cabecaDias = dias
      .map((d) => `<th class="centro${ehSabado(d) ? ' sab' : ''}">${NOME_DO_DIA[diaDaSemana(d)]}<br>${Number(d.slice(8))}</th>`)
      .join('');

    const grupo = (rodizio: boolean, titulo: string) => {
      const linhas = daLoja
        .filter((p) => p.fazRodizio === rodizio)
        .map(
          (p) => `<tr>
            <td class="pessoa"><strong>${escapar(p.colaborador.nome)}</strong><br><span class="hor">${textoDoHorario(p.horario)}</span></td>
            ${p.dias.map((d) => `<td class="centro dia m-${d.marca}${ehSabado(d.dia) ? ' sab' : ''}">${ROTULO_DA_MARCA[d.marca].sigla}</td>`).join('')}
            <td class="centro num">${p.sabadosTrabalhados || '–'}</td>
          </tr>`
        )
        .join('');
      return linhas ? `<tr class="grupo"><td colspan="${dias.length + 2}">${titulo}</td></tr>${linhas}` : '';
    };

    const trabalham = dias
      .map((d) => {
        const n = daLoja.filter((p) => trabalhaNoDia(p.dias.find((x) => x.dia === d)!.marca)).length;
        return `<td class="centro${ehSabado(d) ? ' sab' : ''}"><strong>${n}</strong></td>`;
      })
      .join('');

    return `<div class="folha">
      ${cabecalho({
        titulo: 'ESCALA DO MÊS',
        subtitulo: escapar(loja),
        periodo: `${mesPorExtenso}<br>${daLoja.length} pessoas`,
      })}
      <table class="grade escala">
        <thead><tr><th class="col-pessoa">Pessoa</th>${cabecaDias}<th class="centro col-sab">Sáb.</th></tr></thead>
        <tbody>
          ${grupo(true, 'Rodízio de sábado')}
          ${grupo(false, 'Segunda a sexta')}
          <tr class="total"><td><strong>Trabalham no dia</strong></td>${trabalham}<td></td></tr>
        </tbody>
      </table>
      <p class="nota">
        ${LEGENDA_DO_PAPEL.map((m) => `<strong>${ROTULO_DA_MARCA[m].sigla || 'Em branco'}</strong> ${ROTULO_DA_MARCA[m].nome}`).join(' · ')}.
        Na semana com sábado trabalhado, o almoço de quem faz rodízio encurta 36 minutos e o dia útil tem 9h.
      </p>
      ${assinaturas(['Responsável pela escala', 'Ciência da equipe'])}
      ${rodape(`Emitida em ${emitidoHoje()}`)}
    </div>`;
  });

  return montarDocumento({
    titulo: `Escala do mês · ${mesPorExtenso}`,
    corpo: folhas.join(''),
    orientacao: 'paisagem',
    estiloExtra: `
      .folha { max-width: none; }
      .escala { font-size: 9px; table-layout: fixed; }
      .escala .col-pessoa { width: 150px; }
      .escala .col-sab { width: 30px; }
      .escala th, .escala td { padding: 2px 1px; vertical-align: middle; }
      .escala th { text-transform: none; }
      .escala td.pessoa { padding: 2px 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .escala .hor { color: #555; font-size: 8px; }
      .escala .dia { font-weight: bold; }
      .escala .sab { background: #ececec; }
      .escala .m-sabado { background: #111; color: #fff; }
      .escala .m-folga, .escala .m-folga_banco { background: #d6d6d6; }
      .escala tr.grupo td { background: #f5f5f5; font-weight: bold; text-transform: uppercase; font-size: 8px; letter-spacing: .5px; padding: 3px 4px; }
      .escala tr.total td { border-top: 2px solid #111; }
    `,
  });
};

/** A escala do mês em planilha: uma linha por pessoa, uma coluna por dia. Ponto e vírgula, para o Excel em português. */
export const linhasDaEscalaEmCsv = (escala: EscalaDoMes): string[] => [
  ['Loja', 'Colaborador', 'Regime', 'Entrada', 'Saida', ...escala.dias.map(formatarDataBR), 'Sabados'].join(';'),
  ...escala.pessoas.map((p) =>
    [
      p.colaborador.loja,
      p.colaborador.nome,
      p.fazRodizio ? 'Rodizio de sabado' : 'Segunda a sexta',
      p.horario.entrada,
      p.horario.saida,
      ...p.dias.map((d) => ROTULO_DA_MARCA[d.marca].nome),
      String(p.sabadosTrabalhados),
    ].join(';')
  ),
];
