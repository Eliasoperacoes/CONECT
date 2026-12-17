/**
 * CONFERÊNCIA DE CARTÕES · MAQUININHAS — liga o nome da maquininha no
 * extrato ao nome dela no RSYS, por loja (seção 4.1 da especificação). Os
 * nomes não batem ("PAGSEGURO 793499785" no extrato, "793499785 PAG B PAVA"
 * e "PAGBANK" no RSYS) e mudaram com o tempo.
 *
 * Só quem confere "Todas as lojas" mantém (cartoes_confiro_todas no banco).
 * Mudou uma maquininha, o banco cruza a loja de novo sozinho. Embaixo, os
 * nomes que aparecem nos extratos ou no RSYS e ainda não são de nenhuma: é
 * por eles que se completa o cadastro.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, Link2, Plus } from 'lucide-react';
import { supabase } from '../servicos/supabase';
import { LOJAS_DA_CONFERENCIA } from '../servicos/conferenciaCartoes';
import { maquininhasPeloSupabase, nomesDoTexto, type Maquininha, type NomeSemMaquininha } from '../servicos/divergenciasCartao';
import { CartaoLista, EstadoVazio, classeDoBotao } from './PadraoWeb';
import { BotaoApagar } from './TelaExtratosCartoes';

const dia = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');

interface Rascunho {
  id: number | null;
  loja: string;
  nome: string;
  noExtrato: string;
  noRsys: string;
  /** A empresa do RSYS, em texto; vazio = qualquer */
  empresa: string;
}

const campo =
  'w-full rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] px-3 py-2 text-xs text-[var(--c-texto)]';

const Formulario: React.FC<{
  rascunho: Rascunho;
  aoMudar: (r: Rascunho) => void;
  aoSalvar: () => Promise<void>;
  aoCancelar: () => void;
}> = ({ rascunho: r, aoMudar, aoSalvar, aoCancelar }) => {
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const empresaValida = r.empresa.trim() === '' || /^[1-9]\d*$/.test(r.empresa.trim());
  const pronto = r.loja && r.nome.trim() && nomesDoTexto(r.noExtrato).length > 0 && nomesDoTexto(r.noRsys).length > 0 && empresaValida;
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr_10rem]">
        <label className="text-[11px] font-bold text-[var(--c-texto-2)]">
          Loja
          <select value={r.loja} onChange={(e) => aoMudar({ ...r, loja: e.target.value })} className={`${campo} mt-1 h-10`}>
            <option value="">Escolha…</option>
            {LOJAS_DA_CONFERENCIA.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-bold text-[var(--c-texto-2)]">
          Nome
          <input
            value={r.nome}
            onChange={(e) => aoMudar({ ...r, nome: e.target.value })}
            placeholder="Ex.: PagSeguro 793499785"
            className={`${campo} mt-1 h-10`}
          />
        </label>
        <label className="text-[11px] font-bold text-[var(--c-texto-2)]">
          Empresa no RSYS
          <input
            value={r.empresa}
            onChange={(e) => aoMudar({ ...r, empresa: e.target.value })}
            inputMode="numeric"
            placeholder="Qualquer"
            className={`${campo} mt-1 h-10 ${empresaValida ? '' : 'border-[var(--c-erro)]'}`}
          />
        </label>
      </div>
      <p className="-mt-1 text-[11px] text-[var(--c-texto-3)]">
        Empresa: só onde a loja tem mais de um CNPJ (Pirassununga: 1 e 7). Com ela, o mesmo nome do RSYS pode ser de duas
        maquininhas — cada venda vai para a da empresa dela.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[11px] font-bold text-[var(--c-texto-2)]">
          Como aparece no extrato <span className="font-normal text-[var(--c-texto-3)]">(um por linha)</span>
          <textarea value={r.noExtrato} onChange={(e) => aoMudar({ ...r, noExtrato: e.target.value })} rows={3} className={`${campo} mt-1 font-mono`} />
        </label>
        <label className="text-[11px] font-bold text-[var(--c-texto-2)]">
          Como aparece no RSYS <span className="font-normal text-[var(--c-texto-3)]">(um por linha)</span>
          <textarea value={r.noRsys} onChange={(e) => aoMudar({ ...r, noRsys: e.target.value })} rows={3} className={`${campo} mt-1 font-mono`} />
        </label>
      </div>
      {erro && <p className="text-xs text-[var(--c-erro)]">{erro}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={aoCancelar} disabled={salvando} className={classeDoBotao.secundario}>
          Cancelar
        </button>
        <button
          type="button"
          disabled={!pronto || salvando}
          onClick={async () => {
            setSalvando(true);
            setErro('');
            try {
              await aoSalvar();
            } catch (e) {
              setErro((e as Error).message);
            } finally {
              setSalvando(false);
            }
          }}
          className={classeDoBotao.principal}
        >
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </div>
  );
};

