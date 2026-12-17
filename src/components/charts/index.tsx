'use client';

import { useId, useState, type ReactNode } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatNumber } from '@/lib/utils';

// Paleta categórica da marca. Cor segue a entidade em todos os gráficos.
export const SERIES = {
  novos: '#82181c', // bordô
  ativos: '#a7815c', // bronze
  transferidos: '#18745b', // verde
  extra: '#547bb9', // azul
} as const;

type ChartData = Record<string, string | number>;
type ValueFormat = 'currency' | 'number';

function formatChartValue(value: number, format: ValueFormat) {
  if (format === 'currency') {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  }
  return formatNumber(value);
}

type ChartTooltipProps = {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
  valueFormat: ValueFormat;
};

function ChartTooltip({ active, payload, label, valueFormat }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;

  return (
    <div className="surface px-4 py-3 !shadow-lg">
      <p className="mb-1 text-xs font-medium text-zinc-500">{label}</p>
      {payload.map((entry) => (
        <p key={entry.name} className="flex items-center gap-1.5 text-sm font-semibold text-zinc-800">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: entry.color }} />
          {entry.name}: {formatChartValue(Number(entry.value ?? 0), valueFormat)}
        </p>
      ))}
    </div>
  );
}

function ChartCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="surface p-5 sm:p-6">
      <div className="mb-6">
        <h3 className="surface-title">{title}</h3>
        {description && (
          <p className="surface-description">{description}</p>
        )}
      </div>
      {children}
    </div>
  );
}

function EmptyChart({ title, description }: { title: string; description?: string }) {
  return (
    <ChartCard title={title} description={description}>
      <div className="flex h-[280px] items-center justify-center text-sm text-zinc-400">
        Sem dados para exibir no período selecionado
      </div>
    </ChartCard>
  );
}

/** Quantos ticks pular no eixo X para ~6–8 labels legíveis. */
function xTickSkip(count: number) {
  if (count <= 8) return 0;
  if (count <= 14) return 1;
  if (count <= 21) return 2;
  if (count <= 35) return 4;
  return Math.max(5, Math.ceil(count / 7) - 1);
}

