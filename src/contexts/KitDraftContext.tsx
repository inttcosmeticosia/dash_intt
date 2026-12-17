'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { RascunhoKit } from '@/lib/estoque/rascunho-kit';

const KitDraftContext = createContext<{
  kitEmRevisao: RascunhoKit | null;
  revisarKit: (kit: RascunhoKit) => void;
  fecharRevisao: () => void;
} | null>(null);

export function KitDraftProvider({ children }: { children: ReactNode }) {
  const [kitEmRevisao, setKitEmRevisao] = useState<RascunhoKit | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  function revisarKit(kit: RascunhoKit) {
    setKitEmRevisao(kit);
    if (pathname !== '/dashboard/estoque') router.push('/dashboard/estoque');
  }

  return <KitDraftContext.Provider value={{ kitEmRevisao, revisarKit, fecharRevisao: () => setKitEmRevisao(null) }}>
    {children}
  </KitDraftContext.Provider>;
}

export function useKitDraft() {
  const context = useContext(KitDraftContext);
  if (!context) throw new Error('A revisão de kits exige o contexto do dashboard.');
  return context;
}
