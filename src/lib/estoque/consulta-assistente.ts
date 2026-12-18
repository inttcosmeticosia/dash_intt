import { analyzeStock, formatCoverage, formatDate, formatQty, normalizeText, planKit, STATUS } from './calculos';
import { codigosNaPergunta, identificarEstoque } from './busca';
import { parseNumber } from './importacao';
import { explicarCompra, planoDeCompras, type PlanoMaterial } from './planejamento';
import { pendenciasEstoque } from './pendencias';
import type { KitAnalysis, StockAnalysis, StockData, StockItem } from './types';

const codigoAuxiliar = String.raw`\b[a-z]{2,5}[ -]?\d{3,8}(?:-\d+)?\b`;
const soCodigoAuxiliar = new RegExp(`^${codigoAuxiliar}$`);
const mencionaCodigo = new RegExp(String.raw`\b(?:codigo|erp|sku)\s*(?:(?:erp|auxiliar)\s*)?[:#]?\s*(?:${codigoAuxiliar}|\d{3}\.\d{3}\b|\d{4,8}\b)`);
const consumos = /\b(media (?:mensal|de vendas|de consumo)|(?:consumo|demanda|vendas) (?:medi[oa]s?|mensal|mensais)|(?:por|ao|no) mes|consome|consumo)\b/;
const compras = /\b(compras?|comprar|compro|pedidos?|fornecedores?|entrega|entrada em processo|minimo|maximo|repor|reposicao|prazo|cobrar)\b/;

export function pedeConsultaItemEstoque(texto: string): boolean {
  if (mencionaCodigo.test(texto) || soCodigoAuxiliar.test(texto.trim()) || /^\d{3}\.?\d{3}$/.test(texto.trim())) return true;
  const temCodigo = /\b[a-z]{2,5}(?:-?\d{3,8}| 0\d{3,7})\b/.test(texto);
  const perguntaDeItem = /\b(quant[oa]s?|quais|qual|saldo|cobertura|consumo|vendas|estoque|reposicao|estruturas?|composicoes|usa[m]?)\b/.test(texto) || compras.test(texto);
  const falaDeEstoque = /\b(pumps?|insumos?|materia(?:l|is)|frascos?|bisnagas?|tampas?|etiquetas?|embalagens?|componentes?|produtos? (?:semi)?acabados?)\b/.test(texto);
  const mediaProduto = consumos.test(texto) && /\b(vendas?|consumo|demanda|vende|vendidos)\b/.test(texto) && !/\b(atendimentos?|conversas?|clientes?|mensagens?|whatsapp)\b/.test(texto);
  return (temCodigo && perguntaDeItem) || (falaDeEstoque && (consumos.test(texto) || compras.test(texto))) || mediaProduto || /\b(planejamento de compras|entrada em processo)\b/.test(texto);
}

