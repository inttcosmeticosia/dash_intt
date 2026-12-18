'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowRight, Boxes, Check, CircleHelp, Plus, Search } from 'lucide-react';
import { formatDate, formatQty, normalizeText, planKit } from '@/lib/estoque/calculos';
import { correspondeBuscaEstoque } from '@/lib/estoque/busca';
import type { KitAnalysis, StockItem, StockKit } from '@/lib/estoque/types';
import { buttonClass, Empty, EstoqueGrupo, inputClass, Modal, primaryClass } from './EstoqueUI';

const letterGroups = [
  { label: 'A–F', matches: /^[a-f]/ },
  { label: 'G–M', matches: /^[g-m]/ },
  { label: 'N–S', matches: /^[n-s]/ },
  { label: 'T–Z', matches: /^[t-z]/ },
];
const filters = [
  { id: 'todos', label: 'Todos' },
  { id: 'falta', label: 'Com falta' },
  { id: 'conferir', label: 'Saldo a conferir' },
  { id: 'atende', label: 'Atendem ao lote' },
] as const;
type Filter = typeof filters[number]['id'];

function quantity(value: number, unit: string) {
  return `${value > 0 && value < 0.000001 ? '< 0,000001' : formatQty(value, 6)} ${unit}`;
}

export function EstoqueKits({ kits, items, referenceDate, initialKitId, onEdit }: {
  kits: ReadonlyMap<string, KitAnalysis>;
  items: ReadonlyMap<string, StockItem>;
  referenceDate: string;
  initialKitId?: string | null;
  onEdit: (kit?: StockKit) => void;
}) {
  const [lot, setLot] = useState(1);
  const [lotInput, setLotInput] = useState('1');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('todos');
  const [categoryFilter, setCategoryFilter] = useState('todos');
  const [selected, setSelected] = useState<string | null>(initialKitId ?? null);

  const rows = useMemo(() => [...kits.values()].map((analysis) => {
    const { kit } = analysis;
    const product = kit.productId ? items.get(kit.productId) : undefined;
    return {
      analysis,
      product,
      category: product ? product.group.trim() || 'Produto sem categoria' : null,
      ...planKit(analysis, items, lot),
    };
  }), [kits, items, lot]);

  const search = normalizeText(query.trim());
  const categories = [...new Set(rows.flatMap(({ category }) => category === null ? [] : [category]))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const matching = rows.filter(({ analysis, product, category, materials }) => {
    const { kit } = analysis;
    if (categoryFilter === 'linked' && !product) return false;
    if (categoryFilter === 'unlinked' && product) return false;
    if (categoryFilter.startsWith('cat:') && category !== categoryFilter.slice(4)) return false;
    const identity = [kit.description, kit.id, kit.productCode, product?.description, product?.code, product?.erpCode];
    if (correspondeBuscaEstoque(search, ...identity)) return true;
    return kit.components.some((part) => correspondeBuscaEstoque(search, part.description, part.code, part.erpCode))
      || materials.some(({ item }) => correspondeBuscaEstoque(search, item.description, item.code, item.erpCode));
  });
  const hasShortage = (row: typeof rows[number]) => row.shortages.length > 0;
  const hasIssue = (row: typeof rows[number]) => row.analysis.capacity === null;
  const meetsLot = (row: typeof rows[number]) => !hasShortage(row) && !hasIssue(row);
  const byStatus = { todos: matching, falta: matching.filter(hasShortage), conferir: matching.filter(hasIssue), atende: matching.filter(meetsLot) };
  const filtered = [...byStatus[filter]].sort((a, b) => Number(hasShortage(b)) - Number(hasShortage(a))
    || Number(hasIssue(b)) - Number(hasIssue(a))
    || a.analysis.kit.description.localeCompare(b.analysis.kit.description, 'pt-BR'));
  const linkedRows = new Map<string, typeof filtered>();
  const unlinkedRows = new Map<string, typeof filtered>();
  for (const row of filtered) {
    if (row.category !== null) {
      const list = linkedRows.get(row.category);
      if (list) list.push(row);
      else linkedRows.set(row.category, [row]);
    } else {
      const name = normalizeText(row.analysis.kit.description.trim()).replace(/^kit\s+(?:custo\s+)?/, '');
      const key = letterGroups.find(({ matches }) => matches.test(name))?.label ?? 'Números e outros nomes';
      const list = unlinkedRows.get(key);
      if (list) list.push(row);
      else unlinkedRows.set(key, [row]);
    }
  }
  const grouped = [
    ...categories.filter((name) => linkedRows.has(name)).map((name) => ({
      id: `cat:${name}`, name, rows: linkedRows.get(name)!,
    })),
    ...[...letterGroups.map(({ label }) => label), 'Números e outros nomes'].filter((name) => unlinkedRows.has(name)).map((name) => ({
      id: `unlinked:${name}`, name: `Sem produto vinculado · ${name}`, rows: unlinkedRows.get(name)!,
    })),
  ];
  const active = rows.find((row) => row.analysis.kit.id === selected);
  const linkedCount = rows.filter(({ product }) => product).length;

  function applyLot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = Number(lotInput);
    if (!Number.isInteger(next) || next < 1 || next > 1_000_000) return;
    setLot(next);
  }

  return <div className="space-y-4">
    <section className="surface overflow-hidden" aria-labelledby="kits-heading">
      <header className="surface-heading flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 id="kits-heading" className="text-base font-semibold">Composições e faltas por kit</h3>
          <p className="surface-description">Cada composição lista os materiais para montar um kit. Abra um kit para ver o que já tem e o que falta.</p>
          <p className="surface-description">{formatQty(rows.length)} composições · {formatQty(linkedCount)} vinculadas · {formatQty(rows.length - linkedCount)} sem vínculo</p>
        </div>
        <button type="button" className={primaryClass} onClick={() => onEdit()}><Plus size={16} />Nova composição</button>
      </header>

      <div className="space-y-4 p-4 sm:p-6">
        <form onSubmit={applyLot} className="flex flex-wrap items-end gap-3 rounded-xl border border-brand-100 bg-brand-50/60 p-4">
          <div className="min-w-0 flex-1 basis-56">
            <label htmlFor="kit-lot" className="block text-sm font-semibold">Quantos kits você quer montar?</label>
            <p className="mt-1 text-xs leading-relaxed text-zinc-600">Simule o mesmo lote para cada composição, usando o saldo real de cada material.</p>
          </div>
          <input id="kit-lot" className={`${inputClass} !w-28`} type="number" min={1} max={1_000_000} step={1} required value={lotInput} onChange={(event) => setLotInput(event.target.value)} />
          <button type="submit" className={buttonClass}>Calcular faltas</button>
        </form>

        <div className="flex flex-wrap gap-3">
          <div className="relative min-w-0 flex-1 basis-56">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 text-zinc-500" />
            <input type="search" aria-label="Buscar kit, produto ou material" placeholder="Buscar kit, produto ou material…" className={`${inputClass} pl-9`} value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <select aria-label="Filtrar kits por categoria ou vínculo" className={`${inputClass} sm:!w-auto`} value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
            <option value="todos">Todas as categorias e vínculos</option>
            <option value="linked">Vinculados a produtos</option>
            <option value="unlinked">Sem produto vinculado</option>
            <optgroup label="Categorias dos produtos">
              {categories.map((name) => <option key={name} value={`cat:${name}`}>{name}</option>)}
            </optgroup>
          </select>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Situação do lote">
          {filters.map(({ id, label }) => <button key={id} type="button" aria-pressed={filter === id}
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${filter === id ? 'border-brand-200 bg-brand-50 text-brand-800' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'}`}
            onClick={() => setFilter(id)}>
            {label} <span className="ml-1 tabular-nums">{formatQty(byStatus[id].length)}</span>
          </button>)}
        </div>
        <p className="text-xs leading-relaxed text-zinc-600" role="status">Lote em análise de <strong>{formatQty(lot, 0)} {lot === 1 ? 'kit' : 'kits'}</strong> por composição. Uma composição pode ter falta confirmada e saldo a conferir.</p>
      </div>

      <div className="space-y-3 border-t border-zinc-100 p-4 sm:p-6">
        <h4 className="text-sm font-semibold">Kits por categoria</h4>
        <p className="text-xs leading-relaxed text-zinc-600">Cada kit vinculado aparece na categoria do produto. Os kits sem vínculo ficam separados pela primeira letra do nome, desconsiderando “Kit” e “Kit Custo”.</p>
        {grouped.map((group) => {
          const shortageCount = group.rows.filter(hasShortage).length;
          return <EstoqueGrupo key={JSON.stringify([group.id, search, categoryFilter, filter, lot])}
            name={group.name} rows={group.rows} initiallyOpen={!!search || grouped.length === 1} counter={<>
              <span className="text-xs text-zinc-700">{formatQty(group.rows.length)} {group.rows.length === 1 ? 'kit' : 'kits'}</span>
              {shortageCount > 0 && <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-800">{formatQty(shortageCount)} com falta</span>}
            </>}>
            {(visible) => <div className="divide-y divide-zinc-100">
              {visible.map((row) => {
                const { analysis, product, shortages, materials } = row;
                const { kit, capacity } = analysis;
                return <article key={kit.id} className="grid gap-3 px-4 py-4 sm:px-6 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_auto] md:items-center md:gap-5">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold leading-snug">{kit.description}</h4>
                    <p className="mt-1 text-xs text-zinc-600">Kit {kit.id}{kit.productCode ? ` · Cód. auxiliar ${kit.productCode}` : ''} · {materials.length} {materials.length === 1 ? 'material identificado' : 'materiais identificados'}</p>
                    <p className="mt-1 text-xs text-zinc-600">{product ? `Produto: ${product.description} · ${product.code}` : 'Sem produto vinculado'}</p>
                  </div>
                  <div className="min-w-0 space-y-1">
                    {shortages.length > 0 && <p className="text-xs font-semibold text-red-700">{shortages.length} {shortages.length === 1 ? 'material em falta' : 'materiais em falta'}</p>}
                    {shortages.length > 0 && <p className="text-xs leading-relaxed text-zinc-600">{shortages[0].item.description} · faltam {quantity(shortages[0].shortage, shortages[0].item.unit)}{shortages.length > 1 && ` · +${shortages.length - 1}`}</p>}
                    {hasIssue(row) && <p className="text-xs font-medium text-amber-800">Saldo a conferir na composição</p>}
                    {meetsLot(row) && <p className="text-xs font-semibold text-emerald-800">Atende ao lote cadastrado</p>}
                    <p className="text-xs text-zinc-600">{capacity === null ? 'Capacidade a conferir' : `Capacidade estimada: ${formatQty(capacity, 0)} un.`}</p>
                  </div>
                  <button type="button" className={`${buttonClass} justify-self-start`} aria-label={`Ver composição de ${kit.description}, kit ${kit.id}`} onClick={() => setSelected(kit.id)}>Ver composição <ArrowRight size={15} /></button>
                </article>;
              })}
            </div>}
          </EstoqueGrupo>;
        })}
        {grouped.length === 0 && <Empty>Nenhuma composição encontrada com esses filtros.</Empty>}
      </div>
    </section>

    <p className="flex gap-2 rounded-xl border border-zinc-200 bg-white p-4 text-xs leading-relaxed text-zinc-600">
      <CircleHelp size={16} className="shrink-0 text-brand-700" />
      A capacidade considera os materiais cadastrados. Cada kit é analisado individualmente. Se dois kits usam o mesmo material, eles disputam o mesmo saldo.
    </p>

    {active && <KitDetails analysis={active.analysis} product={active.product} materials={active.materials}
      lot={lot} referenceDate={referenceDate} onClose={() => setSelected(null)}
      onEdit={() => { setSelected(null); onEdit(active.analysis.kit); }} />}
  </div>;
}

function KitDetails({ analysis, product, materials, lot, referenceDate, onClose, onEdit }: {
  analysis: KitAnalysis;
  product?: StockItem;
  materials: ReturnType<typeof planKit>['materials'];
  lot: number;
  referenceDate: string;
  onClose: () => void;
  onEdit: () => void;
}) {
  const { kit, capacity, issues } = analysis;
  const shortages = materials.filter((material) => material.shortage > 0);
  const sufficient = materials.filter((material) => material.shortage === 0);
  const hasNegativeBalance = shortages.some(({ item }) => item.stock < 0);

  return <Modal title={kit.description} description={`Kit ${kit.id}${kit.productCode ? ` · Cód. auxiliar ${kit.productCode}` : ''}`} onClose={onClose} wide>
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-zinc-500">Produto vinculado</p>
          <p className="mt-1 text-sm font-semibold">{product ? `${product.description} · ${product.code}` : 'Sem produto vinculado'}</p>
        </div>
        <button type="button" className={buttonClass} onClick={onEdit}>Editar composição e vínculo</button>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-xl bg-zinc-50 p-4">
        <div><p className="text-xs text-zinc-600">Lote em análise</p><p className="mt-1 font-semibold">{formatQty(lot, 0)} un.</p></div>
        <div><p className="text-xs text-zinc-600">Capacidade com saldo atual</p><p className="mt-1 font-semibold">{capacity === null ? 'A conferir' : `${formatQty(capacity, 0)} un.`}</p></div>
      </div>

      {shortages.length > 0 && <section aria-labelledby="kit-shortages">
        <h3 id="kit-shortages" className="mb-3 flex items-center gap-2 text-sm font-semibold text-red-800"><AlertTriangle size={17} />O que falta para o lote</h3>
        <MaterialList materials={shortages} referenceDate={referenceDate} />
        {hasNegativeBalance && <p className="mt-2 text-xs leading-relaxed text-zinc-600">Quando o saldo real está negativo, a falta inclui o déficit registrado. Confira esse saldo antes de comprar.</p>}
      </section>}

      {issues.length > 0 && <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900" aria-labelledby="kit-issues">
        <h3 id="kit-issues" className="flex items-center gap-2 text-sm font-semibold"><CircleHelp size={16} />O que precisa ser conferido</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
        <p className="mt-2 text-xs leading-relaxed">A capacidade fica indisponível até a estrutura e os saldos pendentes serem conferidos.</p>
      </section>}

      {shortages.length === 0 && issues.length === 0 && <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-900"><Check size={17} />O saldo dos materiais cadastrados atende a este lote.</p>}

      {sufficient.length > 0 && <details className="rounded-xl border border-zinc-200 p-4" open={shortages.length === 0}>
        <summary className="text-sm font-semibold"><span className="ml-1">Materiais com saldo suficiente ({sufficient.length})</span></summary>
        <div className="mt-3"><MaterialList materials={sufficient} referenceDate={referenceDate} /></div>
      </details>}

      <details className="rounded-xl border border-zinc-200 p-4">
        <summary className="text-sm font-semibold"><span className="ml-1">Composição cadastrada ({kit.components.length})</span></summary>
        <p className="mt-2 text-xs text-zinc-600">Itens diretos por kit. Os saldos acima somam os materiais repetidos, incluindo os de subkits.</p>
        <ul className="mt-3 divide-y divide-zinc-100">
          {kit.components.map((part, index) => <li key={index} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
            <div><p className="font-medium">{part.description || part.code || part.erpCode}</p><p className="mt-1 text-zinc-500">{[part.code, part.erpCode && `ERP ${part.erpCode}`].filter(Boolean).join(' · ')}</p></div>
            <span className="font-medium">{formatQty(part.quantity, 6)} por kit</span>
          </li>)}
        </ul>
      </details>
      <p className="flex gap-2 text-xs leading-relaxed text-zinc-600"><Boxes size={15} className="shrink-0" />Confirme se a composição inclui todos os materiais da produção, como granel e embalagem.</p>
    </div>
  </Modal>;
}

function MaterialList({ materials, referenceDate }: {
  materials: ReturnType<typeof planKit>['materials'];
  referenceDate: string;
}) {
  return <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
    {materials.map(({ item, quantity: perKit, required, shortage }) => <li key={item.id} className="grid gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div>
        <p className="text-sm font-medium">{item.description}</p>
        <p className="mt-1 text-xs leading-relaxed text-zinc-600">
          {item.code}{item.erpCode && ` · ERP ${item.erpCode}`} · {quantity(perKit, item.unit)} por kit · posição de {formatDate(item.referenceDate ?? referenceDate)}
        </p>
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
        <div><dt className="text-zinc-600">Necessário</dt><dd className="mt-1 font-semibold">{quantity(required, item.unit)}</dd></div>
        <div><dt className="text-zinc-600">Saldo real</dt><dd className="mt-1 font-semibold">{quantity(item.stock, item.unit)}</dd></div>
        {shortage > 0 && <div><dt className="text-red-800">Faltam</dt><dd className="mt-1 font-semibold text-red-800">{quantity(shortage, item.unit)}</dd></div>}
      </dl>
    </li>)}
  </ul>;
}
