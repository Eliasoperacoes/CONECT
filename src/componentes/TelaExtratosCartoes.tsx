/**
 * CONFERÊNCIA DE CARTÕES · EXTRATOS — a loja sobe o extrato da maquininha.
 *
 * Escolher o arquivo do jeito que baixa hoje, ver o que foi lido (formato,
 * maquininha, período, linhas, totais e as primeiras linhas) e gravar.
 * Subir de novo o mesmo período substitui, e a prévia avisa antes. A
 * leitura mora em extratosCartao.ts; quem grava e confere a loja é o banco
 * (cartoes_gravar_extrato). O número do cartão não é lido.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, FileUp, AlertTriangle, CheckCircle2, CreditCard, Printer, Download, Hourglass } from 'lucide-react';
import { supabase } from '../servicos/supabase';
import { cartoesPeloSupabase } from '../servicos/conferenciaCartoes';
import {
  baixarRelatorioXlsx,
  conferenciasPeloSupabase,
  htmlDoRelatorio,
  situacaoDaConferencia,
  type AndamentoDoExtrato,
  type ServicoDeConferencias,
} from '../servicos/conferenciasConcluidas';
import { imprimirDocumento } from '../servicos/visorDeDocumento';
import {
  extratosPeloSupabase,
  extratosSubstituidos,
  conferirOBotao,
  EVENTO_CANCELAMENTO,
  EVENTO_RECUSADO,
  lerArquivoDeExtrato,
  linhasMarcadas,
  totalDoExtrato,
  NOME_DO_FORMATO,
  NOME_DA_COBERTURA,
  type ExtratoEnviado,
  type ExtratoLido,
} from '../servicos/extratosCartao';
import {
  conferirMaquininhasDoExtrato,
  maquininhasPeloSupabase,
  type Maquininha,
  type MaquininhaDoExtrato,
} from '../servicos/divergenciasCartao';
import { CartaoLista, CartaoNumero, EstadoVazio, classeDoBotao } from './PadraoWeb';

const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const dia = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const reais = (n: number | null) => (n === null ? '—' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const periodo = (e: { inicio: string; fim: string }) => (e.inicio === e.fim ? dia(e.inicio) : `${dia(e.inicio)} a ${dia(e.fim)}`);

/** Apagar pede um segundo toque: o primeiro só arma, e desarma sozinho. */
export const BotaoApagar: React.FC<{ aoApagar: () => Promise<void>; rotulo?: string }> = ({ aoApagar, rotulo = 'Apagar' }) => {
  const [armado, setArmado] = useState(false);
  const [apagando, setApagando] = useState(false);
  useEffect(() => {
    if (!armado) return;
    const t = setTimeout(() => setArmado(false), 4000);
    return () => clearTimeout(t);
  }, [armado]);
  return (
    <button
      type="button"
      disabled={apagando}
      onClick={async () => {
        if (!armado) return setArmado(true);
        setApagando(true);
        try {
          await aoApagar();
        } finally {
          setApagando(false);
          setArmado(false);
        }
      }}
      className={`flex-shrink-0 rounded-lg border px-3 py-1.5 text-[10px] font-bold transition-colors disabled:opacity-50 ${
        armado
          ? 'border-[var(--c-erro)] text-[var(--c-erro)]'
          : 'border-[var(--c-borda)] text-[var(--c-texto-2)] hover:border-[var(--c-erro)] hover:text-[var(--c-erro)]'
      }`}
    >
      {apagando ? 'Apagando…' : armado ? 'Confirmar' : rotulo}
    </button>
  );
};

const baixo = (classe: string) => classe.replace('h-10', 'h-8');

/**
 * A CONFERÊNCIA DO EXTRATO (Elias, 17/12/2026): quantas divergências dele
 * já têm ciência e, com todas, "Concluir conferência". Concluída, o
 * relatório guardado sai para imprimir ou baixar em .xlsx.
 */
