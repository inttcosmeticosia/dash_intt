import type { KitAnalysis, KitComponent, StockAnalysis, StockData, StockItem, StockKit, StockStatus } from './types';

export const STATUS: Record<StockStatus, { label: string; className: string; color: string; order: number }> = {
  critico: { label: 'Crítico', className: 'bg-red-50 text-red-700 ring-red-200', color: '#dc2626', order: 0 },
  repor: { label: 'Repor agora', className: 'bg-amber-50 text-amber-800 ring-amber-200', color: '#d97706', order: 1 },
  pendente: { label: 'Dados pendentes', className: 'bg-zinc-100 text-zinc-600 ring-zinc-200', color: '#a1a1aa', order: 2 },
  saudavel: { label: 'Em equilíbrio', className: 'bg-emerald-50 text-emerald-700 ring-emerald-200', color: '#059669', order: 3 },
  excesso: { label: 'Acima do máximo', className: 'bg-blue-50 text-blue-700 ring-blue-200', color: '#2563eb', order: 4 },
  sem_consumo: { label: 'Sem consumo', className: 'bg-slate-100 text-slate-600 ring-slate-200', color: '#64748b', order: 5 },
  sem_reposicao: { label: 'Sem reposição', className: 'bg-zinc-100 text-zinc-600 ring-zinc-200', color: '#a1a1aa', order: 6 },
};

export const normalizeCode = (value: string) => value.toUpperCase().replace(/\s+/g, '');
export const normalizeText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const formatQty = (value: number | null, maximumFractionDigits = 2) => value == null ? '—' : value.toLocaleString('pt-BR', { maximumFractionDigits });
export const formatDate = (value: string | null) => value ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(new Date(`${value.slice(0, 10)}T12:00:00Z`)) : '—';
export const formatCoverage = (days: number | null) => {
  if (days === null) return 'Sem estimativa';
  if (days > 0 && days < 1) return 'Menos de 1 dia';
  const fullDays = Math.floor(days);
  return fullDays === 1 ? '1 dia' : `${formatQty(fullDays, 0)} dias`;
};

/** A posição mensal do ERP já contém a média de quatro meses. Se houver histórico,
 * ele permite recalcular a média sobre meses encerrados sem confundir ausência com zero. */
export function mediaDeVendas(data: StockData, item: StockItem): { value: number | null; source: 'historico' | 'relatorio' | 'pendente'; months: string[] } {
  const count = data.settings.salesMonths ?? 4;
  const date = new Date(`${data.salesReferenceDate ?? data.referenceDate}T12:00:00Z`);
  const months = Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - count + index, 1)).toISOString().slice(0, 7),
  );
  const values = months.map((month) => item.salesByMonth?.[month]);
  if (values.every((value): value is number => value !== undefined)) {
    return { value: values.reduce((sum, value) => sum + value, 0) / count, source: 'historico', months };
  }
  if (count === 4 && item.monthlyAverage != null && (!data.salesReferenceDate || data.salesReferenceDate.slice(0, 7) === (item.referenceDate ?? data.referenceDate).slice(0, 7))) return { value: item.monthlyAverage, source: 'relatorio', months: [] };
  return { value: null, source: 'pendente', months };
}

/** O código interno do ERP tem prioridade. Auxiliares iguais nunca somam estoques. */
export function resolveComponent(component: KitComponent, items: StockItem[]): StockItem | null {
  if (component.erpCode) {
    const exact = items.filter((item) => item.erpCode === component.erpCode);
    const inputs = exact.filter((item) => item.kind === 'insumo');
    if (inputs.length === 1) return inputs[0];
    if (exact.length === 1) return exact[0];
    return null;
  }
  const raw = items.filter((item) => item.code.trim().toUpperCase() === component.code.trim().toUpperCase());
  if (raw.length === 1) return raw[0];
  const normalized = items.filter((item) => normalizeCode(item.code) === normalizeCode(component.code));
  return normalized.length === 1 ? normalized[0] : null;
}