export function LineChartCard({
  title,
  description,
  data,
  xKey,
  lines,
  valueFormat = 'number',
}: {
  title: string;
  description?: string;
  data: ChartData[];
  xKey: string;
  lines: { key: string; color: string; name: string; area?: boolean }[];
  valueFormat?: ValueFormat;
}) {
  const chartId = useId();
  if (!data.length) return <EmptyChart title={title} description={description} />;

  return (
    <figure className="surface overflow-hidden" aria-labelledby={chartId}>
      <figcaption className="flex flex-wrap items-start justify-between gap-x-7 gap-y-3 px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
        <div className="min-w-0">
          <h3 id={chartId} className="surface-title">{title}</h3>
          {description && <p className="surface-description">{description}</p>}
        </div>
        <ul aria-label="Séries do gráfico" className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-medium text-zinc-700">
          {lines.map((line) => (
            <li key={line.key} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`w-5 border-t-[3px] ${line.area ? 'border-dashed' : 'rounded-full'}`}
                style={{ borderColor: line.color }}
              />
              {line.name}
            </li>
          ))}
        </ul>
      </figcaption>
      <div className="mx-3 mb-4 h-[218px] rounded-xl border border-zinc-100 bg-linear-to-b from-zinc-50/80 to-white pt-3 pr-1 sm:mx-5 sm:mb-5 sm:h-[294px] sm:pr-3">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 4 }}>
            <defs>
              {lines.filter((line) => line.area).map((line) => (
                <linearGradient key={line.key} id={`${chartId}-${line.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={line.color} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={line.color} stopOpacity={0.03} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke="#e9e3df" strokeDasharray="3 4" vertical={false} />
            <XAxis
              dataKey={xKey}
              tick={{ fontSize: 11, fill: '#625a5e' }}
              tickLine={false}
              axisLine={{ stroke: '#ded7d3' }}
              interval="equidistantPreserveStart"
              minTickGap={40}
              tickMargin={10}
              padding={{ left: 10, right: 8 }}
            />
            <YAxis
              tick={{ fontSize: 11, fill: '#625a5e' }}
              tickLine={false}
              axisLine={false}
              tickFormatter={formatNumber}
              domain={[0, 'auto']}
              tickCount={5}
              width={36}
              allowDecimals={false}
            />
            <Tooltip
              content={<ChartTooltip valueFormat={valueFormat} />}
              cursor={{ stroke: '#b1a19a', strokeDasharray: '3 4' }}
            />
            {lines.map((line) => {
              const series = {
                type: 'monotone' as const,
                dataKey: line.key,
                stroke: line.color,
                name: line.name,
                strokeWidth: line.area ? 2 : 3,
                dot: data.length === 1 ? { r: 4, strokeWidth: 0, fill: line.color } : false as const,
                activeDot: { r: 5, fill: line.color, stroke: '#fff', strokeWidth: 2 },
                isAnimationActive: false,
              };
              return line.area ? (
                <Area
                  key={line.key}
                  {...series}
                  baseValue={0}
                  fill={`url(#${chartId}-${line.key})`}
                  fillOpacity={1}
                  strokeDasharray="5 5"
                />
              ) : <Line key={line.key} {...series} />;
            })}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export function BarChartCard({
  title,
  description,
  data,
  xKey,
  bars,
  valueFormat = 'number',
  layout = 'vertical',
  yWidth = 110,
}: {
  title: string;
  description?: string;
  data: ChartData[];
  xKey: string;
  bars: { key: string; color: string; name: string }[];
  valueFormat?: ValueFormat;
  layout?: 'vertical' | 'horizontal';
  yWidth?: number;
}) {
  if (!data.length) return <EmptyChart title={title} description={description} />;

  const isHorizontal = layout === 'horizontal';
  // Série única na horizontal vira "ranking": barra fina com trilho, valor na
  // ponta, sem grid/eixo X (o label direto substitui a leitura pelo eixo).
  const isRanking = isHorizontal && bars.length === 1;
  const truncate = (v: unknown) => {
    const s = String(v);
    return s.length > 16 ? `${s.slice(0, 15)}…` : s;
  };

  const tickSkip = xTickSkip(data.length);
  const rotateLabels = !isHorizontal && data.length > 10 && tickSkip <= 1;

  return (
    <ChartCard title={title} description={description}>
      <ResponsiveContainer width="100%" height={isHorizontal ? Math.max(220, data.length * (isRanking ? 40 : 34)) : 300}>
        <BarChart
          data={data}
          layout={isHorizontal ? 'vertical' : 'horizontal'}
          margin={{ top: 8, right: isRanking ? 36 : 16, left: 8, bottom: rotateLabels ? 12 : 8 }}
        >
          {!isRanking && (
            <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" horizontal={!isHorizontal} vertical={isHorizontal} />
          )}
          {isHorizontal ? (
            <>
              <XAxis
                type="number"
                hide={isRanking}
                tick={{ fontSize: 11, fill: '#71717a' }}
                tickLine={false}
                axisLine={{ stroke: '#e4e4e7' }}
                tickFormatter={formatNumber}
                allowDecimals={false}
              />
              <YAxis
                type="category"
                dataKey={xKey}
                width={yWidth}
                tick={{ fontSize: 11, fill: '#71717a' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={truncate}
              />
            </>
          ) : (
            <>
              <XAxis
                dataKey={xKey}
                tick={{ fontSize: 11, fill: '#71717a' }}
                tickLine={false}
                axisLine={{ stroke: '#e4e4e7' }}
                interval={tickSkip}
                minTickGap={32}
                angle={rotateLabels ? -35 : 0}
                textAnchor={rotateLabels ? 'end' : 'middle'}
                height={rotateLabels ? 52 : 30}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#71717a' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={formatNumber}
                width={48}
                allowDecimals={false}
              />
            </>
          )}
          <Tooltip content={<ChartTooltip valueFormat={valueFormat} />} cursor={{ fill: 'rgba(130, 24, 28, 0.06)' }} />
          {bars.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {bars.map((b) => (
            <Bar
              key={b.key}
              dataKey={b.key}
              name={b.name}
              fill={b.color}
              radius={isHorizontal ? (isRanking ? [0, 9, 9, 0] : [0, 4, 4, 0]) : [4, 4, 0, 0]}
              maxBarSize={isRanking ? 18 : 32}
              background={isRanking ? { fill: 'rgba(0, 0, 0, 0.04)', radius: 9 } : undefined}
            >
              {isRanking && (
                <LabelList dataKey={b.key} position="right" style={{ fontSize: 11, fill: '#71717a' }} />
              )}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function DataTable({
  title,
  columns,
  rows,
  pageSize,
  actions,
  bare = false,
}: {
  /** bare: sem cartão nem cabeçalho (para usar dentro de um Painel) */
  bare?: boolean;
  title: string;
  columns: { key: string; label: string; format?: (v: unknown, row: Record<string, unknown>) => ReactNode }[];
  rows: Record<string, unknown>[];
  pageSize?: number;
  actions?: ReactNode;
}) {
  const [page, setPage] = useState(0);

  const totalPages = pageSize ? Math.max(1, Math.ceil(rows.length / pageSize)) : 1;
  const currentPage = Math.min(page, totalPages - 1);
  const visible = pageSize ? rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize) : rows;
  const inicio = rows.length === 0 ? 0 : currentPage * (pageSize ?? rows.length) + 1;
  const fim = pageSize ? Math.min((currentPage + 1) * pageSize, rows.length) : rows.length;

  return (
    <div className={bare ? '' : 'surface overflow-hidden'}>
      {!bare && (
        <div className="surface-heading flex flex-wrap items-center justify-between gap-3">
          <h3 className="surface-title">{title}</h3>
          {actions}
        </div>
      )}
      <div className="overflow-x-auto" role="region" aria-label={title} tabIndex={0}>
        <table className="report-table w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-100 bg-zinc-50/80 text-left text-[11px] uppercase tracking-wide text-zinc-500">
              {columns.map((c) => (
                <th key={c.key} scope="col" className="whitespace-nowrap px-4 py-2.5 font-semibold first:pl-5">{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr><td colSpan={columns.length} className="px-5 py-8 text-center text-zinc-400">Sem dados</td></tr>
            ) : (
              visible.map((row, i) => (
                <tr key={i} className="border-b border-zinc-100 align-top transition-colors last:border-0 hover:bg-zinc-50/80">
                  {columns.map((c) => (
                    <td key={c.key} className="px-4 py-3 text-zinc-700 first:pl-5">
                      {c.format ? c.format(row[c.key], row) : String(row[c.key] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {pageSize && rows.length > pageSize && (
        <div className="flex items-center justify-between border-t border-zinc-100 px-5 py-3 text-sm">
          <span className="text-xs text-zinc-500">
            {inicio}–{fim} de {rows.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(Math.max(0, currentPage - 1))}
              disabled={currentPage === 0}
              className="action-secondary !min-h-8 !px-3 !py-1 disabled:opacity-40"
            >
              Anterior
            </button>
            <span className="text-xs text-zinc-500">
              {currentPage + 1}/{totalPages}
            </span>
            <button
              onClick={() => setPage(Math.min(totalPages - 1, currentPage + 1))}
              disabled={currentPage >= totalPages - 1}
              className="action-secondary !min-h-8 !px-3 !py-1 disabled:opacity-40"
            >
              Próxima
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