function mediaMensal(analise: StockAnalysis, itens: ReadonlyMap<string, StockItem>, fonte: string, plano?: PlanoMaterial): string {
  const { item, consumers, monthlyDemand, demandPartial } = analise;
  const titulo = `*${item.description}* · ${item.code || item.erpCode}`;
  if (item.kind === 'acabado') {
    const vendas = monthlyDemand === null
      ? 'A média mensal de vendas desse produto ainda não está informada.'
      : `Média mensal de vendas: *${formatQty(monthlyDemand)} ${item.unit}/mês*.`;
    return [titulo, vendas, fonte].join('\n');
  }

  const confirmados = consumers.filter((c) => c.monthlyDemand !== null)
    .sort((a, b) => (b.monthlyDemand ?? 0) - (a.monthlyDemand ?? 0));
  if (monthlyDemand === null || !confirmados.length) {
    return [titulo, 'Ainda faltam composições vinculadas a produtos com média de vendas cadastrada para estimar o consumo mensal deste material.',
      ...(plano ? [`Consta em ${plano.estruturas.length} estruturas, com ${plano.semVinculo.length} sem vínculo. Confira a lista em Planejamento de compras.`] : []),
      fonte].join('\n');
  }

  const contribuicoes = confirmados.flatMap((consumo) => {
    const produto = itens.get(consumo.productId);
    return produto && consumo.averageSales !== null ? [
      `• ${produto.description}: ${formatQty(consumo.averageSales)} vendidos/mês ${consumo.source === 'caixa' ? `÷ ${formatQty(1 / consumo.quantity)} unidades/caixa` : `× ${formatQty(consumo.quantity, 6)} por unidade`} = ${formatQty(consumo.monthlyDemand)} ${item.unit}/mês.`,
    ] : [];
  });

  return [
    titulo,
    `Consumo mensal ${demandPartial ? 'estimado com os vínculos atuais' : 'estimado'}: *${formatQty(monthlyDemand)} ${item.unit}/mês*.`,
    `Somei a média mensal de vendas de cada um dos ${formatQty(confirmados.length)} produtos com média disponível, multiplicada pela quantidade desse material na composição.`,
    ...(plano ? [`Encontrado em ${formatQty(plano.estruturas.length)} estruturas, das quais ${formatQty(plano.semVinculo.length)} ainda estão sem vínculo. As estruturas podem incluir versões do mesmo produto.`] : []),
    ...(plano?.vinculosPorNome.length ? [`${formatQty(plano.vinculosPorNome.length)} vínculos foram inferidos por nome e representam ${formatQty(plano.consumoPorNome)} ${item.unit}/mês; precisam de confirmação pelo ERP.`] : []),
    ...(contribuicoes.length ? ['', 'Produtos com média disponível:', ...contribuicoes] : []),
    ...consumers.filter(c => c.monthlyDemand === null).map(c => `• ${itens.get(c.productId)?.description ?? c.productId}: média de vendas a conferir.`),
    ...(demandPartial ? ['', '*Estimativa parcial*: há vínculos por nome, composições sem vínculo ou dados incompletos que podem alterar esse total.'] : []),
    ...(plano?.semVinculo.length ? ['Confira todas as estruturas e os vínculos pendentes em *Planejamento de compras*.'] : []),
    '',
    fonte,
  ].join('\n');
}

export function pedeOrientacaoEstoque(texto: string): boolean {
  return /\b(como (?:que )?(?:funciona|funcionam|uso|usar|leio|ler|comeco|comecar|interpretar|entender)|por onde (?:comeco|comecar)|para que serve|me explic[ae]|explique (?:como|(?:essa|a) (?:pagina|tela|aba)))\b/.test(texto);
}

function formatarFalta({ item, shortage }: ReturnType<typeof planKit>['shortages'][number]): string {
  const quantidade = shortage < 0.000001 ? 'menos de 0,000001' : formatQty(shortage, 6);
  return `${item.description}: faltam ${quantidade} ${item.unit}`;
}