export function analyzeKits(data: StockData): Map<string, KitAnalysis> {
  const byId = new Map(data.kits.map((kit) => [kit.id, kit]));
  const itemMap = new Map(data.items.map((item) => [item.id, item]));
  const result = new Map<string, KitAnalysis>();
  const cache = new Map<string, KitAnalysis>();
  function expand(kit: StockKit, path: Set<string>): KitAnalysis {
    if (path.has(kit.id)) return { kit, leaves: [], issues: ['Composição circular detectada.'], capacity: null };
    if (path.size >= 64) return { kit, leaves: [], issues: ['Composição excede o limite de 64 níveis.'], capacity: null };
    const cached = cache.get(kit.id);
    if (cached) return cached;
    const nextPath = new Set(path).add(kit.id);
    const quantities = new Map<string, number>();
    const issues: string[] = [];
    if (!kit.components.length) issues.push('Kit sem componentes.');
    for (const part of kit.components) {
      if (!Number.isFinite(part.quantity) || part.quantity <= 0) { issues.push(`Quantidade inválida: ${part.code}.`); continue; }
      const child = part.erpCode ? byId.get(part.erpCode) : undefined;
      if (child && child.id !== kit.id) {
        const expanded = expand(child, nextPath);
        issues.push(...expanded.issues);
        for (const leaf of expanded.leaves) quantities.set(leaf.itemId, (quantities.get(leaf.itemId) ?? 0) + leaf.quantity * part.quantity);
      } else if (child?.id === kit.id) {
        issues.push('Kit contém a si mesmo.');
      } else {
        const item = resolveComponent(part, data.items);
        if (!item) {
          const code = part.code || part.erpCode;
          issues.push(`Saldo não identificado para ${part.description || code}${part.description && code ? ` (${code})` : ''}.`);
          continue;
        }
        quantities.set(item.id, (quantities.get(item.id) ?? 0) + part.quantity);
      }
    }
    if ([...quantities.values()].some((q) => !Number.isFinite(q) || q <= 0)) issues.push('Quantidade acumulada fora do limite numérico.');
    const leaves = [...quantities].filter(([, q]) => Number.isFinite(q) && q > 0).map(([itemId, quantity]) => ({ itemId, quantity }));
    const capacity = !issues.length && leaves.length
      ? Math.min(...leaves.map((part) => {
          const stock = Math.max(0, itemMap.get(part.itemId)!.stock);
          const ratio = stock / part.quantity;
          const nearest = Math.round(ratio);
          return Number.isSafeInteger(nearest) && kitShortage(nearest * part.quantity, stock) === 0
            ? nearest
            : Math.min(Number.MAX_SAFE_INTEGER, Math.floor(ratio));
        }))
      : null;
    const analysis = { kit, leaves, issues: [...new Set(issues)], capacity };
    cache.set(kit.id, analysis);
    return analysis;
  }
  for (const kit of data.kits) result.set(kit.id, expand(kit, new Set()));
  return result;
}

function kitShortage(required: number, stock: number): number {
  const difference = required - stock;
  const tolerance = Number.EPSILON * 8 * Math.max(Math.abs(required), Math.abs(stock));
  return difference > tolerance ? difference : 0;
}

export function planKit(analysis: KitAnalysis, items: ReadonlyMap<string, StockItem>, lot: number) {
  const materials = analysis.leaves.flatMap(({ itemId, quantity }) => {
    const item = items.get(itemId);
    if (!item) return [];
    return [{
      item,
      quantity,
      required: quantity * lot,
      shortage: kitShortage(quantity * lot, item.stock),
    }];
  });
  return { materials, shortages: materials.filter(({ shortage }) => shortage > 0) };
}

