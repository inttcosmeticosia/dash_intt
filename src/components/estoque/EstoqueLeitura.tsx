import { ArrowRight, CircleHelp } from 'lucide-react';
import { formatCoverage, formatDate, formatQty, mediaDeVendas, STATUS } from '@/lib/estoque/calculos';
import type { StockAnalysis, StockData, StockStatus } from '@/lib/estoque/types';
import { Badge, buttonClass, Empty, EstoqueGrupo } from './EstoqueUI';

const meanings: Record<StockStatus, string> = {
  critico: 'O saldo está negativo, zerado com consumo ou abaixo do mínimo cadastrado. Confira o saldo e o mínimo.',
  repor: 'O saldo chegou ao nível calculado para começar a reposição.',
  pendente: 'Revise os dados que faltam para calcular a reposição.',
  saudavel: 'O saldo está acima do nível de reposição e dentro da meta.',
  excesso: 'Há mais estoque do que a meta calculada para o item.',
  sem_consumo: 'A média de consumo cadastrada é zero.',
  sem_reposicao: 'A equipe desativou a reposição deste item. O saldo continua registrado.',
};

export function EstoqueGuia({ tab }: { tab: 'resumo' | 'acabado' | 'insumo' }) {
  return <details className="surface mb-5 px-5 py-4">
    <summary className="text-sm font-semibold">
      <CircleHelp size={16} aria-hidden="true" className="mx-2 inline text-brand-700" />
      Como ler esta tela
    </summary>
    <div className="mt-4 space-y-4 text-sm leading-relaxed text-zinc-600">
      {tab === 'resumo' && <>
        <p>Comece pelos itens prioritários. Abra um item para ver por que foi sinalizado. Em <strong>Planejamento de compras</strong>, confira os materiais, produtos vinculados e compras em andamento. Em <strong>Estrutura e kits</strong>, simule uma quantidade para ver os materiais que faltam.</p>
        <p>O gráfico <strong>Saúde do estoque</strong> conta cada item uma vez. O cartão <strong>Cadastros a revisar</strong> também inclui itens críticos que têm dados faltando.</p>
      </>}
      {tab === 'acabado' && <p>Produtos acabados são os itens prontos para venda. A duração do saldo é estimada pela média mensal de vendas.</p>}
      {tab === 'insumo' && <p>Insumos são materiais usados na produção. O consumo é estimado somando o que os produtos vinculados usam. Quando há vínculos incompletos, a duração pode ser parcial.</p>}
      <p><strong>Quanto tempo dura</strong> estima por quantos dias o saldo atende ao consumo. <strong>Mínimo cadastrado</strong> é a reserva que a equipe quer manter. Um item pode durar vários dias e já estar abaixo dessa reserva.</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(STATUS) as StockStatus[]).map((status) => <li key={status} className="rounded-lg bg-zinc-50 p-3">
          <Badge status={status} />
          <p className="mt-2 text-xs leading-relaxed">{meanings[status]}</p>
        </li>)}
      </ul>
    </div>
  </details>;
}

type StockListProps = {
  rows: StockAnalysis[];
  referenceDate: string;
  onOpen: (analysis: StockAnalysis) => void;
};

export function EstoqueCategorias({ rows, referenceDate, onOpen, expandMatches, isMaterial }: StockListProps & {
  expandMatches: boolean;
  isMaterial: boolean;
}) {
  const [singular, plural] = isMaterial ? ['material', 'materiais'] : ['produto', 'produtos'];
  const categories = new Map<string, StockAnalysis[]>();
  for (const row of rows) {
    const name = row.item.group.trim() || 'Sem categoria';
    const records = categories.get(name);
    if (records) records.push(row);
    else categories.set(name, [row]);
  }
  const sorted = [...categories].sort(([a], [b]) => a.localeCompare(b, 'pt-BR'));

  if (!sorted.length) return <Empty>Nenhum {singular} encontrado com esses filtros.</Empty>;
  return <div className="space-y-3 p-4 sm:p-5">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h4 className="text-sm font-semibold">Categorias dos {plural}</h4>
      <p className="text-xs text-zinc-600">{formatQty(rows.length)} {rows.length === 1 ? singular : plural} em {sorted.length} {sorted.length === 1 ? 'categoria' : 'categorias'}</p>
    </div>
    <p className="text-xs text-zinc-600">Abra uma categoria para ver os {plural} e os motivos de cada alerta.</p>
    {sorted.map(([name, records]) => {
      const critical = records.filter((row) => row.status === 'critico').length;
      return <EstoqueGrupo key={name} name={name} rows={records} initiallyOpen={expandMatches || sorted.length === 1} counter={<>
        <span className="text-xs text-zinc-700">{formatQty(records.length)} {records.length === 1 ? singular : plural}</span>
        {critical > 0 && <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-800">
          {formatQty(critical)} {critical === 1 ? 'crítico' : 'críticos'}
        </span>}
      </>}>
        {(visible) => <EstoqueLista rows={visible} referenceDate={referenceDate} onOpen={onOpen} />}
      </EstoqueGrupo>;
    })}
  </div>;
}

