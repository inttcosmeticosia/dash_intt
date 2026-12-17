import { cn, formatNumber } from '@/lib/utils';

/** Ranking simples em lista: nome, barra proporcional e número. Mais legível que gráfico para top-N. */
export function RankingLista({
  itens,
  cor = 'bg-brand-500',
  vazio = 'Sem dados no período',
  limite = 8,
  onSelecionar,
  selecionado,
}: {
  itens: { nome: string; total: number; detalhe?: string }[];
  cor?: string;
  vazio?: string;
  limite?: number;
  onSelecionar?: (nome: string) => void;
  selecionado?: string;
}) {
  if (!itens.length) return <p className="py-6 text-center text-sm text-zinc-400">{vazio}</p>;
  const soma = itens.reduce((s, i) => s + i.total, 0);
  const visiveis = itens.slice(0, limite);
  const resto = itens.slice(limite).reduce((s, i) => s + i.total, 0);

  return (
    <ol className="space-y-2.5">
      {visiveis.map((i, idx) => {
        const ativo = selecionado === i.nome;
        const proporcao = soma > 0 ? (i.total / soma) * 100 : 0;
        const conteudo = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className={cn('flex min-w-0 items-baseline gap-2 font-medium', ativo ? 'text-brand-700' : 'text-zinc-800')}>
                <span aria-hidden="true" className="min-w-4 text-right text-[11px] tabular-nums text-zinc-500">{idx + 1}</span>
                <span className="truncate" title={i.nome}>{i.nome}</span>
                {i.detalhe && <span className="ml-1.5 text-xs text-zinc-400">{i.detalhe}</span>}
              </span>
              <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                <b className="font-semibold text-zinc-900">{formatNumber(i.total)}</b>
                <span className="min-w-8 text-right text-xs text-zinc-600">{Math.round(proporcao)}%</span>
              </span>
            </div>
            <div aria-hidden="true" className="ml-6 mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100">
              <div className={cn('h-full rounded-full', cor)} style={{ width: `${proporcao}%` }} />
            </div>
          </>
        );
        return (
          <li key={i.nome}>
            {onSelecionar ? (
              <button
                type="button"
                onClick={() => onSelecionar(ativo ? '' : i.nome)}
                aria-pressed={ativo}
                aria-label={`${i.nome}, ${formatNumber(i.total)} registros, ${Math.round(proporcao)}%`}
                className={cn('block w-full rounded-lg px-2 py-1.5 text-left transition-colors', ativo ? 'bg-brand-50' : 'hover:bg-zinc-50')}
                title={ativo ? 'Limpar filtro' : 'Filtrar a lista por este item'}
              >
                {conteudo}
              </button>
            ) : (
              <div className="px-2 py-1.5">{conteudo}</div>
            )}
          </li>
        );
      })}
      {resto > 0 && (
        <li className="pl-6 text-xs text-zinc-400">
          + {itens.length - limite} outros ({resto})
        </li>
      )}
    </ol>
  );
}
