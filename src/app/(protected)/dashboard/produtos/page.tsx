'use client';

import { LoadingState } from '@/components/ui/PageState';

import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Tag } from 'lucide-react';
import { DataTable } from '@/components/charts';
import { BotaoCsv, Painel } from '@/components/ui/Painel';
import { RankingLista } from '@/components/ui/RankingLista';
import { StatStrip } from '@/components/ui/StatStrip';
import { useFilters } from '@/contexts/FilterContext';
import { downloadCsv, formatNumber } from '@/lib/utils';
import {
  getProdutosMencionados,
  getProdutosResumo,
  listarTermosCustom,
  adicionarTermoCustom,
  removerTermoCustom,
  type ProdutoMencionado,
  type ProdutosResumo,
  type TermoCustom,
} from '@/services/analytics';

export default function ProdutosPage() {
  const { periodo } = useFilters();
  const [produtos, setProdutos] = useState<ProdutoMencionado[] | null>(null);
  const [resumo, setResumo] = useState<ProdutosResumo | null>(null);
  const [incluirCategorias, setIncluirCategorias] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const [termos, setTermos] = useState<TermoCustom[]>([]);
  const [novoNome, setNovoNome] = useState('');
  const [novosAliases, setNovosAliases] = useState('');
  const [novaCategoria, setNovaCategoria] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [termoErro, setTermoErro] = useState<string | null>(null);

  const carregarDados = useCallback(() => {
    Promise.all([
      getProdutosMencionados(periodo, { incluirCategorias, limite: 100 }),
      getProdutosResumo(periodo, { incluirCategorias }),
    ])
      .then(([lista, res]) => {
        setProdutos(lista);
        setResumo(res);
        setErro(null);
      })
      .catch((e) => {
        console.error(e);
        setErro('Não foi possível carregar os dados. Verifique sua conexão e tente novamente.');
      });
  }, [periodo, incluirCategorias]);

  const carregarTermos = useCallback(() => {
    listarTermosCustom()
      .then(setTermos)
      .catch((e) => console.error(e));
  }, []);

  useEffect(() => {
    carregarDados();
  }, [carregarDados]);

  useEffect(() => {
    carregarTermos();
  }, [carregarTermos]);

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    const nome = novoNome.trim();
    if (nome.length < 2) {
      setTermoErro('Informe um termo com pelo menos 2 caracteres.');
      return;
    }
    setSalvando(true);
    setTermoErro(null);
    try {
      const aliases = novosAliases
        .split(',')
        .map((a) => a.trim())
        .filter((a) => a.length > 0);
      await adicionarTermoCustom({ nome, aliases, categoria: novaCategoria });
      setNovoNome('');
      setNovosAliases('');
      setNovaCategoria(false);
      carregarTermos();
      carregarDados();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível adicionar o termo.';
      setTermoErro(msg);
    } finally {
      setSalvando(false);
    }
  }

  async function remover(id: number) {
    try {
      await removerTermoCustom(id);
      carregarTermos();
      carregarDados();
    } catch (err) {
      console.error(err);
    }
  }

  if (erro) return <div className="text-red-500">{erro}</div>;
  if (!produtos) return <LoadingState />;

  const lista = produtos;
  const especificos = lista.filter((p) => !p.eh_categoria);
  const top = lista[0];
  const ranking = lista.map((p) => ({ nome: p.produto, total: Number(p.conversas) }));

  function exportar() {
    downloadCsv(
      `produtos_mencionados_${periodo.inicio}_${periodo.fim}.csv`,
      ['Produto', 'Conversas', 'Nas Mensagens', 'Nos Resumos', 'Tipo'],
      lista.map((p) => [
        p.produto,
        p.conversas,
        p.em_mensagens,
        p.em_resumos,
        p.eh_categoria ? 'Categoria' : 'Produto específico',
      ])
    );
  }

  return (
    <div className="space-y-6">
      <StatStrip itens={[
        { label: 'Produtos e termos citados', valor: formatNumber(lista.length) },
        { label: 'Produtos específicos', valor: formatNumber(especificos.length) },
        { label: 'Conversas com menções', valor: formatNumber(resumo?.conversas_distintas ?? 0), detalhe: 'Conversas distintas' },
        { label: 'Mais citado', valor: top?.produto ?? '—', detalhe: top ? `${formatNumber(Number(top.conversas))} conversas` : undefined },
      ]} />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(15rem,0.85fr)_minmax(0,2fr)]">
        <Painel titulo="Produtos e termos com mais menções" descricao="O ranking conta em quantas conversas cada termo apareceu.">
          <RankingLista itens={ranking} limite={15} />
        </Painel>
        <Painel semPadding titulo="Produtos e termos no período" descricao={`${formatNumber(lista.length)} resultados`} acoes={<BotaoCsv onClick={exportar} />}>
          <div className="report-toolbar">
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700">
              <input type="checkbox" checked={incluirCategorias} onChange={(e) => setIncluirCategorias(e.target.checked)} className="size-4" />
              Incluir termos genéricos
            </label>
          </div>
          <DataTable
            bare
            title="Produtos e termos no período"
            pageSize={20}
            columns={[
              { key: 'produto', label: 'Produto' },
              { key: 'conversas', label: 'Conversas', format: (v) => formatNumber(Number(v)) },
              { key: 'em_mensagens', label: 'Nas mensagens', format: (v) => formatNumber(Number(v)) },
              { key: 'em_resumos', label: 'Nos resumos', format: (v) => formatNumber(Number(v)) },
              {
                key: 'eh_categoria',
                label: 'Tipo',
                format: (v) => (v ? 'Categoria' : 'Específico'),
              },
            ]}
            rows={lista as unknown as Record<string, unknown>[]}
          />
        </Painel>
      </div>

      <section className="surface p-5 sm:p-6">
        <div className="mb-1 flex items-center gap-2">
          <Tag className="h-4 w-4 text-brand-600" />
          <h3 className="text-sm font-semibold text-zinc-800">Termos personalizados monitorados</h3>
        </div>
        <p className="mb-4 text-xs text-zinc-500">
          Adicione produtos ou termos que os clientes pedem e que ainda não estão no catálogo. Eles passam a ser
          contabilizados no ranking acima automaticamente. Use os apelidos para cobrir variações e abreviações
          (ex.: apelidos de <span className="font-medium">GEL COMESTÍVEL</span>: <span className="italic">gel comestivel, geleia</span>).
        </p>

        <form onSubmit={adicionar} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="mb-1 block text-xs font-medium text-zinc-600">Termo / produto</label>
            <input
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              placeholder="Ex.: LUBRIFICANTE VEGANO"
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-800 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-xs font-medium text-zinc-600">
              Apelidos <span className="font-normal text-zinc-500">(separados por vírgula)</span>
            </label>
            <input
              value={novosAliases}
              onChange={(e) => setNovosAliases(e.target.value)}
              placeholder="vegano, sem origem animal"
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-800 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 pb-2 text-xs text-zinc-600 sm:pb-2.5">
            <input
              type="checkbox"
              checked={novaCategoria}
              onChange={(e) => setNovaCategoria(e.target.checked)}
              className="h-4 w-4 rounded border-zinc-300 text-brand-600 focus:ring-brand-500"
            />
            Termo genérico
          </label>
          <button
            type="submit"
            disabled={salvando}
            className="flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {salvando ? 'Adicionando...' : 'Adicionar'}
          </button>
        </form>

        {termoErro && <p className="mt-2 text-xs text-red-500">{termoErro}</p>}

        {termos.length > 0 ? (
          <ul className="mt-4 divide-y divide-zinc-100 border-t border-zinc-100">
            {termos.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <span className="text-sm font-medium text-zinc-800">{t.nome}</span>
                  {t.categoria && (
                    <span className="ml-2 rounded bg-bronze-300/40 px-1.5 py-0.5 text-[10px] font-medium text-bronze-700">
                      genérico
                    </span>
                  )}
                  {t.aliases.length > 0 && (
                    <span className="ml-2 truncate text-xs text-zinc-500">{t.aliases.join(', ')}</span>
                  )}
                </div>
                <button
                  onClick={() => remover(t.id)}
                  className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-red-50 hover:text-red-600"
                  aria-label={`Remover ${t.nome}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remover
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-xs text-zinc-500">Nenhum termo personalizado ainda.</p>
        )}
      </section>

      <p className="text-xs text-zinc-500">
        Ranking cruza o catálogo de produtos INTT (mais os termos personalizados) com as mensagens recebidas dos
        clientes e os resumos das conversas. Linhas marcadas como &quot;Categoria&quot; são termos genéricos (ex.:
        lubrificante, vibrador), não um SKU específico.
      </p>
    </div>
  );
}
