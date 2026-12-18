import { AlertTriangle, ArrowRight, ClipboardList, GitBranch, Package, ShoppingCart, SlidersHorizontal } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatCoverage, formatQty, STATUS } from '@/lib/estoque/calculos';
import type { ItemKind, StockAnalysis, StockData, StockStatus } from '@/lib/estoque/types';
import { EstoqueGuia } from './EstoqueLeitura';
import { Badge, buttonClass, Empty } from './EstoqueUI';

export function EstoqueResumo({ data, items, onItem, onList, onKits, onCompras, onSettings }: {
  data: StockData;
  items: StockAnalysis[];
  onItem: (item: StockAnalysis) => void;
  onList: (kind: ItemKind, status: 'urgentes' | 'pendencias') => void;
  onKits: () => void;
  onCompras: () => void;
  onSettings: () => void;
}) {
  const estados = (Object.keys(STATUS) as StockStatus[]).map((id) => ({
    id, nome: STATUS[id].label, total: items.filter((a) => a.status === id).length,
  }));
  const criticos = items.filter((a) => a.status === 'critico');
  const repor = items.filter((a) => a.status === 'repor');
  const prioridades = [...criticos, ...repor]
    .sort((a, b) => STATUS[a.status].order - STATUS[b.status].order || (a.coverageDays ?? Infinity) - (b.coverageDays ?? Infinity));
  const acabados = items.filter((a) => a.item.kind === 'acabado').length;
  const revisar = items.filter((a) => a.pending.length > 0).length;
  const compartilhados = items.filter((a) => a.item.kind === 'insumo' && a.consumers.length > 1)
    .sort((a, b) => b.consumers.length - a.consumers.length);
  const vinculados = data.kits.filter((k) => k.productId).length;
  const acoes = [
    { kind: 'acabado', label: 'Produtos' },
    { kind: 'insumo', label: 'Insumos' },
  ] as const;

  return <div className="space-y-5">
    <EstoqueGuia tab="resumo" />

    <button type="button" onClick={onCompras} className="surface flex w-full items-center gap-3 p-4 text-left hover:border-brand-300 sm:p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#fff2d4] text-[#785519]"><ShoppingCart size={20} /></span>
      <span className="flex-1"><span className="block font-semibold">Planejamento de compras</span><span className="mt-1 block text-xs text-zinc-600">Confira o consumo por material, compras em andamento e projeções de mínimo e máximo.</span></span><ArrowRight size={17} className="text-brand-800" />
    </button>

    <div className="grid gap-3 sm:grid-cols-3">
      <div className="surface p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-medium text-zinc-700"><Package size={17} className="text-zinc-500" />Itens no relatório</div>
        <p className="mt-3 text-3xl font-semibold tracking-tight">{formatQty(items.length)}</p>
        <p className="mt-2 text-xs leading-relaxed text-zinc-600">{formatQty(acabados)} produtos acabados e {formatQty(items.length - acabados)} insumos e semiacabados.</p>
      </div>
      <div className="rounded-[18px] border border-[#ead6ac] bg-[#fff8e8] p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-medium text-[#654619]"><AlertTriangle size={17} />Para olhar primeiro</div>
        <p className="mt-3 text-3xl font-semibold tracking-tight text-[#513814]">{formatQty(prioridades.length)}</p>
        <p className="mt-2 text-xs leading-relaxed text-[#654619]"><strong>{formatQty(criticos.length)} críticos</strong> e {formatQty(repor.length)} no ponto de reposição.</p>
      </div>
      <div className="surface p-4 sm:p-5">
        <div className="flex items-center gap-2 text-sm font-medium text-zinc-700"><ClipboardList size={17} className="text-zinc-500" />Cadastros a revisar</div>
        <p className="mt-3 text-3xl font-semibold tracking-tight">{formatQty(revisar)}</p>
        <p className="mt-2 text-xs leading-relaxed text-zinc-600">Faltam dados de consumo, prazo ou composição. Alguns desses itens também são críticos.</p>
      </div>
    </div>

    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,1fr)]">
      <section className="surface overflow-hidden">
        <header className="space-y-3 px-5 py-5">
          <div>
            <h2 className="text-base font-semibold">Prioridades de reposição</h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-600">Veja os motivos dos primeiros alertas. Abra o item para conferir o saldo e o cálculo.</p>
          </div>
          <div className="flex flex-wrap gap-2">{acoes.map(({ kind, label }) => (
            <button key={kind} type="button" className={buttonClass} onClick={() => onList(kind, 'urgentes')}>
              {label} prioritários ({prioridades.filter((a) => a.item.kind === kind).length})<ArrowRight size={13} />
            </button>
          ))}</div>
        </header>
        {prioridades.length > 0 ? <ul className="divide-y divide-zinc-100 border-t border-zinc-100">
          {prioridades.slice(0, 5).map((a) => <li key={a.item.id}>
            <button type="button" className="group flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-zinc-50" onClick={() => onItem(a)}>
              <div className="min-w-0 flex-1">
                <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-sm font-semibold">{a.item.description}</span><Badge status={a.status} /></div>
                <p className="text-xs leading-relaxed text-zinc-700">{a.reason}</p>
                <p className="mt-1 text-[11px] text-zinc-600">
                  {a.item.kind === 'acabado' ? 'Produto acabado' : 'Insumo'} · {a.item.code || a.item.erpCode}
                  {a.coverageDays != null && ` · ${formatCoverage(a.coverageDays)} de saldo`}
                  {a.demandPartial && ' · estimativa parcial'}
                </p>
              </div>
              <ArrowRight size={15} className="shrink-0 text-zinc-500 group-hover:text-brand-800" />
            </button>
          </li>)}
        </ul> : <Empty>Nenhum alerta de reposição com os dados e as regras atuais.</Empty>}
      </section>

      <section className="surface p-5">
        <h2 className="text-base font-semibold">Saúde do estoque</h2>
        <p className="mt-1 text-xs leading-relaxed text-zinc-600">Cada item entra em uma situação. Dados pendentes indicam que faltam informações para concluir a análise.</p>
        {items.length > 0 && <div className="relative mx-auto h-44 w-full max-w-64">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <PieChart>
              <Pie data={estados.filter((e) => e.total)} dataKey="total" nameKey="nome" innerRadius={49} outerRadius={68} paddingAngle={2} stroke="none" isAnimationActive={false}>
                {estados.filter((e) => e.total).map((e) => <Cell key={e.id} fill={STATUS[e.id].color} />)}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-content-center text-center">
            <b className="text-2xl font-semibold tracking-tight">{formatQty(items.length)}</b><span className="text-[11px] text-zinc-600">itens</span>
          </div>
        </div>}
        <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5">
          {estados.map((e) => <li key={e.id} className="flex items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-2 text-zinc-700"><span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: STATUS[e.id].color }} />{e.nome}</span>
            <strong>{formatQty(e.total)}</strong>
          </li>)}
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4">
          <span className="mr-1 text-xs font-medium text-zinc-700">Revisar cadastro de</span>
          {acoes.map(({ kind, label }) => <button key={kind} type="button" className="rounded-md bg-zinc-100 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-200" onClick={() => onList(kind, 'pendencias')}>{label}</button>)}
        </div>
      </section>
    </div>

    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,1fr)]">
      <section className="surface p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold"><GitBranch size={17} className="text-brand-800" />Materiais usados por mais produtos</h2>
        <p className="mt-1 text-xs leading-relaxed text-zinc-600">{formatQty(compartilhados.length)} materiais atendem a mais de um produto com vínculo identificado. Em Planejamento de compras, confira também as estruturas sem vínculo.</p>
        <ul className="mt-4 space-y-1">
          {compartilhados.slice(0, 5).map((a) => <li key={a.item.id}>
            <button type="button" className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-zinc-50" onClick={() => onItem(a)}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium">{a.item.description}</span>
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-zinc-100" aria-hidden="true"><span className="block h-full rounded-full bg-brand-800" style={{ width: `${a.consumers.length / compartilhados[0].consumers.length * 100}%` }} /></span>
              </span>
              <span className="shrink-0 text-xs text-zinc-600">{a.consumers.length} vinculados</span>
            </button>
          </li>)}
        </ul>
        {compartilhados.length === 0 && <p className="mt-3 text-xs text-zinc-600">Vincule as estruturas aos produtos para identificar materiais compartilhados.</p>}
        {data.kits.length > 0 && <button type="button" className="mt-4 flex items-center gap-2 text-left text-xs font-semibold text-brand-800 hover:underline" onClick={onKits}>
          Ver kits · {vinculados} de {data.kits.length} estruturas vinculadas<ArrowRight size={14} className="shrink-0" />
        </button>}
      </section>

      <section className="flex flex-col rounded-[18px] border border-[#e5c988] bg-[#fff2d4] p-5 text-[#4e3614]">
        <span className="mb-3 grid size-9 place-items-center rounded-[10px] bg-[#f3d491]"><SlidersHorizontal size={18} /></span>
        <h2 className="text-base font-semibold">Antecipe sua reposição</h2>
        <p className="mt-1 text-xs leading-relaxed text-[#694d23]">A folga faz o alerta aparecer mais cedo. A meta acrescenta estoque para cobrir mais dias de consumo após a reposição.</p>
        <dl className="my-4 grid grid-cols-2 gap-3 border-t border-[#e9cf97] pt-4">
          <div><dt className="text-xs text-[#694d23]">Folga no prazo</dt><dd className="mt-1 text-2xl font-semibold">{data.settings.safetyDays} <span className="text-xs font-normal">dias</span></dd></div>
          <div><dt className="text-xs text-[#694d23]">Cobertura adicional</dt><dd className="mt-1 text-2xl font-semibold">{data.settings.targetDays} <span className="text-xs font-normal">dias</span></dd></div>
        </dl>
        <button type="button" className="mt-auto flex items-center justify-between gap-3 rounded-lg bg-[#f3d491] px-3 py-2.5 text-xs font-semibold hover:bg-[#edc576]" onClick={onSettings}>Ajustar regras de reposição<ArrowRight size={15} /></button>
      </section>
    </div>
  </div>;
}