export function EstoqueLista({ rows, referenceDate, onOpen }: StockListProps) {
  if (!rows.length) return <Empty>Nenhum item encontrado. Ajuste os filtros ou cadastre um novo item.</Empty>;
  return <ul className="divide-y divide-zinc-100">
    {rows.map((analysis) => {
      const { item } = analysis;
      return <li key={item.id} className="grid items-start gap-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.65fr)_minmax(0,1.45fr)_auto] lg:items-center lg:gap-5">
        <div className="min-w-0">
          <button type="button" className="text-left text-sm font-semibold hover:text-brand-800 hover:underline" onClick={() => onOpen(analysis)}>{item.description}</button>
          <p className="mt-1 text-xs text-zinc-600">{item.code}{item.erpCode && ` · ERP ${item.erpCode}`}</p>
        </div>
        <div className="rounded-lg bg-zinc-50 p-3 lg:bg-transparent lg:p-0">
          <p className="text-xs text-zinc-600">Saldo disponível</p>
          <p className="mt-1 text-sm font-semibold">{formatQty(item.stock, 4)} {item.unit}</p>
          <p className="mt-1 text-xs text-zinc-600">{formatCoverage(analysis.coverageDays)}{analysis.coverageDays !== null && ' de estoque'}{analysis.demandPartial && ' · cálculo parcial'}</p>
          {item.incoming > 0 && <p className="mt-1 text-xs font-medium text-[#785519]">{formatQty(item.incoming, 4)} {item.unit} em processo</p>}
          {item.referenceDate && item.referenceDate !== referenceDate && <p className="mt-1 text-xs text-zinc-600">Saldo de {formatDate(item.referenceDate)}</p>}
        </div>
        <div className="min-w-0">
          <Badge status={analysis.status} />
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-700">{analysis.reason}</p>
          {analysis.status !== 'pendente' && analysis.pending.length > 0 && <p className="mt-1 text-xs text-amber-800">Também há dados a revisar.</p>}
        </div>
        <button type="button" className={`${buttonClass} justify-self-start`} aria-label={`Ver análise de ${item.description}`} onClick={() => onOpen(analysis)}>Ver análise <ArrowRight size={14} /></button>
      </li>;
    })}
  </ul>;
}

