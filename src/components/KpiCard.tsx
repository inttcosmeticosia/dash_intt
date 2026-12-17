import { cn, formatCurrency, formatNumber, formatPercent } from '@/lib/utils';

type KpiCardProps = {
  label: string;
  value: string;
  subtitle?: string;
  trend?: number | null;
  className?: string;
};

export function KpiCard({ label, value, subtitle, trend, className }: KpiCardProps) {
  const trendUp = trend != null && trend > 0;
  const trendDown = trend != null && trend < 0;

  return (
    <div className={cn('surface metric-card', className)}>
      <p className="metric-label">{label}</p>
      <p className={cn('metric-value break-words text-zinc-900', value.length > 18 && 'metric-value--text')}>{value}</p>
      <div className="metric-detail flex flex-wrap items-center gap-2">
        {trend != null && (
          <span
            className={cn(
              'text-xs font-medium',
              trendUp && 'text-emerald-600',
              trendDown && 'text-red-500',
              !trendUp && !trendDown && 'text-zinc-400'
            )}
          >
            {formatPercent(trend)} vs período anterior
          </span>
        )}
        {subtitle && <span className="text-xs text-zinc-400">{subtitle}</span>}
      </div>
    </div>
  );
}

export function KpiCardCurrency({
  label,
  value,
  trend,
  subtitle,
}: {
  label: string;
  value: number;
  trend?: number | null;
  subtitle?: string;
}) {
  return <KpiCard label={label} value={formatCurrency(value)} trend={trend} subtitle={subtitle} />;
}

export function KpiCardNumber({ label, value, subtitle }: { label: string; value: number; subtitle?: string }) {
  return <KpiCard label={label} value={formatNumber(value)} subtitle={subtitle} />;
}