export function analyzeStock(data: StockData): { items: StockAnalysis[]; kits: Map<string, KitAnalysis>; issues: string[] } {
  const kits = analyzeKits(data);
  const itemsById = new Map(data.items.map((item) => [item.id, item]));
  const consumers = new Map<string, Map<string, Omit<StockAnalysis['consumers'][number], 'productId'>>>();
  const averages = new Map(data.items.filter((item) => item.kind === 'acabado').map((item) => [item.id, mediaDeVendas(data, item).value]));
  const partial = new Set<string>();
  const linkedProducts = new Map<string, StockKit[]>();
  const issues: string[] = [];
  const abertos = new Set((data.purchases ?? []).map(p => p.itemId));
  for (const kit of data.kits) if (kit.productId) linkedProducts.set(kit.productId, [...(linkedProducts.get(kit.productId) ?? []), kit]);
  for (const [productId, productKits] of linkedProducts) {
    const product = itemsById.get(productId);
    if (!product || product.kind !== 'acabado' || product.noReplenishment) continue;
    if (productKits.length > 1) {
      issues.push(`Mais de uma estrutura para ${product.code}; consumo não calculado.`);
      for (const kit of productKits) for (const leaf of kits.get(kit.id)!.leaves) partial.add(leaf.itemId);
      continue;
    }
    const structure = kits.get(productKits[0].id)!;
    const averageSales = averages.get(productId) ?? null;
    for (const leaf of structure.leaves) {
      if (structure.issues.length || averageSales == null || structure.kit.linkSource === 'nome_exato_normalizado') partial.add(leaf.itemId);
      if (!consumers.has(leaf.itemId)) consumers.set(leaf.itemId, new Map());
      consumers.get(leaf.itemId)!.set(productId, { quantity: leaf.quantity, monthlyDemand: averageSales == null ? null : averageSales * leaf.quantity, averageSales, source: 'kit', linkSource: structure.kit.linkSource });
    }
  }
  // Embalagens de expedição podem ter uma regra por caixa fora da estrutura do kit.
  for (const rule of data.cartons ?? []) {
    const product = itemsById.get(rule.productId);
    if (!product || product.noReplenishment) continue;
    const averageSales = averages.get(rule.productId) ?? null;
    if (!consumers.has(rule.itemId)) consumers.set(rule.itemId, new Map());
    const related = consumers.get(rule.itemId)!;
    if (related.has(rule.productId)) {
      partial.add(rule.itemId);
      issues.push('Material com regra de caixa e também na composição do mesmo produto; revisar para evitar duplicidade.');
      continue;
    }
    if (averageSales == null) partial.add(rule.itemId);
    related.set(rule.productId, { quantity: 1 / rule.unitsPerBox, monthlyDemand: averageSales == null ? null : averageSales / rule.unitsPerBox, averageSales, source: 'caixa', linkSource: 'regra_caixa' });
  }
  // Kits não vinculados podem consumir os mesmos insumos; a cobertura fica explicitamente parcial.
  for (const [id, analysis] of kits) {
    if (!analysis.kit.productId || analysis.issues.length) for (const leaf of analysis.leaves) partial.add(leaf.itemId);
    if (analysis.issues.length) issues.push(`Kit ${id}: ${analysis.issues[0]}`);
  }
  const analyses = data.items.map((item): StockAnalysis => {
    const itemConsumers = [...(consumers.get(item.id) ?? new Map())].map(([productId, value]) => ({ productId, ...value }));
    const monthlyDemand = item.kind === 'acabado' ? averages.get(item.id) ?? null : itemConsumers.some(c => c.monthlyDemand !== null) ? itemConsumers.reduce((sum, c) => sum + (c.monthlyDemand ?? 0), 0) : null;
    const demandPartial = item.kind === 'insumo' && partial.has(item.id);
    const daily = monthlyDemand == null ? null : monthlyDemand / 30;
    const stock = item.stock + (data.settings.considerIncoming ? Math.max(0, item.incoming) : 0);
    const pending: string[] = [];
    if (monthlyDemand == null) pending.push(item.kind === 'insumo' ? 'Vincular composição a produtos com média de venda.' : 'Informar média mensal de venda.');
    if (item.leadTimeDays == null) pending.push('Informar prazo de reposição.');
    if (item.minimumStock == null) pending.push('Informar estoque de segurança.');
    if (demandPartial) pending.push('Consumo parcial: há vínculos por nome, kits sem vínculo ou dados incompletos.');
    if (item.incoming < 0) pending.push('Entrada em processo negativa na fonte; revisar no ERP.');
    const coverageDays = daily != null && daily > 0 ? Math.max(0, stock) / daily : null;
    const reorderPoint = daily != null && item.leadTimeDays != null && item.minimumStock != null ? daily * (item.leadTimeDays + data.settings.safetyDays) + item.minimumStock : null;
    const targetStock = reorderPoint != null && daily != null ? reorderPoint + daily * data.settings.targetDays : null;
    const fractional = /KG|KLG|LT|ML|^L$|^G$/.test(item.unit.toUpperCase());
    const suggestedQuantity = targetStock != null && !pending.length && !item.noReplenishment && item.incoming <= 0 && !abertos.has(item.id) ? Math.max(0, Math.ceil((targetStock - stock) * (fractional ? 1000 : 1)) / (fractional ? 1000 : 1)) : null;
    const labelQty = (n: number) => `${formatQty(n, 4)} ${item.unit}`;
    let status: StockStatus = 'saudavel';
    let reason = 'O saldo está acima do nível de reposição e dentro da meta.';
    if (item.noReplenishment) {
      status = 'sem_reposicao';
      reason = 'Item marcado para sair de linha. Sua reposição está desativada.';
    } else if (item.stock < 0) {
      status = 'critico';
      reason = `O saldo registrado é negativo (${labelQty(item.stock)}).`;
    } else if (item.stock === 0 && monthlyDemand != null && monthlyDemand > 0) {
      status = 'critico';
      reason = 'O saldo está zerado e existe consumo registrado.';
    } else if (item.minimumStock != null && item.stock < item.minimumStock) {
      status = 'critico';
      reason = `Há ${labelQty(item.stock)} em estoque. O mínimo cadastrado é ${labelQty(item.minimumStock)}.`;
    } else if (pending.length) {
      status = 'pendente';
      reason = pending[0];
    } else if (monthlyDemand === 0) {
      status = 'sem_consumo';
      reason = 'A média de consumo cadastrada é zero.';
    } else if (reorderPoint != null && stock <= reorderPoint) {
      status = 'repor';
      reason = `O saldo usado no cálculo (${labelQty(stock)}) atingiu o nível de reposição (${labelQty(reorderPoint)}).`;
    } else if (targetStock != null && stock > targetStock) {
      status = 'excesso';
      reason = `O saldo usado no cálculo está acima da meta de ${labelQty(targetStock)}.`;
    }
    // Com uma única posição de estoque, só é possível projetar a partir dessa data.
    const canForecast = status === 'saudavel' || status === 'excesso';
    const daysToOrder = canForecast && daily != null && daily > 0 && reorderPoint != null
      ? Math.floor((stock - reorderPoint) / daily)
      : null;
    const orderDate = daysToOrder != null && daysToOrder >= 0 && daysToOrder <= 365000
      ? new Date(new Date(`${item.referenceDate ?? data.referenceDate}T12:00:00Z`).getTime() + daysToOrder * 86400000).toISOString().slice(0, 10)
      : null;
    return { item, monthlyDemand, demandPartial, consumers: itemConsumers, coverageDays, reorderPoint, targetStock, suggestedQuantity, orderDate, status, reason, pending };
  });
  return { items: analyses, kits, issues };
}

