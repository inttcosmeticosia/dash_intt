import { analyzeStock, formatCoverage, formatDate, formatQty } from './calculos';
import type { KitAnalysis, StockAnalysis, StockData, StockPurchase } from './types';

export type SituacaoCompra = 'urgente' | 'repor' | 'acompanhar' | 'revisar' | 'sem_reposicao';

export const SITUACOES_COMPRA: Record<SituacaoCompra, { label: string; style: string; order: number }> = {
  urgente: { label: 'Risco de falta', style: 'bg-red-50 text-red-700', order: 0 },
  repor: { label: 'Prioridade de reposição', style: 'bg-amber-50 text-amber-800', order: 1 },
  revisar: { label: 'Dados a conferir', style: 'bg-zinc-100 text-zinc-700', order: 2 },
  acompanhar: { label: 'Acompanhar', style: 'bg-emerald-50 text-emerald-800', order: 3 },
  sem_reposicao: { label: 'Sem reposição', style: 'bg-zinc-100 text-zinc-600', order: 4 },
};

export function planoDeCompras(data: StockData, analysis = analyzeStock(data)) {
  const kitsPorMaterial = new Map<string, KitAnalysis[]>();
  for (const kit of analysis.kits.values()) {
    for (const { itemId } of kit.leaves) {
      const lista = kitsPorMaterial.get(itemId) ?? [];
      lista.push(kit);
      kitsPorMaterial.set(itemId, lista);
    }
  }
  const purchases = new Map<string, StockPurchase[]>();
  for (const pedido of data.purchases ?? []) {
    const lista = purchases.get(pedido.itemId) ?? [];
    lista.push(pedido);
    purchases.set(pedido.itemId, lista);
  }
  return analysis.items.filter(a => a.item.kind === 'insumo').map((a) =>
    planejarMaterial(data, a, kitsPorMaterial.get(a.item.id) ?? [], purchases.get(a.item.id) ?? []));
}

export function planejarMaterial(data: StockData, analise: StockAnalysis, estruturas: KitAnalysis[], pedidos: StockPurchase[]) {
  const { item, monthlyDemand, demandPartial } = analise;
  const consumo = monthlyDemand;
  const diario = consumo == null ? null : consumo / 30;
  const cobertura = diario != null && diario > 0 ? Math.max(0, item.stock) / diario : null;
  const prazo = item.leadTimeDays == null ? null : item.leadTimeDays + data.settings.safetyDays;
  const fracionario = /KG|KLG|LT|ML|^L$|^G$/.test(item.unit.toUpperCase());
  const arredondar = (value: number) => fracionario ? Math.ceil(value * 1000) / 1000 : Math.ceil(value);
  const minimo = diario != null && prazo != null ? arredondar(diario * prazo) : null;
  const maximo = diario != null && prazo != null ? arredondar(diario * (prazo + data.settings.targetDays)) : null;
  const entrada = Math.max(0, item.incoming);
  const totalPedidos = pedidos.reduce((sum, pedido) => sum + pedido.quantity, 0);
  const temPedido = entrada > 0 || totalPedidos > 0;
  const conferirPedidos = temPedido && (Math.abs(entrada - totalPedidos) > 0.001 || pedidos.some(p => !p.expectedDate));
  const completo = !demandPartial && diario != null && prazo != null && item.incoming >= 0;
  const semVinculo = estruturas.filter(k => !k.kit.productId);
  const vinculosPorNome = estruturas.filter(k => k.kit.linkSource === 'nome_exato_normalizado');
  const consumoPorNome = analise.consumers.filter(c => c.linkSource === 'nome_exato_normalizado').reduce((sum, c) => sum + (c.monthlyDemand ?? 0), 0);
  const dataSaldo = item.referenceDate ?? data.referenceDate;

  let situacao: SituacaoCompra = 'acompanhar';
  let motivo = 'Saldo acima dos limites de reposição calculados.';
  if (item.noReplenishment) {
    situacao = 'sem_reposicao'; motivo = 'Reposição desativada pela equipe.';
  } else if (item.stock < 0 || (item.stock === 0 && (consumo ?? 0) > 0) || (minimo != null && (consumo ?? 0) > 0 && item.stock <= minimo)) {
    situacao = 'urgente'; motivo = 'O saldo disponível pode acabar antes da reposição.';
  } else if (analise.status === 'critico' || (consumo != null && consumo > 0 && analise.reorderPoint != null && item.stock <= analise.reorderPoint)) {
    situacao = 'repor'; motivo = 'O saldo atingiu o limite de segurança cadastrado.';
  } else if (!completo) {
    situacao = 'revisar'; motivo = 'Faltam dados de consumo, vínculo ou prazo para confirmar uma compra.';
  }
  const urgente = situacao === 'urgente' || situacao === 'repor';
  const diasAteMinimo = diario != null && diario > 0 && minimo != null ? Math.max(0, Math.floor((item.stock - minimo) / diario)) : null;
  const dataCompra = !item.noReplenishment && diasAteMinimo != null && diasAteMinimo <= 365000
    ? new Date(new Date(`${dataSaldo}T12:00:00Z`).getTime() + diasAteMinimo * 86400000).toISOString().slice(0, 10)
    : null;
  const qtd = urgente && completo && maximo != null && !temPedido ? Math.max(0, arredondar(maximo - item.stock)) : null;
  const acao = item.noReplenishment ? 'Manter sem reposição'
    : urgente && temPedido ? 'Cobrar entrega / confirmar recebimento'
    : urgente && !completo ? 'Revisar dados antes de comprar'
    : urgente && qtd === 0 ? 'Revisar parâmetros de reposição'
    : urgente ? 'Avaliar nova compra'
    : temPedido ? 'Acompanhar pedido em aberto'
    : situacao === 'revisar' ? 'Completar dados' : 'Acompanhar saldo';

  return {
    analise, estruturas, semVinculo, vinculosPorNome, consumoPorNome, pedidos, totalPedidos, entrada, conferirPedidos, temPedido,
    situacao, motivo, acao, completo, cobertura, prazo, minimo, maximo, dataCompra, qtd, dataSaldo,
  };
}

