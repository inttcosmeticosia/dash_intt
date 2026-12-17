import type { ReactNode } from 'react';
import { cn, formatPercent } from '@/lib/utils';

export type Stat = {
  label: string;
  valor: ReactNode;
  detalhe?: ReactNode;
  /** variação % vs período anterior */
  trend?: number | null;
  tom?: 'normal' | 'alerta' | 'marca';
};

/** Indicadores com a mesma hierarquia visual em todos os relatórios. */
export function StatStrip({ itens, className }: { itens: Stat[]; className?: string }) {
  const cols: Record<number, string> = {
    2: 'grid-cols-2',
    3: 'grid-cols-2 sm:grid-cols-3',
    4: 'grid-cols-2 lg:grid-cols-4',
    5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
  };
  return (
    <div
      className={cn(
        'report-metrics grid gap-3 sm:gap-4',
        cols[itens.length] ?? 'sm:grid-cols-2 lg:grid-cols-4',
        className
      )}
    >
      {itens.map((i) => (
        <div key={i.label} className="surface metric-card">
          <p className="metric-label">{i.label}</p>
          <p
            className={cn(
              'metric-value break-words',
              typeof i.valor === 'string' && i.valor.length > 16 && 'metric-value--text',
              i.tom === 'alerta' ? 'text-red-600' : i.tom === 'marca' ? 'text-brand-600' : 'text-zinc-900'
            )}
          >
            {i.valor}
          </p>
          <div className="metric-detail flex flex-wrap items-center gap-x-2">
            {i.trend != null && (
              <span className={cn('font-medium', i.trend > 0 ? 'text-emerald-600' : i.trend < 0 ? 'text-red-500' : '')}>
                {formatPercent(i.trend)}
              </span>
            )}
            {i.detalhe && <span className="min-w-0 break-words">{i.detalhe}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