const porExtenso: Record<string, number> = { um: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const numeroLote = String.raw`(?:-?\d+(?:[.,]\d+)*(?:\s*mil)?|(?:${Object.keys(porExtenso).join('|')})\s+mil|mil)`;
const loteAposVerbo = new RegExp(String.raw`\b(?:lote (?:de|com)|pedir|montar|produzir|simular|e (?:para|com))\s+(${numeroLote})\b`);
const loteComUnidade = new RegExp(String.raw`(?<![\d,.])(${numeroLote})\s*(?:unidades?|kits?)\b`);

function interpretarLote(valor: string): number {
  if (valor === 'mil') return 1000;
  if (valor.endsWith('mil')) {
    const quantidade = valor.slice(0, -3).trim();
    return (porExtenso[quantidade] ?? parseNumber(quantidade) ?? NaN) * 1000;
  }
  return parseNumber(valor) ?? NaN;
}

export function kitDaRespostaAnterior(resposta: string | undefined): string | undefined {
  return resposta?.match(/^\*([^*\n]+)\* · lote de \d/)?.[1]
    ?? resposta?.match(/^Preparei a composição de \*([^*\n]+)\* para revisão\./)?.[1];
}

export function continuaSimulacaoKit(texto: string, referencia?: string): boolean {
  return !!kitDaRespostaAnterior(referencia)
    && /\b(e se|e (?:para|com)|se eu (?:pedir|montar|produzir)|esse kit|desse kit|o kit de exemplo)\b/.test(texto);
}

function listarKitsComFalta(
  kits: Iterable<KitAnalysis>, itens: ReadonlyMap<string, StockItem>, lote: number, saldoAConferir: boolean,
): string[] {
  const linhas = [...kits].map((analise) => ({
    analise,
    faltas: planKit(analise, itens, lote).shortages,
  }));
  const comFalta = linhas.filter(({ faltas }) => faltas.length > 0);
  const incertos = linhas.filter(({ analise }) => analise.capacity === null);
  const emComum = comFalta.filter(({ analise }) => analise.capacity === null).length;
  const resultado = saldoAConferir ? incertos : comFalta;
  const filtro = saldoAConferir ? 'Saldo a conferir' : 'Com falta';
  const amostra = resultado
    .sort((a, b) => a.analise.kit.description.localeCompare(b.analise.kit.description, 'pt-BR'))
    .slice(0, 5);
  return [
    `Para um lote de *${formatQty(lote)} ${lote === 1 ? 'kit' : 'kits'} por composição*:`,
    `• *Com falta confirmada* · ${formatQty(comFalta.length)} ${comFalta.length === 1 ? 'composição' : 'composições'}.`,
    `• *Com saldo a conferir* · ${formatQty(incertos.length)} ${incertos.length === 1 ? 'composição' : 'composições'}. Essa pendência pode coexistir com uma falta confirmada${emComum ? ` em ${formatQty(emComum)} ${emComum === 1 ? 'kit' : 'kits'} neste lote` : ''}.`,
    ...(amostra.length ? ['', `*${filtro}*`, ...amostra.map(({ analise, faltas }) => {
      const detalhe = saldoAConferir ? analise.issues[0] : faltas.slice(0, 2).map(formatarFalta).join(' · ');
      return `• ${analise.kit.description}${detalhe ? ` — ${detalhe}` : ''}`;
    })] : []),
    ...(resultado.length > amostra.length ? [`Veja a lista completa em *Estrutura e kits*, no filtro *${filtro}*, com o lote de ${formatQty(lote)}.`] : []),
  ];
}

export function consultaEstoque(data: StockData, pergunta: string, referencia?: string): string {
  const texto = normalizeText(pergunta);
  const fonte = `Relatório de estoque de ${formatDate(data.referenceDate)}.`;
  if (/\b(arquivos?|relatorios?|planilhas?|dados|informacoes)\b/.test(texto) && /\b(falta[mn]?|faltando|precisa[m]?|preciso|pendentes|solicitar|completar)\b/.test(texto)) {
    const p = pendenciasEstoque(data);
    return [
      '*Informações que precisam ser completadas*',
      `• Associação ERP entre kits e produtos acabados: ${formatQty(p.vinculos.length)} estruturas sem vínculo ou vinculadas apenas por nome.`,
      `• Posição ou confirmação de inatividade de ${formatQty(p.semSaldo.length)} códigos que constam nas estruturas ou parâmetros e estão sem saldo no relatório.`,
      `• Prazos de reposição faltantes para ${formatQty(p.prazos.length)} itens.`,
      `• Detalhes de ${formatQty(p.semDetalhePedido.length)} itens com entrada em processo (fornecedor, quantidade em aberto e previsão de chegada).`,
      'A média de quatro meses já está nos relatórios recebidos. O histórico mensal por produto permite calcular janelas diferentes e sazonalidade. As caixas de embarque precisam da quantidade por caixa de cada produto. A lista de saída de linha e a origem de abastecimento também podem completar o cadastro.',
      'Em Planejamento de compras, exporte a lista de pendências por código para enviar ao responsável.',
      fonte,
    ].join('\n');
  }
  const orientar = pedeOrientacaoEstoque(texto);
  const orientacaoGeral = orientar && (
    /\b(tela|pagina|painel|modulo|visao geral|essa parte|essa aba|estoque e reposicao)\b/.test(texto)
    || /^como (?:que )?(?:funciona|uso|usar|ler)\W*$/.test(texto.trim())
  );
  if (orientacaoGeral && !/\b(importa(?:r|cao|coes)|calculo|ponto de pedido|estoque minimo|cobertura|antecipe|antecedencia|critico)\b/.test(texto)) {
    return [
      'A página *Estoque e reposição* ajuda a ver o que precisa ser reposto e se há materiais para montar os kits.',
      '',
      '1. *Visão geral*. Comece em Como ler esta tela. Depois abra uma prioridade para ver o motivo do alerta e o saldo do item.',
      '2. *Produtos acabados* e *Insumos e semiacabados*. Busque pelo nome ou código para ver o saldo, por quantos dias ele tende a durar e se o item precisa de reposição.',
      '3. *Planejamento de compras*. Busque o material para ver todos os produtos vinculados, consumo, entradas em processo e mínimo e máximo calculados.',
      '4. *Estrutura e kits*. Informe quantos kits quer montar e clique em Calcular faltas. A tela mostra o que falta por componente e quais saldos ainda precisam ser conferidos.',
      '5. *Importações*. Confira os arquivos e a data do estoque. Você pode completar vendas, vínculos, pedidos e caixas, preservando os saldos.',
      '',
      fonte,
    ].join('\n');
  }
  if (orientar && /\b(importa(?:r|cao|coes)|planilha)\b/.test(texto)) {
    return 'Abra *Importações → Nova importação*. Escolha o tipo de informação, informe a data do relatório e selecione o CSV ou Excel. Confira a prévia antes de confirmar. Para atualizar apenas prazos e estoques mínimos, selecione *Parâmetros de reposição*.';
  }
  const analise = analyzeStock(data);
  const itensPorId = new Map(data.items.map((i) => [i.id, i]));
  const quantidade = texto.match(loteAposVerbo) ?? texto.match(loteComUnidade);
  const lote = quantidade ? interpretarLote(quantidade[1]) : 1;
  const textoBusca = quantidade ? texto.replace(quantidade[0], ' ') : texto;
  const kits = [...analise.kits.values()];
  const nomeAnterior = continuaSimulacaoKit(texto, referencia) ? kitDaRespostaAnterior(referencia) : undefined;
  const assuntoKit = /\b(kits?|lote|montar|composicao|composicoes|componentes)\b/.test(texto);
  const saldoAConferir = /\b(saldo a conferir|saldo (?:desconhecido|indisponivel|pendente)|sem saldo (?:confirmado|identificado)|sem saldo de (?:um|algum) componente)\b/.test(texto);
  const comFalta = /\b(falta|faltas|faltam|faltando|insuficiente|insuficientes|sem material)\b/.test(texto);
  const consultaUsoMaterial = /\b(usa[m]?|utiliza[m]?|contem|usam|usado[s]?|utilizado[s]?)\b/.test(texto);
  let porItem = identificarEstoque(textoBusca, analise.items, ({ item }) => ({
    codes: [item.code, item.erpCode], names: [item.description],
  }));
  if (porItem.length > 1 && /\b(vendas?|vendidos|vende)\b/.test(texto) && !/\b(consumo|pumps?|insumos?|materiais?|componentes?)\b/.test(texto)) {
    const produtos = porItem.filter(a => a.item.kind === 'acabado');
    if (produtos.length) porItem = produtos;
  }
  if (!porItem.length && !codigosNaPergunta(textoBusca).length && /^e\s+/.test(texto)) {
    const codigoAnterior = referencia?.match(/^\*[^*\n]+\* · ([^\n]+)/)?.[1];
    if (codigoAnterior) porItem = identificarEstoque(codigoAnterior, analise.items, ({ item }) => ({ codes: [item.code, item.erpCode], names: [] }));
  }
  let kitsEncontrados = assuntoKit || comFalta || nomeAnterior ? identificarEstoque(textoBusca, kits, ({ kit }) => {
    const product = kit.productId ? itensPorId.get(kit.productId) : undefined;
    return { codes: [kit.id, kit.productCode, product?.code, product?.erpCode], names: [kit.description, product?.description] };
  }) : [];
  if (nomeAnterior && !kitsEncontrados.length) kitsEncontrados = kits.filter(({ kit }) => kit.description === nomeAnterior);
  if (kitsEncontrados.length > 1 && !consultaUsoMaterial) {
    return ['Encontrei mais de uma composição. Informe o código ERP do kit que você quer consultar:',
      ...kitsEncontrados.slice(0, 10).map(({ kit }) => `• ${kit.description} · ERP ${kit.id}`),
      ...(kitsEncontrados.length > 10 ? [`Há ${kitsEncontrados.length} resultados. Refine a descrição ou informe o código.`] : []), fonte].join('\n');
  }
  const kit = kitsEncontrados[0];
  const kitEspecifico = kit && (assuntoKit || comFalta || nomeAnterior);
  const listaKits = assuntoKit && (comFalta || saldoAConferir) && !porItem.length && !codigosNaPergunta(textoBusca).length;
  if ((kitEspecifico || listaKits) && (!Number.isSafeInteger(lote) || lote < 1 || lote > 1_000_000)) {
    return 'Informe um lote inteiro entre 1 e 1.000.000 de kits para simular as faltas.';
  }
  if (kitEspecifico && !consultaUsoMaterial) {
    const { materials, shortages } = planKit(kit, itensPorId, lote);
    const linhas = [
      `*${kit.kit.description}* · lote de ${formatQty(lote)}`,
      kit.capacity == null ? 'Capacidade total em aberto, pois há dados da composição a conferir.'
        : `*Capacidade estimada: ${formatQty(kit.capacity)} ${kit.capacity === 1 ? 'kit' : 'kits'}* com o saldo do relatório.`,
      shortages.length
        ? 'Faltas encontradas:'
        : materials.length ? 'Os componentes com saldo confirmado atendem a esse lote.' : 'O relatório está sem saldo confirmado para os componentes deste kit.',
      ...shortages.slice(0, 8).map((falta) => `• ${formatarFalta(falta)}.`),
      ...(shortages.length > 8 ? [`Veja as outras ${shortages.length - 8} faltas em Estrutura e kits.`] : []),
      ...(kit.issues.length ? ['*Saldo a conferir*', ...kit.issues.slice(0, 3).map((issue) => `• ${issue}`)] : []),
      fonte,
    ];
    return linhas.join('\n');
  }
  if (listaKits) {
    return [...listarKitsComFalta(analise.kits.values(), itensPorId, lote, saldoAConferir), '', fonte].join('\n');
  }

  if (porItem.length > 1) {
    return ['Encontrei mais de um item. Confirme qual deles você quer consultar pelo código ERP ou refine o nome:',
      ...porItem.slice(0, 10).map(({ item }) => `• ${item.description} · ${item.code} · ERP ${item.erpCode || 'indisponível'}`),
      ...(porItem.length > 10 ? [`Há ${porItem.length} resultados ao todo.`] : []),
      fonte,
    ].join('\n');
  }
  const item = porItem[0];
  if (item) {
    const plano = item.item.kind === 'insumo' ? planoDeCompras(data, analise).find(p => p.analise.item.id === item.item.id) : undefined;
    if (consumos.test(texto)) {
      const resposta = mediaMensal(item, itensPorId, fonte, plano);
      return plano && compras.test(texto) ? `${resposta}\n\n${explicarCompra(plano)}` : resposta;
    }
    if (plano && compras.test(texto)) return explicarCompra(plano);
    if (plano && (/\b(estruturas|composicoes|vinculos)\b/.test(texto) || assuntoKit && consultaUsoMaterial)) return [
      mediaMensal(item, itensPorId, fonte, plano),
      '',
      `*Estruturas que utilizam o insumo (${plano.estruturas.length})*`,
      ...plano.estruturas.map(k => `• ${k.kit.description} · ERP do kit ${k.kit.id} · ${k.kit.productId ? itensPorId.get(k.kit.productId)?.description ?? 'Vínculo a conferir' : 'Sem vínculo'}`),
    ].join('\n');
    if (plano && /\b(produtos|usa[m]?)\b/.test(texto)) return mediaMensal(item, itensPorId, fonte, plano);
    const cobertura = item.coverageDays == null ? 'sem dados para calcular' : formatCoverage(item.coverageDays);
    return [
      `*${item.item.description}* · ${item.item.code || item.item.erpCode}`,
      `Saldo disponível: ${formatQty(item.item.stock)} ${item.item.unit}. Cobertura: ${cobertura}.`,
      `*${STATUS[item.status].label}* · ${item.reason}`,
      ...(item.item.incoming > 0 ? [`Entrada em processo: ${formatQty(item.item.incoming)} ${item.item.unit}. Confira a entrega antes de emitir outro pedido.`] : []),
      ...(item.suggestedQuantity == null || item.suggestedQuantity <= 0 ? [] : [`Reposição sugerida: ${formatQty(item.suggestedQuantity)} ${item.item.unit}.`]),
      ...(item.pending.length ? [`Dados a revisar: ${item.pending.join(' ')}`] : []),
      item.item.referenceDate && item.item.referenceDate !== data.referenceDate
        ? `Saldo de ${formatDate(item.item.referenceDate)}. ${fonte}` : fonte,
    ].join('\n');
  }

  const parametros = identificarEstoque(textoBusca, data.parametersWithoutBalance ?? [], p => ({ codes: [p.code, p.erpCode], names: [p.description] }));
  if (parametros.length > 1) return ['Encontrei mais de um cadastro sem saldo. Informe o ERP:', ...parametros.slice(0, 10).map(p => `• ${p.description} · ERP ${p.erpCode}`), fonte].join('\n');
  const parametro = parametros[0];
  if (parametro) {
    return [
      `*${parametro.description}* · ${parametro.code} · ERP ${parametro.erpCode}`,
      `Prazo de reposição: ${parametro.leadTimeDays == null ? 'a conferir' : `${parametro.leadTimeDays} dias`}. Estoque mínimo: ${formatQty(parametro.minimumStock)}.`,
      `Saldo indisponível no relatório de ${formatDate(data.referenceDate)}. A capacidade dos kits que usam esse item fica em aberto.`,
    ].join('\n');
  }
  if (codigosNaPergunta(textoBusca).length || /\b(saldo|estoque|material|componente)\b/.test(texto)) {
    const referencias = identificarEstoque(textoBusca, pendenciasEstoque(data).semSaldo, i => ({ codes: [i.code, i.erpCode], names: [i.description] }));
    if (referencias.length) return ['*Saldo a conferir*',
      ...referencias.slice(0, 10).map(i => `• ${i.description} · ${i.code} · ERP ${i.erpCode || 'a conferir'} · saldo indisponível${i.kits.length ? ` em ${i.kits.length} estruturas` : ''}.`),
      'O código consta na base de composições ou parâmetros. É necessário o saldo ERP ou confirmação de inatividade para calcular as faltas.',
      fonte].join('\n');
  }
  if (codigosNaPergunta(textoBusca).length) return `Não encontrei o código informado na base de estoque. Confira o código ERP ou auxiliar e o nome no relatório.\n\n${fonte}`;
  if (consumos.test(texto) && pedeConsultaItemEstoque(texto)) {
    return `Para consultar a média mensal, informe o código ERP, o código auxiliar ou o nome completo de um produto ou material do relatório.\n\n${fonte}`;
  }
  if (compras.test(texto) && /\b(planejamento|materiais?|insumos?|comprar|cobrar|entrada em processo|pedidos? em aberto)\b/.test(texto)) {
    const planos = planoDeCompras(data, analise);
    const urgentes = planos.filter(p => p.situacao === 'urgente' || p.situacao === 'repor');
    const cobrar = urgentes.filter(p => p.temPedido);
    const avaliar = urgentes.filter(p => !p.temPedido && p.completo);
    const exemplos = (/\b(cobrar|entrega|entrada em processo|pedidos? em aberto)\b/.test(texto) ? cobrar : avaliar)
      .sort((a, b) => (a.cobertura ?? Infinity) - (b.cobertura ?? Infinity)).slice(0, 5);
    return [
      `*Planejamento de compras*: ${formatQty(urgentes.length)} materiais precisam de atenção, incluindo ${formatQty(cobrar.length)} com compra em processo para acompanhar. ${formatQty(avaliar.length)} têm dados suficientes para avaliar uma nova compra.`,
      `Outros ${formatQty(urgentes.length - cobrar.length - avaliar.length)} prioritários precisam de revisão dos dados antes de comprar.`,
      ...exemplos.map(p => `• ${p.analise.item.description} (${p.analise.item.code}): ${p.acao}${p.qtd == null ? '' : ` · ${formatQty(p.qtd)} ${p.analise.item.unit}`}.`),
      'Veja a relação completa em *Planejamento de compras* ou informe o código do material.',
      fonte,
    ].join('\n');
  }
  if (/\b(minimo|maximo)\b/.test(texto) && /\b(calcul[a-z]*|vendas|consumo|sugerid[oa]s?|como)\b/.test(texto)) {
    return [
      '*Planejamento de compras*',
      'Consumo diário = consumo médio mensal dividido por 30.',
      `Mínimo calculado = consumo diário × (prazo de reposição + ${data.settings.safetyDays} dias de folga).`,
      `Máximo calculado = mínimo + consumo diário × ${data.settings.targetDays} dias de cobertura adicional.`,
      'Compare os valores com o mínimo cadastrado. Vínculos ou médias ausentes deixam a projeção parcial. Se houver entrada em processo, acompanhe o pedido antes de avaliar nova compra.',
      'Informe o código do insumo para conferir os valores dele.',
      fonte,
    ].join('\n');
  }
  if (/\b(kits?|composicao|componentes|estruturas?)\b/.test(texto)) {
    const vinculados = data.kits.filter((k) => k.productId).length;
    return `Há *${formatQty(data.kits.length)} estruturas* no relatório, sendo ${formatQty(vinculados)} vinculadas a produtos. Em Estrutura e kits, abra um kit e informe quantas unidades quer montar para ver as faltas por componente. Para consultar aqui, indique o nome completo ou o código do kit e o tamanho do lote.\n\n${fonte}`;
  }
  if (/\b(antecipe|antecedencia|regras|prazo|lead time)\b/.test(texto)) {
    return `*Antecipe sua reposição*\nA folga atual é de ${data.settings.safetyDays} dias, somados ao prazo de reposição. A meta acrescenta ${data.settings.targetDays} dias de consumo ao nível de estoque desejado. Ajuste os valores em Regras, na tela Estoque e reposição.\n\n${fonte}`;
  }
  if (/\b(criticos?|criticas?)\b/.test(texto) && /\b(por que|porque|significa|como funciona)\b/.test(texto)) {
    const criticos = analise.items.filter((a) => a.status === 'critico');
    const exemplo = criticos.find((a) => (a.coverageDays ?? 0) > 0) ?? criticos[0];
    return [
      'Um item fica *crítico* quando o saldo é negativo, está zerado com consumo registrado ou ficou abaixo do estoque mínimo cadastrado.',
      exemplo
        ? `No relatório há *${formatQty(criticos.length)} ${criticos.length === 1 ? 'item crítico' : 'itens críticos'}*. Um exemplo é *${exemplo.item.description}*. ${exemplo.reason}`
        : 'O relatório atual está sem itens críticos.',
      '*Dados pendentes* indica que faltam informações para concluir a análise.',
      fonte,
    ].join('\n\n');
  }
  if (orientar && /\b(cobertura|ponto de pedido|estoque minimo|calculo|reposicao)\b/.test(texto)) {
    return [
      '*Cobertura* é a estimativa de quantos dias o saldo atende ao consumo médio.',
      '*Ponto de pedido* é o consumo esperado durante o prazo de reposição, com a folga configurada e a reserva mínima.',
      '*A repor* indica que o saldo atingiu esse ponto. Abra o item para ver os valores usados no cálculo.',
      fonte,
    ].join('\n');
  }
  if (/\b(?:saldo|cobertura|estoque) (?:de|do|da)\s+\S+/.test(texto) && !/\b(produtos|insumos|semiacabados)\b/.test(texto)) {
    return `Não consegui identificar esse item no relatório de estoque. Envie o código ERP ou o nome completo que aparece na lista.\n\n${fonte}`;
  }

  const itens = analise.items.filter(({ item }) =>
    /\b(insumos?|semiacabados?)\b/.test(texto) ? item.kind === 'insumo'
      : /\bacabados?\b/.test(texto) ? item.kind === 'acabado' : true,
  );
  const criticos = itens.filter((a) => a.status === 'critico');
  const repor = itens.filter((a) => a.status === 'repor');
  const pendentes = itens.filter((a) => a.status === 'pendente');
  const principais = [...criticos, ...repor]
    .sort((a, b) => STATUS[a.status].order - STATUS[b.status].order || (a.coverageDays ?? Infinity) - (b.coverageDays ?? Infinity))
    .slice(0, 3);
  return [
    `Entre ${formatQty(itens.length)} itens, *${formatQty(criticos.length)} estão críticos*, ${formatQty(repor.length)} chegaram ao ponto de pedido e ${formatQty(pendentes.length)} têm dados insuficientes para concluir o cálculo.`,
    ...(principais.length ? ['\nComece por estes itens:', ...principais.map((a) => `• ${a.item.description}: ${a.reason}`)] : []),
    `\n${fonte}`,
  ].join('\n');
}
