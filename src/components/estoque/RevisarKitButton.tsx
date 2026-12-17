'use client';

import { ArrowRight } from 'lucide-react';
import { useKitDraft } from '@/contexts/KitDraftContext';
import { isRascunhoKit } from '@/lib/estoque/rascunho-kit';

export function RevisarKitButton({ rascunho }: { rascunho: unknown }) {
  const { revisarKit } = useKitDraft();
  if (!isRascunhoKit(rascunho)) return null;
  return <button
    type="button"
    className="inline-flex items-center gap-2 rounded-lg border border-[#e5c988] bg-[#fff4d9] px-3 py-2 text-xs font-semibold text-[#513814] hover:bg-[#f8e5b6]"
    onClick={() => revisarKit(rascunho)}
  >
    Revisar composição do kit <ArrowRight size={14} />
  </button>;
}
