import { analyzeStock, formatCoverage, formatDate, formatQty, normalizeCode, normalizeText, planKit, STATUS } from './calculos';
import { parseNumber } from './importacao';
import type { KitAnalysis, StockAnalysis, StockData, StockItem } from './types';

const codigoAuxiliar = String.raw`\b[a-z]{2,5}[ -]?\d{3,8}\b`;
const soCodigoAuxiliar = new RegExp(`^${codigoAuxiliar}$`);
const mencionaCodigo = new RegExp(String.raw`\b(?:codigo|erp|sku)\s*(?:(?:erp|auxiliar)\s*)?[:#]?\s*(?:${codigoAuxiliar}|\d{4,8}\b)`);
const consumos = /\b(media (?:mensal|de vendas|de consumo)|(?:consumo|demanda|vendas) (?:medi[oa]s?|mensal|mensais)|(?:por|ao|no) mes)\b/;

export function pedeConsultaItemEstoque(texto: string): boolean {
  if (mencionaCodigo.test(texto) || soCodigoAuxiliar.test(texto.trim())) return true;
  const temCodigo = /\b[a-z]{2,5}(?:-?\d{3,8}| 0\d{3,7})\b/.test(texto);
  const perguntaDeItem = /\b(quant[oa]s?|qual|saldo|cobertura|consumo|vendas|estoque|reposicao)\b/.test(texto);
  const falaDeEstoque = /\b(pumps?|insumos?|materia(?:l|is)|frascos?|bisnagas?|tampas?|etiquetas?|embalagens?|componentes?|produtos? (?:semi)?acabados?)\b/.test(texto);
  return (temCodigo && perguntaDeItem) || (falaDeEstoque && consumos.test(texto));
}

