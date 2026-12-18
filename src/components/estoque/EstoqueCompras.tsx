'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, Search, Truck } from 'lucide-react';
import { formatCoverage, formatDate, formatQty, mediaDeVendas, normalizeText } from '@/lib/estoque/calculos';
import { correspondeBuscaEstoque } from '@/lib/estoque/busca';
import { SITUACOES_COMPRA, type PlanoMaterial } from '@/lib/estoque/planejamento';
import { pendenciasEstoque } from '@/lib/estoque/pendencias';
import type { StockAnalysis, StockData, StockKit } from '@/lib/estoque/types';
import { buttonClass, csvCell, downloadFile, Empty, inputClass, Modal } from './EstoqueUI';

const filtros = [
  ['todos', 'Todos'], ['prioridade', 'Precisam de atenção'], ['pedidos', 'Com entrada em processo'],
  ['revisar', 'Dados a conferir'], ['sem_reposicao', 'Sem reposição'],
] as const;

function Situacao({ plano }: { plano: PlanoMaterial }) {
  const status = SITUACOES_COMPRA[plano.situacao];
  return <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${status.style}`}>{status.label}</span>;
}

const precisaAtencao = (p: PlanoMaterial) => p.situacao === 'urgente' || p.situacao === 'repor';
const precisaRevisar = (p: PlanoMaterial) => !p.completo && p.situacao !== 'sem_reposicao' || p.conferirPedidos;

export function EstoqueCompras({ data, planos, onEdit, onKit, onSettings, onImport }: {
  data: StockData; planos: PlanoMaterial[];
  onEdit: (item: StockAnalysis) => void; onKit: (kit: StockKit) => void;
  onSettings: () => void; onImport: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filtro, setFiltro] = useState<typeof filtros[number][0]>('todos');
  const [categoria, setCategoria] = useState('');
  const [origem, setOrigem] = useState('');
  const [pagina, setPagina] = useState(0);
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const pendencias = useMemo(() => pendenciasEstoque(data), [data]);
  const categories = [...new Set(planos.map(p => p.analise.item.group))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const rows = useMemo(() => {
    const busca = normalizeText(query.trim());
    return planos.filter(p => {
      const { item } = p.analise;
      return (!categoria || item.group === categoria)
        && (!origem || (item.origin ?? 'pendente') === origem)
        && correspondeBuscaEstoque(busca, item.code, item.erpCode, item.description)
        && (filtro === 'todos' || filtro === 'prioridade' && precisaAtencao(p) || filtro === 'pedidos' && p.temPedido
          || filtro === 'revisar' && precisaRevisar(p) || filtro === 'sem_reposicao' && p.situacao === filtro);
    }).sort((a, b) => SITUACOES_COMPRA[a.situacao].order - SITUACOES_COMPRA[b.situacao].order
      || (a.cobertura ?? Infinity) - (b.cobertura ?? Infinity) || a.analise.item.description.localeCompare(b.analise.item.description, 'pt-BR'));
  }, [planos, query, filtro, categoria, origem]);
  const selected = planos.find(p => p.analise.item.id === selecionado);
  const pageSize = 14;
  const page = Math.min(pagina, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
  function csv() {
    const valores = [['Código', 'ERP', 'Material', 'Saldo', 'Consumo mensal', 'Parcial', 'Em processo', 'Cobertura (dias)', 'Mínimo calculado', 'Máximo calculado', 'Previsão de compra', 'Ação'], ...rows.map(p => [
      p.analise.item.code, p.analise.item.erpCode, p.analise.item.description, p.analise.item.stock, p.analise.monthlyDemand, !p.completo ? 'Sim' : 'Não', p.entrada, p.cobertura, p.minimo, p.maximo, p.dataCompra, p.acao,
    ])];
    downloadFile(`planejamento-compras-${data.referenceDate}.csv`, '\uFEFF' + valores.map(row => row.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  }
  function exportarPendencias() {
    const registros = [
      ['Informação necessária', 'Código auxiliar', 'ERP', 'Descrição', 'Complemento'],
      ...pendencias.vinculos.map(({ kit, produto }) => ['Vínculo kit-produto', kit.productCode ?? '', kit.id, kit.description, produto ? `Sugestão por nome: ${produto.code} / ERP ${produto.erpCode}; confirmar` : 'Informar ERP do produto acabado ou confirmar versão sem uso']),
      ...pendencias.semSaldo.map(i => ['Saldo ausente', i.code, i.erpCode, i.description, i.kits.length ? `Kits: ${i.kits.join(', ')}` : 'Cadastro de parâmetros; confirmar posição de estoque']),
      ...pendencias.prazos.map(i => ['Prazo de reposição', i.code, i.erpCode, i.description, 'Informar prazo em dias']),
      ...pendencias.semDetalhePedido.map(i => ['Pedido em processo', i.code, i.erpCode, i.description, `Entrada no relatório: ${formatQty(i.incoming)} ${i.unit}; informar pedido, fornecedor, quantidade aberta e previsão`]),
    ];
    downloadFile(`pendencias-estoque-${data.referenceDate}.csv`, '\uFEFF' + registros.map(row => row.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  }
  return <div className="space-y-5">
    <section className="surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Planejamento de compras por material</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600">Busque pelo código do insumo para descobrir quais produtos o utilizam, o consumo mensal projetado e se já há compra em processo.</p></div>
        <div className="flex flex-wrap gap-2"><button className={buttonClass} onClick={onSettings}>Ajustar média e regras</button><button className={buttonClass} onClick={onImport}>Importar dados</button><button className={buttonClass} onClick={csv}>Exportar CSV</button></div>
      </div>
      <p className="mt-4 rounded-lg border border-[#ead6ac] bg-[#fff8e8] p-3 text-xs leading-relaxed text-[#654619]">
        Média de vendas de {data.settings.salesMonths ?? 4} meses{data.salesReferenceDate ? ` encerrados antes de ${formatDate(data.salesReferenceDate)}` : ''}. O relatório original já contém uma média de quatro meses. Entradas em processo aparecem à parte do saldo disponível. Vínculos por nome ou incompletos deixam a projeção parcial.
      </p>
    </section>
    <section className="surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-sm font-semibold">Dados que faltam conferir</h3><p className="mt-1 text-xs text-zinc-600">Exporte apenas os códigos com informações pendentes para enviar ao ERP.</p></div>
        <button type="button" className={buttonClass} onClick={exportarPendencias}>Exportar pendências</button>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[[pendencias.vinculos.length, 'Estruturas sem vínculo ou por nome'], [pendencias.semSaldo.length, 'Códigos sem saldo no relatório'], [pendencias.prazos.length, 'Itens sem prazo informado'], [pendencias.semDetalhePedido.length, 'Entradas sem detalhes completos']].map(([qty, label]) => <div className="rounded-lg bg-zinc-50 p-3" key={label}><dt className="text-xs text-zinc-600">{label}</dt><dd className="mt-1 text-xl font-semibold">{qty}</dd></div>)}
      </dl>
    </section>
    <div className="grid gap-3 sm:grid-cols-3">
      {[{ label: 'Materiais prioritários', count: planos.filter(precisaAtencao).length, key: 'prioridade' },
        { label: 'Com compra em processo', count: planos.filter(p => p.temPedido).length, key: 'pedidos' },
        { label: 'Precisam de conferência', count: planos.filter(precisaRevisar).length, key: 'revisar' },
      ].map(({ label, count, key }) => <button type="button" key={key} className="surface p-4 text-left hover:border-brand-300" onClick={() => { setFiltro(key as typeof filtro); setPagina(0); }}>
        <p className="text-xs font-medium text-zinc-600">{label}</p><b className="mt-2 block text-2xl font-semibold tracking-tight">{formatQty(count)}</b>
      </button>)}
    </div>
    <section className="surface overflow-hidden">
      <div className="space-y-3 border-b border-zinc-100 p-4 sm:p-5">
        <div className="flex flex-wrap gap-3"><label className="relative min-w-40 flex-1"><Search size={15} className="absolute left-3 top-3.5 text-zinc-400" /><input className={`${inputClass} pl-9`} placeholder="Buscar código (ex.: PM0001) ou material" aria-label="Buscar material para compra" value={query} onChange={e => { setQuery(e.target.value); setPagina(0); }} /></label>
          <select className={`${inputClass} sm:!w-auto`} aria-label="Categoria do material" value={categoria} onChange={e => { setCategoria(e.target.value); setPagina(0); }}><option value="">Todas as categorias</option>{categories.map(g => <option key={g}>{g}</option>)}</select>
          <select className={`${inputClass} sm:!w-auto`} aria-label="Origem do material" value={origem} onChange={e => { setOrigem(e.target.value); setPagina(0); }}><option value="">Todas as origens</option><option value="nacional">Nacional</option><option value="importado">Importado</option><option value="pendente">Origem a conferir</option></select></div>
        <div className="flex flex-wrap gap-2">{filtros.map(([id, label]) => <button type="button" key={id} aria-pressed={filtro === id} onClick={() => { setFiltro(id); setPagina(0); }} className={`rounded-lg border px-3 py-2 text-xs font-medium ${filtro === id ? 'border-brand-200 bg-brand-50 text-brand-800' : 'border-zinc-200 text-zinc-600'}`}>{label}</button>)}</div>
      </div>
      {!rows.length ? <Empty>Nenhum material encontrado com estes filtros.</Empty> : <div className="overflow-x-auto">
        <table className="w-full min-w-[830px] text-left text-xs">
          <thead className="bg-zinc-50 text-zinc-600"><tr>{['Material', 'Consumo/mês', 'Saldo real', 'Em processo', 'Cobertura', 'Próximo passo', ''].map((heading, i) => <th scope="col" key={i} className="px-4 py-3 font-medium">{heading}</th>)}</tr></thead>
          <tbody className="divide-y divide-zinc-100">{rows.slice(page * pageSize, (page + 1) * pageSize).map(p => { const { item, monthlyDemand, demandPartial } = p.analise; return <tr key={item.id} className="hover:bg-zinc-50">
            <td className="px-4 py-3"><button type="button" onClick={() => setSelecionado(item.id)} className="max-w-64 text-left font-semibold hover:underline">{item.description}</button><span className="mt-1 block text-zinc-600">{item.code} · ERP {item.erpCode}{item.origin && ` · ${item.origin === 'nacional' ? 'Nacional' : 'Importado'}`}</span></td>
            <td className="px-4 py-3 tabular-nums">{formatQty(monthlyDemand)} <span className="text-zinc-500">{item.unit}</span>{demandPartial && <span className="block text-[11px] text-amber-800">Parcial</span>}</td>
            <td className="px-4 py-3 tabular-nums">{formatQty(item.stock)} {item.unit}</td>
            <td className="px-4 py-3 tabular-nums">{p.entrada > 0 ? <span className="font-medium text-[#785519]">{formatQty(p.entrada)} {item.unit}</span> : '—'}</td>
            <td className="px-4 py-3 whitespace-nowrap">{formatCoverage(p.cobertura)}{demandPartial && <span className="block text-[11px] text-zinc-500">Estimativa parcial</span>}</td>
            <td className="px-4 py-3"><Situacao plano={p} /><span className="mt-1 block text-zinc-600">{p.acao}</span></td>
            <td className="px-4 py-3"><button className={buttonClass} onClick={() => setSelecionado(item.id)} aria-label={`Ver planejamento de ${item.code}`}>Analisar <ArrowRight size={13} /></button></td>
          </tr>; })}</tbody>
        </table>
      </div>}
      <div className="flex items-center justify-between gap-3 border-t border-zinc-100 p-4 text-xs text-zinc-600"><span>{formatQty(rows.length)} materiais</span><div className="flex gap-2"><button className={buttonClass} disabled={page === 0} onClick={() => setPagina(page - 1)}>Anterior</button><button className={buttonClass} disabled={(page + 1) * pageSize >= rows.length} onClick={() => setPagina(page + 1)}>Próxima</button></div></div>
    </section>
    {selected && <DetalheCompra data={data} plano={selected} onClose={() => setSelecionado(null)}
      onEdit={() => { setSelecionado(null); onEdit(selected.analise); }}
      onKit={kit => { setSelecionado(null); onKit(kit); }} />}
  </div>;
}

function DetalheCompra({ data, plano: p, onClose, onEdit, onKit }: {
  data: StockData; plano: PlanoMaterial; onClose: () => void; onEdit: () => void; onKit: (kit: StockKit) => void;
}) {
  const { item, monthlyDemand, consumers, demandPartial } = p.analise;
  const products = new Map(data.items.map(i => [i.id, i]));
  const q = (value: number | null) => value == null ? 'A conferir' : `${formatQty(value, 4)} ${item.unit}`;
  return <Modal title={item.description} description={`${item.code} · ERP ${item.erpCode} · Saldo de ${formatDate(p.dataSaldo)}`} onClose={onClose} wide>
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><Situacao plano={p} /><p className="mt-2 text-sm font-semibold">{p.acao}</p><p className="mt-1 text-xs text-zinc-600">{p.motivo}</p></div><button type="button" className={buttonClass} onClick={onEdit}>Revisar cadastro</button></div>
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-zinc-50 p-4 sm:grid-cols-3">
        {[['Consumo mensal', q(monthlyDemand) + (demandPartial ? ' (parcial)' : '')], ['Saldo real', q(item.stock)], ['Entrada em processo', q(p.entrada)], ['Cobertura do saldo', formatCoverage(p.cobertura) + (demandPartial ? ' (parcial)' : '')], ['Prazo + folga', p.prazo == null ? 'A conferir' : `${p.prazo} dias`], ['Gatilho estimado', p.dataCompra ? formatDate(p.dataCompra) : 'A conferir']].map(([label, value]) => <div key={label}><dt className="text-xs text-zinc-600">{label}</dt><dd className="mt-1 text-base font-semibold">{value}</dd></div>)}
      </dl>
      <section className="rounded-xl border border-zinc-200 p-4"><h3 className="font-semibold text-sm">Revisão do mínimo e máximo</h3><div className="mt-3 grid gap-3 sm:grid-cols-3">
        {[['Mínimo cadastrado', q(item.minimumStock)], ['Mínimo calculado', q(p.minimo)], ['Máximo calculado', q(p.maximo)]].map(([label, value]) => <div key={label}><p className="text-xs text-zinc-600">{label}</p><strong className="mt-1 block">{value}</strong></div>)}
      </div><p className="mt-3 text-xs leading-relaxed text-zinc-600">O mínimo calculado cobre o consumo durante o prazo de reposição mais a folga. O máximo acrescenta {data.settings.targetDays} dias. {p.completo ? 'Compare a proposta com o cadastro antes de alterar o parâmetro.' : 'Projeção a conferir antes de aplicar.'}</p>
      {p.qtd !== null && <p className="mt-3 rounded-lg bg-brand-50 p-3 text-sm font-semibold">Quantidade para avaliar compra: {q(p.qtd)}</p>}</section>
      {p.temPedido && <section className="rounded-xl border border-[#ead6ac] bg-[#fff8e8] p-4 text-[#654619]">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Truck size={18} /> Compra em processo</h3>
        <p className="mt-1 text-xs leading-relaxed">{q(p.entrada)} no relatório. Acompanhe a chegada com o fornecedor. O saldo disponível só deve ser atualizado após confirmação do recebimento.</p>
        {p.conferirPedidos && <p className="mt-2 text-xs font-medium">Confira a carteira de pedidos e as datas de entrega. Os detalhes importados podem estar incompletos ou divergir do relatório.</p>}
        {p.pedidos.map(pedido => <div key={pedido.id} className="mt-3 border-t border-[#ead6ac] pt-3 text-xs">{pedido.id} · {pedido.supplier || 'Fornecedor a conferir'} · {q(pedido.quantity)} · {pedido.expectedDate ? formatDate(pedido.expectedDate) : 'Previsão a conferir'}</div>)}
      </section>}
      <section><h3 className="text-sm font-semibold">Produtos que consomem este material</h3><p className="mt-1 text-xs text-zinc-600">{formatQty(consumers.length)} produtos considerados na projeção. O material consta em {formatQty(p.estruturas.length)} estruturas, com {formatQty(p.semVinculo.length)} sem vínculo e {formatQty(p.vinculosPorNome.length)} vinculadas por nome.</p>
      {p.vinculosPorNome.length > 0 && <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{q(p.consumoPorNome)} por mês vêm de associações inferidas pelo nome. Confirme os códigos ERP para validar a média.</p>}
      <div className="mt-3 max-h-96 overflow-auto rounded-xl border border-zinc-200"><table className="w-full min-w-[530px] text-left text-xs"><thead className="sticky top-0 bg-zinc-50 text-zinc-600"><tr>{['Produto acabado', 'Venda média/mês', 'Material por unidade', 'Consumo/mês'].map(label => <th key={label} className="p-3 font-medium">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-zinc-100">{[...consumers].sort((a, b) => (b.monthlyDemand ?? -1) - (a.monthlyDemand ?? -1)).map(c => { const prod = products.get(c.productId); const media = prod && mediaDeVendas(data, prod); return <tr key={c.productId}>
          <td className="p-3 font-medium">{prod?.description}<span className="block text-[11px] text-zinc-600">{prod?.code} · ERP {prod?.erpCode}</span>{c.linkSource === 'nome_exato_normalizado' && <span className="block text-[11px] text-amber-800">Vínculo por nome · confirmar</span>}</td>
          <td className="p-3">{formatQty(c.averageSales)}<span className="block text-[11px] text-zinc-500">{media?.source === 'historico' ? 'Histórico mensal' : media?.source === 'relatorio' ? 'Relatório, 4 meses' : 'A conferir'}</span></td>
          <td className="p-3">{c.source === 'caixa' ? `1 caixa / ${formatQty(1 / c.quantity, 0)} un.` : formatQty(c.quantity, 6)}</td>
          <td className="p-3 font-medium">{q(c.monthlyDemand)}</td>
        </tr>; })}</tbody></table>{!consumers.length && <Empty>Sem produtos com vínculo confirmado nesta análise.</Empty>}</div>
      </section>
      <section><h3 className="text-sm font-semibold">Todas as estruturas identificadas ({p.estruturas.length})</h3><p className="mt-1 text-xs text-zinc-600">Confira as estruturas sem vínculo pelo código ERP do produto acabado. Kits de custo e outras composições podem se referir ao mesmo produto.</p>
        <ul className="mt-3 max-h-96 divide-y divide-zinc-100 overflow-auto rounded-xl border border-zinc-200">{p.estruturas.map(k => { const linked = k.kit.productId ? products.get(k.kit.productId) : null; return <li key={k.kit.id} className="flex items-center justify-between gap-2 px-3 py-3 text-xs"><div className="min-w-0"><b>{k.kit.description}</b><span className="mt-1 block text-zinc-600">Kit {k.kit.id} · {k.kit.productCode || 'Auxiliar a conferir'} · {linked ? `${linked.code} · ${linked.description}${linked.noReplenishment ? ' · sem reposição' : ''}` : 'Produto acabado a vincular'}</span></div><button type="button" className={buttonClass} onClick={() => onKit(k.kit)}>{linked ? 'Composição' : 'Vincular'}</button></li>; })}</ul>
        {!p.estruturas.length && <Empty>Nenhuma estrutura que use este insumo encontrada nos relatórios.</Empty>}
      </section>
    </div>
  </Modal>;
}