export type PlanoMaterial = ReturnType<typeof planejarMaterial>;

export function explicarCompra(plano: PlanoMaterial) {
  const { analise, situacao, motivo, acao, entrada, cobertura, minimo, maximo, qtd, dataCompra, dataSaldo, completo, temPedido, conferirPedidos } = plano;
  const { item, monthlyDemand, demandPartial } = analise;
  const valor = (n: number | null) => n == null ? 'a conferir' : `${formatQty(n, 4)} ${item.unit}`;
  return [
    `*${item.description}* · ${item.code}`,
    `*${SITUACOES_COMPRA[situacao].label}*: ${motivo}`,
    `Consumo mensal: ${valor(monthlyDemand)}${demandPartial ? ' (parcial)' : ''}. Saldo: ${valor(item.stock)}. Cobertura do saldo: ${formatCoverage(cobertura)}.`,
    ...(plano.vinculosPorNome.length ? [`${valor(plano.consumoPorNome)} do consumo mensal vêm de ${plano.vinculosPorNome.length} vínculos inferidos por nome, que precisam de confirmação pelo ERP.`] : []),
    `Prazo cadastrado: ${item.leadTimeDays == null ? 'a conferir' : `${item.leadTimeDays} dias`}. Prazo com folga: ${plano.prazo == null ? 'a conferir' : `${plano.prazo} dias`}.`,
    `Entrada em processo no relatório: ${valor(entrada)}. ${temPedido ? 'Confira a entrega antes de emitir outro pedido.' : ''}`,
    `Mínimo calculado: ${valor(minimo)}. Máximo calculado: ${valor(maximo)}${completo ? '.' : ' (projeção a conferir).'}`,
    ...(dataCompra ? [`Previsão ${completo ? '' : 'parcial ' }de atingir o mínimo calculado: ${formatDate(dataCompra)}, a partir da posição de ${formatDate(dataSaldo)}.`] : []),
    `Próximo passo: *${acao}*.`,
    ...(qtd != null ? [`Quantidade para avaliar a compra: ${valor(qtd)}.`] : []),
    ...(conferirPedidos ? ['Confira o fornecedor, a previsão de entrega e a quantidade em aberto.'] : []),
    ...plano.pedidos.map(p => `• Pedido ${p.id} · ${p.supplier || 'fornecedor a conferir'} · ${valor(p.quantity)} · ${p.expectedDate ? formatDate(p.expectedDate) : 'data a conferir'}.`),
    `Posição do saldo: ${formatDate(dataSaldo)}.`,
  ].join('\n');
}