const Nomes: React.FC<{ rotulo: string; nomes: string[] }> = ({ rotulo, nomes }) => (
  <span className="flex flex-wrap items-center gap-1">
    <span className="w-16 shrink-0 text-[10px] font-bold uppercase tracking-wider text-[var(--c-texto-3)]">{rotulo}</span>
    {nomes.map((n) => (
      <span key={n} className="rounded-md bg-[var(--c-superficie-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--c-texto-2)]">
        {n}
      </span>
    ))}
  </span>
);

export const TelaMaquininhasCartoes: React.FC = () => {
  const servico = useMemo(() => (supabase ? maquininhasPeloSupabase(supabase) : null), []);
  const [maquininhas, setMaquininhas] = useState<Maquininha[]>([]);
  const [faltam, setFaltam] = useState<NomeSemMaquininha[]>([]);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState('');
  const [carregou, setCarregou] = useState(false);

  const carregar = useCallback(async () => {
    if (!servico) return;
    try {
      const [m, f] = await Promise.all([servico.listar(), servico.nomesSemMaquininha()]);
      setMaquininhas(m);
      setFaltam(f);
    } catch (e) {
      setErro(`As maquininhas não carregaram: ${(e as Error).message}`);
    } finally {
      setCarregou(true);
    }
  }, [servico]);

  useEffect(() => void carregar(), [carregar]);

  if (!servico) {
    return (
      <EstadoVazio icone={<CreditCard className="h-6 w-6" />} titulo="Conferência indisponível" descricao="A conferência de cartões precisa do banco conectado." />
    );
  }

  const salvar = async () => {
    if (!rascunho) return;
    await servico.salvar({
      id: rascunho.id,
      loja: rascunho.loja,
      nome: rascunho.nome,
      noExtrato: nomesDoTexto(rascunho.noExtrato),
      noRsys: nomesDoTexto(rascunho.noRsys),
      empresa: rascunho.empresa.trim() === '' ? null : Number(rascunho.empresa.trim()),
    });
    setRascunho(null);
    await carregar();
  };

  /** "Incluir" um nome que falta: no formulário aberto da mesma loja, ou num novo. */
  const incluir = (f: NomeSemMaquininha) => {
    const lado = f.lado === 'extrato' ? 'noExtrato' : 'noRsys';
    setRascunho((r) =>
      r && r.loja === f.loja
        ? { ...r, [lado]: nomesDoTexto(`${r[lado]}\n${f.nome}`).join('\n') }
        : { id: null, loja: f.loja, nome: '', noExtrato: '', noRsys: '', empresa: '', [lado]: f.nome }
    );
  };

  const formulario = (r: Rascunho) => (
    <Formulario rascunho={r} aoMudar={setRascunho} aoSalvar={salvar} aoCancelar={() => setRascunho(null)} />
  );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <p className="max-w-3xl text-sm text-[var(--c-texto-2)]">
        Cada maquininha com o nome que ela tem no extrato e o nome dela no RSYS. É por aqui que o cruzamento sabe que{' '}
        <span className="font-mono text-xs">PAGSEGURO 793499785</span> é a <span className="font-mono text-xs">793499785 PAG B PAVA</span>.
        Mudou uma, a loja é cruzada de novo na hora.
      </p>
      {erro && <p className="rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-erro)]">{erro}</p>}

      <CartaoLista
        barra={
          <div className="flex w-full items-center justify-between gap-3">
            <span className="text-sm font-extrabold text-[var(--c-texto)]">Maquininhas</span>
            {!rascunho && (
              <button
                type="button"
                onClick={() => setRascunho({ id: null, loja: '', nome: '', noExtrato: '', noRsys: '', empresa: '' })}
                className={classeDoBotao.principal}
              >
                <Plus className="h-3.5 w-3.5" /> Nova
              </button>
            )}
          </div>
        }
      >
        {rascunho && rascunho.id === null && <div className="border-b border-[var(--c-borda)]">{formulario(rascunho)}</div>}
        {!carregou ? (
          <p className="px-4 py-6 text-center text-xs text-[var(--c-texto-3)]">Carregando…</p>
        ) : maquininhas.length === 0 ? (
          <p className="px-4 py-4 text-[11px] text-[var(--c-texto-3)]">Nenhuma maquininha cadastrada.</p>
        ) : (
          maquininhas.map((m) =>
            rascunho?.id === m.id ? (
              <div key={m.id} className="border-b border-[var(--c-borda)] last:border-0">
                {formulario(rascunho)}
              </div>
            ) : (
              <div key={m.id} className="flex items-start gap-3 border-b border-[var(--c-borda)] px-4 py-3 last:border-0">
                <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--c-acento)]" />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-xs font-bold text-[var(--c-texto)]">
                    {m.nome}{' '}
                    <span className="font-normal text-[var(--c-texto-3)]">
                      · {m.loja}
                      {m.empresa != null && ` · empresa ${m.empresa}`}
                    </span>
                  </span>
                  <Nomes rotulo="Extrato" nomes={m.noExtrato} />
                  <Nomes rotulo="RSYS" nomes={m.noRsys} />
                </span>
                <span className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setRascunho({
                        id: m.id,
                        loja: m.loja,
                        nome: m.nome,
                        noExtrato: m.noExtrato.join('\n'),
                        noRsys: m.noRsys.join('\n'),
                        empresa: m.empresa == null ? '' : String(m.empresa),
                      })
                    }
                    className="rounded-lg border border-[var(--c-borda)] px-3 py-1.5 text-[10px] font-bold text-[var(--c-texto-2)] hover:text-[var(--c-texto)]"
                  >
                    Editar
                  </button>
                  <BotaoApagar
                    aoApagar={async () => {
                      await servico.apagar(m.id);
                      await carregar();
                    }}
                  />
                </span>
              </div>
            )
          )
        )}
      </CartaoLista>

      <CartaoLista barra={<span className="text-sm font-extrabold text-[var(--c-texto)]">Nomes sem maquininha</span>}>
        {faltam.length === 0 ? (
          <p className="px-4 py-4 text-[11px] text-[var(--c-texto-3)]">
            {carregou ? 'Todo nome dos extratos e do RSYS já é de alguma maquininha.' : 'Carregando…'}
          </p>
        ) : (
          <>
            <p className="px-4 pt-3 text-[11px] text-[var(--c-texto-3)]">
              Linha de extrato com nome sem maquininha não entra no cruzamento. Nome do RSYS sem maquininha só precisa entrar
              quando a loja subir o extrato dela.
            </p>
            {faltam.map((f) => (
              <div key={`${f.loja}|${f.lado}|${f.nome}`} className="flex items-center gap-3 border-b border-[var(--c-borda)] px-4 py-2.5 last:border-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-[11px] text-[var(--c-texto)]">{f.nome}</span>
                  <span className="block text-[10px] text-[var(--c-texto-3)]">
                    {f.loja} · {f.lado === 'extrato' ? 'no extrato' : 'no RSYS'} · {f.quantas}{' '}
                    {f.lado === 'extrato' ? (f.quantas === 1 ? 'linha' : 'linhas') : f.quantas === 1 ? 'parcela' : 'parcelas'} · última venda{' '}
                    {dia(f.ultima)}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => incluir(f)}
                  className="shrink-0 rounded-lg border border-[var(--c-borda)] px-3 py-1.5 text-[10px] font-bold text-[var(--c-texto-2)] hover:text-[var(--c-texto)]"
                >
                  Incluir
                </button>
              </div>
            ))}
          </>
        )}
      </CartaoLista>
    </div>
  );
};