const ConferenciaDoExtrato: React.FC<{
  andamento: AndamentoDoExtrato;
  servico: ServicoDeConferencias;
  aoMudar: () => Promise<void>;
  aoErro: (mensagem: string) => void;
}> = ({ andamento, servico, aoMudar, aoErro }) => {
  const s = situacaoDaConferencia(andamento);
  const [confirmando, setConfirmando] = useState(false);
  const [fazendo, setFazendo] = useState<'' | 'concluindo' | 'imprimindo' | 'baixando'>('');

  const fazer = async (qual: typeof fazendo, acao: () => Promise<void>) => {
    setFazendo(qual);
    try {
      await acao();
    } catch (falha) {
      aoErro((falha as Error).message);
    } finally {
      setFazendo('');
    }
  };
  const imprimir = (id: number) =>
    fazer('imprimindo', async () => {
      if (!imprimirDocumento(htmlDoRelatorio(await servico.obter(id)))) aoErro('Permita as janelas pop-up para imprimir o relatório.');
    });
  const baixar = (id: number) => fazer('baixando', async () => baixarRelatorioXlsx(await servico.obter(id)));
  const concluir = () =>
    fazer('concluindo', async () => {
      await servico.concluir(andamento.extratoId);
      setConfirmando(false);
      await aoMudar();
    });

  const etiqueta = 'flex min-w-0 items-center gap-1.5 text-[11px]';
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {s.tipo === 'concluida' ? (
        <>
          <span className={`${etiqueta} font-bold text-[var(--c-ok)]`}>
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              Conferência concluída · {s.concluidaPorNome ?? 'alguém'}, {quando(s.concluidaEm)}
            </span>
          </span>
          {s.novas > 0 && (
            <span className="text-[11px] font-bold text-[var(--c-atencao)]">
              · {s.novas === 1 ? '1 nova aberta depois' : `${s.novas} novas abertas depois`}
            </span>
          )}
          <span className="ml-auto flex gap-2">
            <button type="button" disabled={fazendo !== ''} onClick={() => imprimir(s.id)} className={baixo(classeDoBotao.secundario)}>
              <Printer className="h-3.5 w-3.5" /> {fazendo === 'imprimindo' ? 'Abrindo…' : 'Imprimir'}
            </button>
            <button type="button" disabled={fazendo !== ''} onClick={() => baixar(s.id)} className={baixo(classeDoBotao.secundario)}>
              <Download className="h-3.5 w-3.5" /> {fazendo === 'baixando' ? 'Gerando…' : 'Baixar .xlsx'}
            </button>
          </span>
        </>
      ) : s.tipo === 'aguardando_cruzamento' ? (
        <span className={`${etiqueta} text-[var(--c-texto-3)]`}>
          <Hourglass className="h-3.5 w-3.5 shrink-0" /> Aguardando o cruzamento com o RSYS
        </span>
      ) : s.tipo === 'falta_ciencia' ? (
        <span className={`${etiqueta} text-[var(--c-texto-2)]`}>
          <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-[var(--c-superficie-2)]" aria-hidden>
            <span className="block h-full rounded-full bg-[var(--c-acento)]" style={{ width: `${(100 * s.comCiencia) / s.total}%` }} />
          </span>
          <span>
            <b className="text-[var(--c-texto)]">
              {s.comCiencia} de {s.total}
            </b>{' '}
            com ciência · {s.total - s.comCiencia === 1 ? 'falta 1' : `faltam ${s.total - s.comCiencia}`} em Divergências
          </span>
        </span>
      ) : confirmando ? (
        <span className="flex w-full flex-wrap items-center justify-end gap-2 rounded-xl bg-[var(--c-superficie-2)] p-2">
          <span className="mr-auto text-[11px] text-[var(--c-texto-2)]">
            Concluir a conferência? O relatório fica guardado como está e <b>não muda mais</b>.
          </span>
          <button type="button" disabled={fazendo !== ''} onClick={() => setConfirmando(false)} className={baixo(classeDoBotao.secundario)}>
            Voltar
          </button>
          <button type="button" disabled={fazendo !== ''} onClick={concluir} className={baixo(classeDoBotao.principal)}>
            {fazendo === 'concluindo' ? 'Concluindo…' : 'Concluir'}
          </button>
        </span>
      ) : (
        <>
          <span className={`${etiqueta} font-bold text-[var(--c-ok)]`}>
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            {s.total === 0 ? 'Nenhuma divergência: tudo casou com o RSYS' : s.total === 1 ? 'A divergência tem ciência' : `As ${s.total} divergências têm ciência`}
          </span>
          <button type="button" onClick={() => setConfirmando(true)} className={`${baixo(classeDoBotao.principal)} ml-auto`}>
            Concluir conferência
          </button>
        </>
      )}
    </div>
  );
};