export function validateStockData(value: unknown): value is StockData {
  if (!value || typeof value !== 'object') return false;
  const d = value as StockData;
  if (d.schemaVersion !== 1 || !Array.isArray(d.items) || !Array.isArray(d.kits) || !Array.isArray(d.sources) || !isValidDate(d.referenceDate) || typeof d.updatedAt !== 'string') return false;
  if (!d.settings || typeof d.settings.considerIncoming !== 'boolean' || ![d.settings.safetyDays, d.settings.targetDays].every((v) => Number.isFinite(v) && v >= 0 && v <= 3650)) return false;
  if (d.settings.salesMonths !== undefined && (!Number.isInteger(d.settings.salesMonths) || d.settings.salesMonths < 1 || d.settings.salesMonths > 12)) return false;
  if (d.salesReferenceDate !== undefined && !isValidDate(d.salesReferenceDate)) return false;
  if (d.items.length > 20000 || d.kits.length > 20000 || d.sources.length > 100) return false;
  const validString = (v: unknown) => typeof v === 'string' && v.length <= 1000;
  const validNumber = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e12;
  const validComponents = (parts: KitComponent[]) => Array.isArray(parts) && parts.length <= 2000
    && parts.every(p => p && validString(p.code) && validString(p.erpCode) && validString(p.description) && validNumber(p.quantity) && p.quantity > 0);
  if (d.parametersWithoutBalance !== undefined) {
    const rows = d.parametersWithoutBalance;
    if (!Array.isArray(rows) || rows.length > 20000 || !rows.every((p) =>
      p && [p.code, p.erpCode, p.description, p.parameterSource].every(validString) && !!p.code && !!p.erpCode
      && [p.leadTimeDays, p.minimumStock].every((n) => n === null || validNumber(n) && n >= 0),
    ) || new Set(rows.map((p) => p.erpCode)).size !== rows.length) return false;
  }
  if (d.items.some((i) => i && (i.parameterSource !== undefined && !validString(i.parameterSource) || i.sourceRow != null && !validString(i.sourceRow) && !validNumber(i.sourceRow)))) return false;
  if (!d.items.every((i) => i && validString(i.id) && !!i.id && validString(i.code) && !!i.code && validString(i.description) && validString(i.group) && validString(i.erpCode) && validString(i.unit) && validString(i.source) && (i.referenceDate === undefined || isValidDate(i.referenceDate)) && ['acabado', 'insumo'].includes(i.kind) && [i.stock, i.physical, i.reserved, i.incoming].every(validNumber) && [i.monthlyAverage, i.leadTimeDays, i.minimumStock].every((n) => n === null || (validNumber(n) && n >= 0)))) return false;
  if (new Set(d.items.map((i) => i.id)).size !== d.items.length) return false;
  if (!d.items.every(i => (i.noReplenishment === undefined || typeof i.noReplenishment === 'boolean')
    && (i.origin === undefined || ['nacional', 'importado'].includes(i.origin))
    && (i.salesByMonth === undefined || i.salesByMonth !== null && typeof i.salesByMonth === 'object' && !Array.isArray(i.salesByMonth)
      && Object.keys(i.salesByMonth).length <= 120 && Object.entries(i.salesByMonth).every(([month, qty]) => /^\d{4}-(?:0[1-9]|1[0-2])$/.test(month) && validNumber(qty) && qty >= 0)))) return false;
  const products = new Set(d.items.filter((i) => i.kind === 'acabado').map((i) => i.id));
  const materials = new Set(d.items.filter(i => i.kind === 'insumo').map(i => i.id));
  const itemIds = new Set(d.items.map(i => i.id));
  if (d.purchases !== undefined && (!Array.isArray(d.purchases) || d.purchases.length > 20000
    || !d.purchases.every(p => p && validString(p.id) && !!p.id && itemIds.has(p.itemId) && validString(p.supplier)
      && validNumber(p.quantity) && p.quantity > 0 && (p.expectedDate === null || isValidDate(p.expectedDate)))
    || new Set(d.purchases.map(p => JSON.stringify([p.id, p.itemId]))).size !== d.purchases.length)) return false;
  if (d.cartons !== undefined && (!Array.isArray(d.cartons) || d.cartons.length > 20000
    || !d.cartons.every(c => c && products.has(c.productId) && materials.has(c.itemId) && Number.isInteger(c.unitsPerBox) && c.unitsPerBox > 0 && c.unitsPerBox <= 1e9)
    || new Set(d.cartons.map(c => JSON.stringify([c.productId, c.itemId]))).size !== d.cartons.length)) return false;
  if (!d.kits.every((k) => k && validString(k.id) && !!k.id && validString(k.description) && (k.productId === null || products.has(k.productId)) && (k.linkSource === null || validString(k.linkSource)) && validComponents(k.components))) return false;
  if (new Set(d.kits.map((k) => k.id)).size !== d.kits.length) return false;
  if (d.initialKitCorrections !== undefined && (!Array.isArray(d.initialKitCorrections) || d.initialKitCorrections.length > 20000
    || !d.initialKitCorrections.every(c => c && validString(c.kitId) && validComponents(c.before)))) return false;
  return d.sources.every((s) => s && validString(s.name) && validString(s.kind) && validString(s.importedAt) && isValidDate(s.referenceDate) && Number.isInteger(s.rows) && s.rows >= 0);
}

export function isValidDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
