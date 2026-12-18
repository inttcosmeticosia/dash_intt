import type { KitComponent, StockData } from './types';

function assinatura(parts: KitComponent[]) {
  return JSON.stringify(parts.map(p => [p.erpCode, p.code, p.description, p.quantity]));
}

/** Aplica o reparo da fonte apenas quando o cadastro do navegador ainda tem a composição antiga. */
export function aplicarCorrecoesIniciais(saved: StockData, initial: StockData): StockData {
  const corrections = initial.initialKitCorrections;
  if (!corrections?.length) return saved;
  const byKit = new Map(corrections.map(c => [c.kitId, c.before]));
  const originals = new Map(initial.kits.map(k => [k.id, k]));
  let changed = false;
  const kits = saved.kits.map(k => {
    const before = byKit.get(k.id);
    const corrected = originals.get(k.id);
    if (!before || !corrected || assinatura(k.components) !== assinatura(before)
      || assinatura(k.components) === assinatura(corrected.components)) return k;
    changed = true;
    return { ...k, components: corrected.components };
  });
  return changed ? { ...saved, kits, updatedAt: new Date().toISOString() } : saved;
}