function mediaMensal(analise: StockAnalysis, itens: ReadonlyMap<string, StockItem>, fonte: string): string {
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
    return [titulo, 'Ainda faltam composições vinculadas a produtos com média de vendas cadastrada para estimar o consumo mensal deste material.', fonte].join('\n');
  }

  const maiores = confirmados.slice(0, 3).flatMap((consumo) => {
    const produto = itens.get(consumo.productId);
    return produto && produto.monthlyAverage !== null ? [
      `• ${produto.description}: ${formatQty(produto.monthlyAverage)} vendidos/mês × ${formatQty(consumo.quantity, 6)} por unidade = ${formatQty(consumo.monthlyDemand)} ${item.unit}/mês.`,
    ] : [];
  });

  return [
    titulo,
    `Consumo mensal ${demandPartial ? 'estimado com os vínculos atuais' : 'estimado'}: *${formatQty(monthlyDemand)} ${item.unit}/mês*.`,
    `Somei a média mensal de vendas de cada um dos ${formatQty(confirmados.length)} produtos com média disponível, multiplicada pela quantidade desse material na composição.`,
    ...(maiores.length ? ['', 'Maiores contribuições:', ...maiores] : []),
    ...(demandPartial ? ['', '*Estimativa parcial*: há composições sem vínculo ou com dados incompletos que podem alterar esse total.'] : []),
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
      '3. *Estrutura e kits*. Informe quantos kits quer montar e clique em Calcular faltas. A tela mostra o que falta por componente e quais saldos ainda precisam ser conferidos.',
      '4. *Importações*. Confira os arquivos e a data do estoque. Se quiser aplicar só os prazos e estoques mínimos de uma planilha, selecione Parâmetros de reposição.',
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
  const termos = (value: string) => normalizeText(value).replace(/[^a-z0-9]+/g, ' ').trim();
  const textoBusca = ` ${termos(quantidade ? texto.replace(quantidade[0], ' ') : texto)} `;
  const contem = (value: string) => {
    const termo = termos(value);
    return termo.length >= 4 && textoBusca.includes(` ${termo} `);
  };
  const kits = [...analise.kits.values()];
  const nomeAnterior = continuaSimulacaoKit(texto, referencia) ? kitDaRespostaAnterior(referencia) : undefined;
  const kit = kits
    .filter(({ kit }) => [kit.description, kit.id, kit.productCode ?? ''].some(contem))
    .sort((a, b) => b.kit.description.length - a.kit.description.length)[0]
    ?? kits.find(({ kit }) => kit.description === nomeAnterior);

  const assuntoKit = /\b(kits?|lote|montar|composicao|composicoes|componentes)\b/.test(texto);
  const saldoAConferir = /\b(saldo a conferir|saldo (?:desconhecido|indisponivel|pendente)|sem saldo (?:confirmado|identificado)|sem saldo de (?:um|algum) componente)\b/.test(texto);
  const comFalta = /\b(falta|faltas|faltam|faltando|insuficiente|insuficientes|sem material)\b/.test(texto);
  const kitEspecifico = kit && (assuntoKit || comFalta || nomeAnterior);
  const listaKits = assuntoKit && (comFalta || saldoAConferir);
  if ((kitEspecifico || listaKits) && (!Number.isSafeInteger(lote) || lote < 1 || lote > 1_000_000)) {
    return 'Informe um lote inteiro entre 1 e 1.000.000 de kits para simular as faltas.';
  }
  if (kitEspecifico) {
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

  const codigosMencionados = new Set(Array.from(texto.matchAll(new RegExp(codigoAuxiliar, 'g')), ([codigo]) =>
    normalizeCode(codigo.replace('-', '')),
  ));
  const exatos = analise.items.filter(({ item }) => contem(item.code) || contem(item.erpCode));
  const porCodigo = exatos.length ? exatos
    : analise.items.filter(({ item }) => codigosMencionados.has(normalizeCode(item.code).replace('-', '')));
  if (porCodigo.length > 1) {
    return ['Encontrei mais de um item com os códigos informados. Confirme qual deles você quer consultar pelo código ERP:',
      ...porCodigo.slice(0, 5).map(({ item }) => `• ${item.description} · ERP ${item.erpCode || 'indisponível'}`),
      fonte,
    ].join('\n');
  }
  const item = porCodigo[0] ?? analise.items
    .filter(({ item }) => [item.code, item.erpCode, item.description].some(contem))
    .sort((a, b) => b.item.description.length - a.item.description.length)[0];
  if (item) {
    if (consumos.test(texto)) return mediaMensal(item, itensPorId, fonte);
    const cobertura = item.coverageDays == null ? 'sem dados para calcular' : formatCoverage(item.coverageDays);
    return [
      `*${item.item.description}* · ${item.item.code || item.item.erpCode}`,
      `Saldo disponível: ${formatQty(item.item.stock)} ${item.item.unit}. Cobertura: ${cobertura}.`,
      `*${STATUS[item.status].label}* · ${item.reason}`,
      ...(item.suggestedQuantity == null || item.suggestedQuantity <= 0 ? [] : [`Reposição sugerida: ${formatQty(item.suggestedQuantity)} ${item.item.unit}.`]),
      ...(item.pending.length ? [`Dados a revisar: ${item.pending.join(' ')}`] : []),
      item.item.referenceDate && item.item.referenceDate !== data.referenceDate
        ? `Saldo de ${formatDate(item.item.referenceDate)}. ${fonte}` : fonte,
    ].join('\n');
  }

  const parametro = data.parametersWithoutBalance?.find((p) => [p.code, p.erpCode, p.description].some(contem));
  if (parametro) {
    return [
      `*${parametro.description}* · ${parametro.code} · ERP ${parametro.erpCode}`,
      `Prazo de reposição: ${parametro.leadTimeDays == null ? 'a conferir' : `${parametro.leadTimeDays} dias`}. Estoque mínimo: ${formatQty(parametro.minimumStock)}.`,
      `Saldo indisponível no relatório de ${formatDate(data.referenceDate)}. A capacidade dos kits que usam esse item fica em aberto.`,
    ].join('\n');
  }
  if (consumos.test(texto) && pedeConsultaItemEstoque(texto)) {
    return `Para consultar a média mensal, informe o código ERP, o código auxiliar ou o nome completo de um produto ou material do relatório.\n\n${fonte}`;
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