/** O que foi lido, antes de gravar. */
const Previa: React.FC<{
  arquivo: string;
  extrato: ExtratoLido;
  loja: string;
  substitui: ExtratoEnviado[];
  maquininhas: MaquininhaDoExtrato[];
  /** As lojas que a pessoa confere: o aviso de "outra loja" oferece trocar para ela */
  lojasQueConfiro: string[];
  gravando: boolean;
  aoGravar: () => void;
  aoTrocarLoja: (loja: string) => void;
  aoCancelar: () => void;
}> = ({ arquivo, extrato, loja, substitui, maquininhas, lojasQueConfiro, gravando, aoGravar, aoTrocarLoja, aoCancelar }) => {
  const mostradas = extrato.linhas.slice(0, 8);
  const deOutraLoja = maquininhas.filter((m) => m.situacao === 'outra_loja');
  const semCadastro = maquininhas.filter((m) => m.situacao === 'sem_cadastro');
  const nadaConfere = maquininhas.length > 0 && maquininhas.every((m) => m.situacao !== 'desta_loja');
  // A loja certa, quando o arquivo inteiro é de uma só e a pessoa confere ela
  const lojaCerta =
    nadaConfere && semCadastro.length === 0 && new Set(deOutraLoja.flatMap((m) => m.lojas)).size === 1 ? deOutraLoja[0].lojas[0] : null;
  const bruto = totalDoExtrato(extrato, 'valorBruto');
  const liquido = totalDoExtrato(extrato, 'valorLiquido');
  const cancelamentos = extrato.cobre === 'cancelamentos';
  const marcadas = linhasMarcadas(extrato.linhas);
  const comMarcadas = !cancelamentos && marcadas.canceladas + marcadas.recusadas > 0;
  const comoSomou = cancelamentos ? 'soma do cancelado' : comMarcadas ? 'pagas menos canceladas' : 'soma das linhas';
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
  // A linha que não é dinheiro entrando leva a etiqueta na tabela
  const marca = (l: { evento: string | null }) =>
    !cancelamentos && (l.evento === EVENTO_CANCELAMENTO || l.evento === EVENTO_RECUSADO) ? (
      <span className="ml-1.5 rounded-full bg-[color-mix(in_srgb,var(--c-atencao)_14%,transparent)] px-1.5 py-0.5 text-[9px] font-extrabold text-[var(--c-atencao)]">
        {l.evento === EVENTO_CANCELAMENTO ? 'cancelada' : 'recusado'}
      </span>
    ) : null;
  return (
    <div className="flex flex-col gap-3 p-4">
      <p className="text-xs text-[var(--c-texto-2)]">
        <b className="text-[var(--c-texto)]">{arquivo}</b> · {NOME_DO_FORMATO[extrato.formato]} · {extrato.estabelecimentos.join(', ')}
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CartaoNumero rotulo={extrato.porVenda ? 'Vendas' : 'Parcelas'} valor={extrato.linhas.length} detalhe={`lidas do arquivo`} />
        <CartaoNumero rotulo="Período" valor={<span className="text-base">{periodo(extrato)}</span>} detalhe={NOME_DA_COBERTURA[extrato.cobre]} />
        <CartaoNumero rotulo="Bruto" valor={<span className="text-base">{reais(bruto)}</span>} detalhe={bruto === null ? 'o arquivo não traz' : comoSomou} />
        <CartaoNumero rotulo="Líquido" valor={<span className="text-base">{reais(liquido)}</span>} detalhe={liquido === null ? 'o arquivo não traz' : comoSomou} />
      </div>

      {(cancelamentos || comMarcadas) && (
        <p className="flex items-start gap-2 rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-texto-2)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--c-atencao)]" />
          <span>
            {cancelamentos ? (
              <>São vendas que a maquininha <b>cancelou</b>.</>
            ) : (
              <>
                {[
                  marcadas.canceladas ? plural(marcadas.canceladas, 'linha cancelada', 'linhas canceladas') : '',
                  marcadas.recusadas ? plural(marcadas.recusadas, 'pagamento recusado', 'pagamentos recusados') : '',
                ]
                  .filter(Boolean)
                  .join(' e ')}{' '}
                neste arquivo: {marcadas.canceladas + marcadas.recusadas === 1 ? 'não conta' : 'não contam'} como pagamento.
              </>
            )}{' '}
            {marcadas.canceladas > 0 && 'A venda cancelada que o RSYS ainda tiver aparece em Divergências como "Cancelada na maquininha", para cancelar no RSYS. '}
            {marcadas.recusadas > 0 && 'A parcela do pagamento recusado fica "Só no RSYS": o dinheiro não veio.'}
          </span>
        </p>
      )}

      {substitui.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-atencao)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <b>Substitui {substitui.length === 1 ? 'o extrato já enviado' : `${substitui.length} extratos já enviados`}</b> desta
            maquininha: {substitui.map((s) => `${periodo(s)} (${s.linhas} linhas${s.enviadoPorNome ? `, ${s.enviadoPorNome}` : ''})`).join('; ')}.
          </span>
        </p>
      )}

      {deOutraLoja.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-[var(--c-erro)] bg-[color-mix(in_srgb,var(--c-erro)_10%,transparent)] p-3 text-xs text-[var(--c-texto)]">
          <p className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--c-erro)]" />
            <span>
              {deOutraLoja.map((m) => (
                <span key={m.estabelecimento} className="block">
                  <b>{m.maquininha}</b> é de <b>{m.lojas.join(' e ')}</b>, não de {loja}.
                </span>
              ))}
              <span className="mt-1 block text-[var(--c-texto-2)]">
                Gravado em {loja}, {nadaConfere ? 'este extrato não confere nada' : 'as linhas dela não conferem nada'}: o cruzamento só
                junta a maquininha com o RSYS da loja em que ela está cadastrada.
              </span>
            </span>
          </p>
          {lojaCerta && lojasQueConfiro.includes(lojaCerta) && (
            <button type="button" onClick={() => aoTrocarLoja(lojaCerta)} className={`${classeDoBotao.principal} self-end`}>
              Trocar para {lojaCerta}
            </button>
          )}
        </div>
      )}

      {semCadastro.length > 0 && (
        <p className="flex items-start gap-2 rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-atencao)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <b>{semCadastro.map((m) => m.estabelecimento).join(', ')}</b>{' '}
            {semCadastro.length === 1 ? 'não está cadastrada' : 'não estão cadastradas'} como maquininha de {loja}. As linhas ficam
            gravadas, mas só entram na conferência depois do cadastro na aba Maquininhas — quem confere todas as lojas cadastra.
          </span>
        </p>
      )}

      {/* No celular, uma linha por parcela com o valor à direita: a tabela cortaria os valores */}
      <div className="rounded-xl border border-[var(--c-borda)] sm:hidden">
        {mostradas.map((l, i) => (
          <div key={i} className="flex items-center justify-between gap-3 border-b border-[var(--c-borda)] px-3 py-2 last:border-0">
            <span className="min-w-0">
              <span className="block text-[11px] font-bold text-[var(--c-texto)]">
                {dia(l.dataVenda)} · {l.bandeira ?? '—'} · {l.parcela ? `${l.parcela}/${l.parcelas}` : `${l.parcelas}x`}
                {marca(l)}
              </span>
              <span className="block truncate text-[10px] text-[var(--c-texto-3)]">
                {extrato.cobre === 'vendas' ? l.estabelecimento : `paga em ${dia(l.dataPagamento)}`} · aut. {l.autorizacao ?? 'sem'}
              </span>
            </span>
            <span className="shrink-0 text-right text-[11px] font-bold tabular-nums text-[var(--c-texto)]">
              {reais(l.valorBruto ?? l.valorLiquido)}
              {l.valorBruto !== null && l.valorLiquido !== null && (
                <span className="block text-[10px] font-normal text-[var(--c-texto-3)]">líq. {reais(l.valorLiquido)}</span>
              )}
            </span>
          </div>
        ))}
        {extrato.linhas.length > mostradas.length && (
          <p className="border-t border-[var(--c-borda)] px-3 py-2 text-[10px] text-[var(--c-texto-3)]">
            e mais {extrato.linhas.length - mostradas.length} linhas
          </p>
        )}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-[var(--c-borda)] sm:block">
        <table className="w-full min-w-[560px] text-left text-[11px] tabular-nums">
          <thead className="bg-[var(--c-superficie-2)] text-[10px] uppercase tracking-wider text-[var(--c-texto-3)]">
            <tr>
              <th className="px-3 py-2 font-bold">Venda</th>
              <th className="px-3 py-2 font-bold">{extrato.cobre === 'vendas' ? 'Maquininha' : 'Pagamento'}</th>
              <th className="px-3 py-2 font-bold">Bandeira</th>
              <th className="px-3 py-2 font-bold">Parcela</th>
              <th className="px-3 py-2 font-bold">Autorização</th>
              <th className="px-3 py-2 text-right font-bold">Bruto</th>
              <th className="px-3 py-2 text-right font-bold">Líquido</th>
            </tr>
          </thead>
          <tbody className="text-[var(--c-texto-2)]">
            {mostradas.map((l, i) => (
              <tr key={i} className="border-t border-[var(--c-borda)]">
                <td className="px-3 py-1.5">{dia(l.dataVenda)}</td>
                <td className="px-3 py-1.5">{extrato.cobre === 'vendas' ? l.estabelecimento.replace(/^CREDMOURA /, '') : dia(l.dataPagamento)}</td>
                <td className="px-3 py-1.5">{l.bandeira ?? '—'}</td>
                <td className="px-3 py-1.5">
                  {l.parcela ? `${l.parcela}/${l.parcelas}` : `${l.parcelas}x`}
                  {marca(l)}
                </td>
                <td className="px-3 py-1.5">{l.autorizacao ?? <span className="text-[var(--c-texto-3)]">sem</span>}</td>
                <td className="px-3 py-1.5 text-right">{reais(l.valorBruto)}</td>
                <td className="px-3 py-1.5 text-right">{reais(l.valorLiquido)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {extrato.linhas.length > mostradas.length && (
          <p className="border-t border-[var(--c-borda)] px-3 py-2 text-[10px] text-[var(--c-texto-3)]">
            e mais {extrato.linhas.length - mostradas.length} linhas
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={aoCancelar} disabled={gravando} className={classeDoBotao.secundario}>
          Cancelar
        </button>
        <button
          type="button"
          onClick={aoGravar}
          disabled={gravando}
          className={deOutraLoja.length || nadaConfere ? classeDoBotao.secundario : classeDoBotao.principal}
        >
          {gravando
            ? 'Gravando…'
            : `Gravar ${deOutraLoja.length || nadaConfere ? 'mesmo assim ' : ''}${extrato.linhas.length} ${
                extrato.porVenda ? 'vendas' : cancelamentos ? 'cancelamentos' : 'parcelas'
              } em ${loja}`}
        </button>
      </div>
    </div>
  );
};

const servicosDoSupabase = (s: NonNullable<typeof supabase>) => ({
  acesso: cartoesPeloSupabase(s),
  extratos: extratosPeloSupabase(s),
  maquininhas: maquininhasPeloSupabase(s),
  conferencias: conferenciasPeloSupabase(s),
});

/** `servicos` só para ver a tela com dados inventados; no app, os do Supabase. */
export const TelaExtratosCartoes: React.FC<{ servicos?: ReturnType<typeof servicosDoSupabase> }> = ({ servicos: deFora }) => {
  const servicos = useMemo(() => deFora ?? (supabase ? servicosDoSupabase(supabase) : null), [deFora]);
  const entrada = useRef<HTMLInputElement>(null);
  const entradaCancelados = useRef<HTMLInputElement>(null);
  const [lojas, setLojas] = useState<string[]>([]);
  const [loja, setLoja] = useState('');
  const [enviados, setEnviados] = useState<ExtratoEnviado[]>([]);
  const [previa, setPrevia] = useState<{ arquivo: string; extrato: ExtratoLido } | null>(null);
  const [estado, setEstado] = useState<'' | 'lendo' | 'gravando'>('');
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState('');
  const [carregou, setCarregou] = useState(false);
  // As maquininhas das lojas que a pessoa confere (a RLS filtra): a prévia diz de quem é a do arquivo
  const [maquininhas, setMaquininhas] = useState<Maquininha[]>([]);
  // A conferência de cada extrato (cartoes_andamento_dos_extratos), pelo id dele
  const [andamentos, setAndamentos] = useState<Map<string, AndamentoDoExtrato>>(new Map());

  const carregar = useCallback(async () => {
    if (!servicos) return;
    try {
      const [acesso, lista] = await Promise.all([servicos.acesso.meuAcesso(), servicos.extratos.listar()]);
      setLojas(acesso.lojas);
      setLoja((atual) => (acesso.lojas.includes(atual as never) ? atual : acesso.lojas.length === 1 ? acesso.lojas[0] : ''));
      setEnviados(lista);
      // Sem a lista, a prévia só deixa de avisar — não impede subir
      servicos.maquininhas.listar().then(setMaquininhas, () => setMaquininhas([]));
      // Sem o andamento, só some a linha da conferência — subir e apagar seguem
      servicos.conferencias.andamento().then(
        (lista) => setAndamentos(new Map(lista.map((a) => [a.extratoId, a]))),
        () => setAndamentos(new Map())
      );
    } catch (e) {
      setErro(`Os extratos não carregaram: ${(e as Error).message}`);
    } finally {
      setCarregou(true);
    }
  }, [servicos]);

  useEffect(() => void carregar(), [carregar]);

  const maquininhasDoArquivo = useMemo(
    () => (previa && loja ? conferirMaquininhasDoExtrato(loja, previa.extrato.estabelecimentos, maquininhas) : []),
    [previa, loja, maquininhas]
  );

  const substitui = useMemo(
    () => (previa && loja ? extratosSubstituidos(loja, previa.extrato, enviados) : []),
    [previa, loja, enviados]
  );

  if (!servicos) {
    return (
      <EstadoVazio icone={<CreditCard className="h-6 w-6" />} titulo="Conferência indisponível" descricao="A conferência de cartões precisa do banco conectado." />
    );
  }

  /** Cada botão com o seu arquivo: o trocado é recusado com o caminho certo (conferirOBotao). */
  const abrir = (cancelados: boolean) => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const escolhido = e.target.files?.[0];
    e.target.value = '';
    if (!escolhido) return;
    setErro('');
    setFeito('');
    setPrevia(null);
    setEstado('lendo');
    try {
      const r = conferirOBotao(await lerArquivoDeExtrato(escolhido.name, await escolhido.arrayBuffer()), cancelados);
      if (r.ok) setPrevia({ arquivo: escolhido.name, extrato: r.extrato });
      else setErro(r.erro);
    } finally {
      setEstado('');
    }
  };

  const gravar = async () => {
    if (!previa || !loja) return;
    setEstado('gravando');
    setErro('');
    try {
      const r = await servicos.extratos.gravar(loja, previa.arquivo, previa.extrato);
      setFeito(
        `Gravado: ${previa.extrato.linhas.length} linhas de ${previa.arquivo} em ${loja}${
          r.substituidos ? ` — substituiu ${r.substituidos === 1 ? 'o extrato anterior' : `${r.substituidos} extratos anteriores`} do período` : ''
        }.`
      );
      setPrevia(null);
      await carregar();
    } catch (falha) {
      setErro(`Nada foi gravado: ${(falha as Error).message}`);
    } finally {
      setEstado('');
    }
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <p className="max-w-3xl text-sm text-[var(--c-texto-2)]">
        Suba o extrato do jeito que você baixa hoje. A conferência mostra o que leu <b>antes de gravar</b>. Subir de novo o
        mesmo período substitui o anterior. O número do cartão não é lido nem guardado.
      </p>

      <CartaoLista
        id="extratos-subir"
        barra={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--c-acento)]" />
              <span className="min-w-0">
                <span className="block text-sm font-extrabold text-[var(--c-texto)]">Subir extrato</span>
                <span className="block text-[10px] text-[var(--c-texto-3)]">
                  Concil Card e Credmoura (.xlsx) · Pronto e Sipag (.csv) · os cancelados do Concil Card, no botão próprio
                </span>
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {lojas.length > 1 && (
                <select
                  value={loja}
                  onChange={(e) => setLoja(e.target.value)}
                  aria-label="Loja do extrato"
                  className="h-10 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] px-3 text-xs font-bold text-[var(--c-texto)]"
                >
                  <option value="">De qual loja?</option>
                  {lojas.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              )}
              <input ref={entrada} type="file" accept=".xlsx,.csv" className="hidden" onChange={abrir(false)} aria-label="Arquivo do extrato" />
              <input
                ref={entradaCancelados}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={abrir(true)}
                aria-label="Relatório de cancelamentos do Concil Card"
              />
              <button
                type="button"
                disabled={estado !== '' || !loja}
                onClick={() => entradaCancelados.current?.click()}
                title="Relatório de Cancelamentos e Estornos do Concil Card (.xlsx)"
                className={classeDoBotao.secundario}
              >
                <FileUp className="h-3.5 w-3.5" /> Subir cancelados
              </button>
              <button
                type="button"
                disabled={estado !== '' || !loja}
                onClick={() => entrada.current?.click()}
                className={previa ? classeDoBotao.secundario : classeDoBotao.principal}
              >
                <FileUp className="h-3.5 w-3.5" /> {estado === 'lendo' ? 'Lendo…' : previa ? 'Outro arquivo' : 'Escolher arquivo'}
              </button>
            </span>
          </div>
        }
      >
        {erro && <p className="m-4 rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-erro)]">{erro}</p>}
        {feito && (
          <p className="m-4 flex items-start gap-2 rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-ok)]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {feito}
          </p>
        )}
        {previa ? (
          <Previa
            arquivo={previa.arquivo}
            extrato={previa.extrato}
            loja={loja}
            substitui={substitui}
            maquininhas={maquininhasDoArquivo}
            lojasQueConfiro={lojas}
            gravando={estado === 'gravando'}
            aoGravar={gravar}
            aoTrocarLoja={setLoja}
            aoCancelar={() => setPrevia(null)}
          />
        ) : (
          !erro &&
          !feito && (
            <p className="px-4 py-4 text-[11px] text-[var(--c-texto-3)]">
              {carregou && lojas.length > 1 && !loja ? 'Escolha a loja do extrato e depois o arquivo.' : 'Escolha o arquivo para ver o que ele traz.'}
            </p>
          )
        )}
      </CartaoLista>

      <CartaoLista
        id="extratos-enviados"
        barra={<span className="text-sm font-extrabold text-[var(--c-texto)]">Extratos enviados</span>}
      >
        {enviados.length === 0 ? (
          <p className="px-4 py-4 text-[11px] text-[var(--c-texto-3)]">
            {carregou ? 'Nenhum extrato ainda. Cada arquivo gravado aparece aqui.' : 'Carregando…'}
          </p>
        ) : (
          enviados.map((e) => {
            const andamento = andamentos.get(e.id);
            return (
              <div key={e.id} className="border-b border-[var(--c-borda)] px-4 py-3 last:border-0">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-[var(--c-texto)]">
                      {e.loja} · {e.estabelecimentos}
                    </span>
                    <span className="block truncate text-[10px] text-[var(--c-texto-3)]">
                      {NOME_DO_FORMATO[e.formato]} · {periodo(e)} · {e.linhas} linhas · {e.enviadoPorNome ?? 'alguém'}, {quando(e.enviadoEm)}
                    </span>
                  </span>
                  <BotaoApagar
                    aoApagar={async () => {
                      try {
                        await servicos.extratos.apagar(e.id);
                        setErro('');
                      } catch (falha) {
                        setErro((falha as Error).message);
                      }
                      await carregar();
                    }}
                  />
                </div>
                {andamento && (
                  <ConferenciaDoExtrato
                    andamento={andamento}
                    servico={servicos.conferencias}
                    aoMudar={carregar}
                    aoErro={(m) => {
                      setFeito('');
                      setErro(m);
                    }}
                  />
                )}
              </div>
            );
          })
        )}
      </CartaoLista>
    </div>
  );
};
