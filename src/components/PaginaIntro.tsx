import Link from 'next/link';
import { ArrowUpRight, Info } from 'lucide-react';

type Relacionada = { href: string; label: string };

/** Caixa curta no topo da página dizendo, em linguagem simples, o que aparece ali e o que NÃO aparece. */
export function PaginaIntro({ children, veja }: { children: React.ReactNode; veja?: Relacionada[] }) {
  return (
    <div className="flex gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs leading-5 text-zinc-700 sm:px-5">
      <span className="grid size-7 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700"><Info aria-hidden="true" size={15} /></span>
      <div className="min-w-0 space-y-2">
        <p>{children}</p>
        {veja && veja.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {veja.map((v) => (
              <Link key={v.href} href={v.href} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                {v.label}<ArrowUpRight aria-hidden="true" size={13} />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
