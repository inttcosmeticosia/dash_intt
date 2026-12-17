import type { ReactNode } from 'react';
import { Download, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Cartão com cabeçalho (título, descrição e ações à direita). */
export function Painel({
  titulo,
  descricao,
  acoes,
  children,
  className,
  semPadding,
}: {
  titulo?: ReactNode;
  descricao?: ReactNode;
  acoes?: ReactNode;
  children: ReactNode;
  className?: string;
  semPadding?: boolean;
}) {
  return (
    <section className={cn('surface overflow-hidden', className)}>
      {(titulo || acoes) && (
        <header className="surface-heading flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {titulo && <h3 className="surface-title">{titulo}</h3>}
            {descricao && <p className="surface-description">{descricao}</p>}
          </div>
          {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
        </header>
      )}
      <div className={semPadding ? '' : 'p-5 sm:p-6'}>{children}</div>
    </section>
  );
}

export function CampoBusca({
  valor,
  onChange,
  placeholder,
  className,
}: {
  valor: string;
  onChange: (v: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={cn('relative min-w-0 flex-1 basis-48', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
      <input
        type="search"
        aria-label={placeholder}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="field-control w-full py-2 pl-9 pr-3 text-xs placeholder:text-zinc-500 focus:outline-none"
      />
    </div>
  );
}

/** Abas em "pílula" (segmented control). */
export function Abas<T extends string>({
  valor,
  onChange,
  opcoes,
}: {
  valor: T;
  onChange: (v: T) => void;
  opcoes: { valor: T; label: ReactNode; contagem?: number }[];
}) {
  return (
    <div className="segmented-tabs text-xs" role="group" aria-label="Filtrar registros">
      {opcoes.map((o) => (
        <button
          key={o.valor}
          type="button"
          onClick={() => onChange(o.valor)}
          aria-pressed={valor === o.valor}
          className={cn(
            'flex-1 whitespace-nowrap rounded-md px-3 py-1.5 font-medium transition-colors sm:flex-none',
            valor === o.valor ? 'bg-white text-brand-800 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'
          )}
        >
          {o.label}
          {o.contagem != null && <span className="ml-1 text-zinc-400">{o.contagem}</span>}
        </button>
      ))}
    </div>
  );
}

export function BotaoCsv({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="action-secondary"
    >
      <Download className="h-4 w-4" />
      Exportar CSV
    </button>
  );
}
