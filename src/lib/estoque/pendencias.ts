import { resolveComponent } from './calculos';
import type { StockData } from './types';

export function pendenciasEstoque(data: StockData) {
  const kitIds = new Set(data.kits.map(k => k.id));
  const erps = new Set(data.items.map(i => i.erpCode));
  const porId = new Map(data.items.map(i => [i.id, i]));
  const semSaldo = new Map<string, { code: string; erpCode: string; description: string; kits: string[] }>();
  for (const kit of data.kits) {
    for (const part of kit.components) {
      if (kitIds.has(part.erpCode) || resolveComponent(part, data.items)) continue;
      const id = part.erpCode || part.code;
      const record = semSaldo.get(id) ?? { code: part.code, erpCode: part.erpCode, description: part.description, kits: [] };
      if (!record.kits.includes(kit.id)) record.kits.push(kit.id);
      semSaldo.set(id, record);
    }
  }
  for (const item of data.parametersWithoutBalance ?? []) {
    if (!erps.has(item.erpCode) && !semSaldo.has(item.erpCode)) semSaldo.set(item.erpCode, { code: item.code, erpCode: item.erpCode, description: item.description, kits: [] });
  }
  const vinculos = data.kits.filter(k => !k.productId || k.linkSource === 'nome_exato_normalizado').map(k => ({
    kit: k, produto: k.productId ? porId.get(k.productId) : undefined,
  }));
  const prazos = data.items.filter(i => i.leadTimeDays == null && !i.noReplenishment);
  const pedidosPorItem = new Map<string, number>();
  for (const p of data.purchases ?? []) pedidosPorItem.set(p.itemId, (pedidosPorItem.get(p.itemId) ?? 0) + p.quantity);
  const semDetalhePedido = data.items.filter(i => i.incoming > 0 && (Math.abs(i.incoming - (pedidosPorItem.get(i.id) ?? 0)) > 0.001 || data.purchases?.some(p => p.itemId === i.id && (!p.expectedDate || !p.supplier))));
  return { semSaldo: [...semSaldo.values()], vinculos, prazos, semDetalhePedido };
}