export function EstoqueDiagnostico({ analysis, data }: { analysis: StockAnalysis; data: StockData }) {
  const { item, status, reason, pending, coverageDays, demandPartial, monthlyDemand, reorderPoint, targetStock, orderDate, suggestedQuantity } = analysis;
  const position = formatDate(item.referenceDate ?? data.referenceDate);
  const formatAmount = (value: number | null) => value === null ? 'Não informado' : `${formatQty(value, 4)} ${item.unit}`;
  const nextStep = pending.length > 0
    ? 'Revise as informações abaixo e confirme o saldo antes de planejar o pedido.'
    : status === 'critico' || status === 'repor'
      ? 'Confirme o saldo e o mínimo com a equipe para decidir quanto repor.'
      : 'Acompanhe o saldo na próxima atualização.';

  return <div className="space-y-5">
    <section className="rounded-xl border border-zinc-200 p-4">
      <Badge status={status} />
      <p className="mt-2 text-sm font-semibold">{reason}</p>
      <p className="mt-1 text-xs leading-relaxed text-zinc-600">{nextStep} Análise baseada no saldo de {position}.</p>
    </section>
    <dl className="grid grid-cols-2 gap-3 rounded-xl bg-zinc-50 p-4 text-xs sm:grid-cols-4">
      <div><dt>Saldo disponível</dt><dd className="mt-1 font-semibold">{formatAmount(item.stock)}</dd></div>
      <div><dt>Mínimo cadastrado</dt><dd className="mt-1 font-semibold">{formatAmount(item.minimumStock)}</dd></div>
      <div><dt>Quanto tempo dura</dt><dd className="mt-1 font-semibold">{formatCoverage(coverageDays)}{demandPartial && ' (parcial)'}</dd></div>
      <div><dt>Prazo para repor</dt><dd className="mt-1 font-semibold">{item.leadTimeDays === null ? 'Não informado' : `${formatQty(item.leadTimeDays)} dias`}</dd></div>
    </dl>
    {pending.length > 0 && <section className="rounded-xl bg-amber-50 p-4 text-amber-900">
      <h3 className="text-sm font-semibold">Dados para revisar</h3>
      <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">{pending.map((entry) => <li key={entry}>{entry}</li>)}</ul>
    </section>}
    <details className="rounded-xl border border-zinc-200 p-4">
      <summary className="text-sm font-semibold">Ver como o cálculo foi feito</summary>
      <dl className="mt-3 space-y-3 text-xs leading-relaxed text-zinc-600">
        <div><dt className="font-semibold">Consumo por mês</dt><dd>{formatAmount(monthlyDemand)}{demandPartial && ' (parcial)'} · {item.kind === 'acabado' ? (mediaDeVendas(data, item).source === 'historico' ? `Média dos últimos ${data.settings.salesMonths ?? 4} meses encerrados.` : mediaDeVendas(data, item).source === 'relatorio' ? 'Média de quatro meses do relatório.' : 'Histórico de vendas a conferir.') : 'Estimativa a partir dos produtos que usam este material.'}</dd></div>
        <div><dt className="font-semibold">Nível para começar a repor</dt><dd>{formatAmount(reorderPoint)} · Consumo durante o prazo de reposição e a antecedência extra, somado ao mínimo.</dd></div>
        <div><dt className="font-semibold">Meta de estoque</dt><dd>{formatAmount(targetStock)} · Nível de reposição mais o consumo para o período adicional configurado.</dd></div>
        <div><dt className="font-semibold">Quanto falta para a meta</dt><dd>{suggestedQuantity === null ? item.noReplenishment ? 'Reposição desativada.' : item.incoming > 0 || data.purchases?.some(p => p.itemId === item.id) ? 'Confira as compras em processo antes de emitir outro pedido.' : 'Disponível após revisar os dados.' : formatAmount(suggestedQuantity)}{suggestedQuantity != null && ' · A situação do item indica a urgência.'}</dd></div>
        {orderDate && <div><dt className="font-semibold">Previsão de atingir o nível de reposição</dt><dd>{formatDate(orderDate)} · Projeção feita a partir do saldo de {position}.</dd></div>}
      </dl>
      {data.settings.considerIncoming && <p className="mt-3 text-xs text-amber-800">A estimativa considera as entradas em processo sem data de chegada.</p>}
      {demandPartial && <p className="mt-3 text-xs text-amber-800">Os níveis calculados usam apenas o consumo identificado.</p>}
    </details>
    {analysis.consumers.length > 0 && <details className="rounded-xl border border-zinc-200 p-4">
      <summary className="text-sm font-semibold">Produtos que usam este material ({analysis.consumers.length})</summary>
      <ul className="mt-3 space-y-2 text-xs text-zinc-600">{analysis.consumers.map((consumer) => <li key={consumer.productId} className="flex justify-between gap-3">
        <span>{data.items.find((product) => product.id === consumer.productId)?.description}</span>
        <span className="shrink-0">{consumer.monthlyDemand === null ? 'Sem média' : `${formatAmount(consumer.monthlyDemand)}/mês`}</span>
      </li>)}</ul>
    </details>}
    <p className="text-xs leading-relaxed text-zinc-600">Origem do saldo: {item.source}{item.sourceRow ? ` · referência ${item.sourceRow}` : ''}. Parâmetros: {item.parameterSource ?? 'origem não informada'}.</p>
  </div>;
}
