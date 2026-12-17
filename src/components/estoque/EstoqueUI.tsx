'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Layers3, X } from 'lucide-react';
import { formatQty, STATUS } from '@/lib/estoque/calculos';
import type { StockStatus } from '@/lib/estoque/types';

export const inputClass = 'field-control w-full px-3 py-2.5 text-xs text-zinc-800 outline-none';
export const buttonClass = 'action-secondary';
export const primaryClass = 'action-primary';

export function Badge({ status }: { status: StockStatus }) {
  const s = STATUS[status];
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${s.className}`}><span className="mr-1.5">●</span>{s.label}</span>;
}

export function Modal({ title, description, children, onClose, wide = false }: { title: string; description?: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { dialog?.close(); document.body.style.overflow = previous; };
  }, []);
  return <dialog ref={ref} onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby="inventory-modal-title" className={`m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/50 ${wide ? 'max-w-3xl' : 'max-w-xl'}`}>
    <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-zinc-100 bg-white px-6 py-5">
      <div><h2 id="inventory-modal-title" className="text-lg font-semibold">{title}</h2>{description && <p className="mt-1 text-sm text-zinc-500">{description}</p>}</div>
      <button type="button" aria-label="Fechar janela" className="rounded-lg p-1.5 hover:bg-zinc-100" onClick={onClose}><X size={20} /></button>
    </div><div className="p-6">{children}</div>
  </dialog>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <label className="block space-y-1.5 text-xs font-medium text-zinc-600"><span>{label}</span>{children}{hint && <span className="block text-[11px] font-normal leading-relaxed text-zinc-400">{hint}</span>}</label>;
}

export function Empty({ children }: { children: ReactNode }) { return <div className="px-6 py-16 text-center text-sm text-zinc-500">{children}</div>; }

export function Pagination({ page, pages, total, onChange }: {
  page: number;
  pages: number;
  total: number;
  onChange: (page: number) => void;
}) {
  return <div className="flex items-center justify-between gap-3 px-5 py-4 text-xs text-zinc-500">
    <span>{formatQty(total)} {total === 1 ? 'registro' : 'registros'} · Página {page} de {pages}</span>
    <div className="flex gap-2">
      <button type="button" aria-label="Página anterior" className="rounded-lg border border-zinc-200 p-2 disabled:opacity-30" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={15} /></button>
      <button type="button" aria-label="Próxima página" className="rounded-lg border border-zinc-200 p-2 disabled:opacity-30" disabled={page >= pages} onClick={() => onChange(page + 1)}><ChevronRight size={15} /></button>
    </div>
  </div>;
}

export function EstoqueGrupo<T>({ name, rows, initiallyOpen, counter, children }: {
  name: string;
  rows: T[];
  initiallyOpen: boolean;
  counter: ReactNode;
  children: (visibleRows: T[]) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(initiallyOpen);
  const [page, setPage] = useState(1);
  const pageSize = 12;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pages);

  return <details open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}
    className="group rounded-xl border border-zinc-200">
    <summary className="flex flex-wrap items-center gap-3 rounded-xl bg-zinc-50 px-4 py-3.5 hover:bg-brand-50/60">
      <span className="flex min-w-0 flex-1 basis-44 items-center gap-3">
        <Layers3 size={17} className="shrink-0 text-brand-700" aria-hidden="true" />
        <span className="min-w-0 break-words text-sm font-semibold">{name}</span>
      </span>
      {counter}
      <ChevronRight size={16} className="shrink-0 text-zinc-500 transition-transform group-open:rotate-90" aria-hidden="true" />
    </summary>
    {expanded && <div className="border-t border-zinc-200">
      {children(rows.slice((currentPage - 1) * pageSize, currentPage * pageSize))}
      {pages > 1 && <Pagination page={currentPage} pages={pages} total={rows.length} onChange={setPage} />}
    </div>}
  </details>;
}

export function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Texto iniciado por operadores não pode virar fórmula ao abrir o CSV no Excel.
export function csvCell(value: string | number | null) {
  let text = value == null ? '' : typeof value === 'number' ? String(value).replace('.', ',') : value;
  if (typeof value === 'string' && /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
