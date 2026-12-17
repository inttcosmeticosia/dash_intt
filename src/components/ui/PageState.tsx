import { Loader2 } from 'lucide-react';

export function LoadingState({ description = 'Carregando os dados da sua operação…' }: { description?: string }) {
  return <div role="status" aria-live="polite" className="space-y-5"><div className="flex items-center gap-2 text-xs text-zinc-500"><Loader2 size={15} className="animate-spin text-brand-600"/>{description}</div><div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0,1,2,3].map((i)=><div key={i} className="surface p-6"><div className="h-3 w-24 animate-pulse rounded bg-zinc-100"/><div className="mt-5 h-8 w-20 animate-pulse rounded bg-zinc-100"/><div className="mt-4 h-2.5 w-32 animate-pulse rounded bg-zinc-100"/></div>)}</div><div aria-hidden="true" className="surface flex min-h-64 items-end gap-4 p-6">{[40,65,50,90,70,100,60,75,45,80].map((h,i)=><div key={i} className="flex-1 animate-pulse rounded-t-lg bg-zinc-100" style={{height:h*1.5}}/>)}</div></div>;
}
