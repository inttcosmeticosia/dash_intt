import test from 'node:test';
import assert from 'node:assert/strict';
import { estoqueVazio, lerCargaInicial } from '../src/lib/estoque/carga-servidor';
import { analyzeKits, analyzeStock, isValidDate, mediaDeVendas, planKit, resolveComponent, validateStockData } from '../src/lib/estoque/calculos';
import { planoDeCompras } from '../src/lib/estoque/planejamento';
import { correspondeBuscaEstoque } from '../src/lib/estoque/busca';
import { pendenciasEstoque } from '../src/lib/estoque/pendencias';
import { aplicarCorrecoesIniciais } from '../src/lib/estoque/correcoes';
import { applyImport, parseCsv, parseNumber, parseRows, parseKitRows } from '../src/lib/estoque/importacao';
import { consultaEstoque, pedeConsultaItemEstoque } from '../src/lib/estoque/consulta-assistente';
import { isRascunhoKit, pedeCriacaoKit, rascunharKit } from '../src/lib/estoque/rascunho-kit';
import type { StockData, StockItem, StockKit } from '../src/lib/estoque/types';

function item(id: string, changes: Partial<StockItem> = {}): StockItem { return { id, code: id, erpCode: id, description: id, kind: 'acabado', group: 'Teste', unit: 'UN', stock: 100, physical: 100, reserved: 0, incoming: 0, monthlyAverage: 30, leadTimeDays: 30, minimumStock: 10, source: 'teste', ...changes }; }
function data(items: StockItem[], kits: StockKit[] = []): StockData { return { schemaVersion: 1, items, kits, referenceDate: '2026-12-10', updatedAt: '2026-12-14', settings: { safetyDays: 0, targetDays: 60, considerIncoming: false }, sources: [] }; }
function kit(id: string, productId: string | null, parts: [string, number][]): StockKit { return { id, description: id, productId, linkSource: productId ? 'manual' : null, components: parts.map(([code, quantity]) => ({ code, erpCode: code, description: code, quantity })) }; }

test('buscas de estoque aceitam nome parcial, acento, espaços no auxiliar e pontos no ERP', () => {
  assert.ok(correspondeBuscaEstoque('pump branco', 'CONJUNTO PUMP 15 ML BRANCO', 'PM0001'));
  assert.ok(correspondeBuscaEstoque('pm 0001', 'PM0001'));
  assert.ok(correspondeBuscaEstoque('990.001', '990001'));
  assert.ok(correspondeBuscaEstoque('EX0229-1', 'EX0229-1'));
  assert.ok(correspondeBuscaEstoque('menta etiqueta', 'ETIQUETA AROMA DE MÊNTA'));
  assert.equal(correspondeBuscaEstoque('pump vermelho', 'CONJUNTO PUMP BRANCO'), false);
});

test('o assistente confirma ambiguidades e mantém o mesmo resultado para nome completo ou código', () => {
  const estoque = data([
    item('P1', { monthlyAverage: 600 }),
    item('PM0001', { erpCode: '990001', kind: 'insumo', description: 'PUMP TESTE 15 ML BRANCO', stock: 100 }),
    item('PM0021', { erpCode: '990002', kind: 'insumo', description: 'PUMP TESTE COM PESCANTE BRANCO', stock: 999 }),
  ], [kit('K1', 'P1', [['990001', 2]])]);
  for (const q of ['Qual o consumo mensal de PM0001?', 'Qual o consumo mensal de PM 0001?', 'Qual o consumo mensal do ERP 990.001?', 'Quanto consumo por mês do pump teste 15 ml branco?']) {
    assert.match(consultaEstoque(estoque, q), /1\.200 UN\/mês/);
  }
  const ambigua = consultaEstoque(estoque, 'Quanto eu consumo de pump branco?');
  assert.match(ambigua, /mais de um item/);
  assert.match(ambigua, /990001/);
  assert.match(ambigua, /990002/);
  assert.doesNotMatch(ambigua, /1\.200 UN\/mês/);
  assert.match(consultaEstoque(estoque, 'Qual o consumo de PM9999 pump teste 15 ml branco?'), /Não encontrei o código/);
  assert.match(consultaEstoque(estoque, 'PUMP TESTE 15 ML BRANCO'), /Saldo disponível: 100/);
});

test('vínculos inferidos por nome são sinalizados e bloqueiam uma sugestão automática', () => {
  const estoque = data([item('P1', { monthlyAverage: 300 }), item('PM0001', { kind: 'insumo', stock: 1 })],
    [{ ...kit('K1', 'P1', [['PM0001', 1]]), linkSource: 'nome_exato_normalizado' }]);
  const [p] = planoDeCompras(estoque);
  assert.equal(p.analise.monthlyDemand, 300);
  assert.equal(p.analise.demandPartial, true);
  assert.equal(p.vinculosPorNome.length, 1);
  assert.equal(p.consumoPorNome, 300);
  assert.equal(p.qtd, null);
  assert.match(consultaEstoque(estoque, 'consumo mensal PM0001'), /inferidos por nome/);
});

test('importação preserva código de componente com sufixo e a IA distingue referência de saldo ausente', () => {
  const rows = [['KIT: 990010 - KIT EXEMPLO (9900)'], ['990.011', 'EX 02', 'DISPLAY EXEMPLO', '1'], ['EX0229-1']];
  const kits = parseKitRows(rows);
  assert.equal(kits[0].components[0].code, 'EX0229-1');
  const estoque = data([], kits);
  assert.equal(analyzeKits(estoque).get('990010')?.capacity, null);
  assert.match(consultaEstoque(estoque, 'Qual o saldo de EX0229-1?'), /saldo indisponível/);
  assert.equal(pendenciasEstoque(estoque).semSaldo.length, 1);
});

test('correção de composição da fonte preserva alterações manuais e não duplica componentes', () => {
  const oldKit = kit('K1', null, [['PM0001', 1]]);
  const antigo = data([item('PM0001', { kind: 'insumo' })], [oldKit]);
  const initial = data(antigo.items, [kit('K1', null, [['PM0001', 1], ['PM0002', 1]])]);
  initial.initialKitCorrections = [{ kitId: oldKit.id, before: oldKit.components }];
  const corrigido = aplicarCorrecoesIniciais(antigo, initial);
  assert.equal(corrigido.kits[0].components.length, 2);
  assert.equal(aplicarCorrecoesIniciais(corrigido, initial), corrigido);
  const manual = data(antigo.items, [kit('K1', null, [['PM0001', 3]])]);
  assert.equal(aplicarCorrecoesIniciais(manual, initial), manual);
});

test('relatório de pendências identifica apenas dados ausentes ou que precisam de confirmação', () => {
  const estoque = data([item('P1', { leadTimeDays: null }), item('PM0001', { kind: 'insumo', incoming: 5 })],
    [kit('K1', 'P1', [['PM0001', 1]]), kit('K2', null, [['PM0002', 1]]), kit('K3', null, [['PM0002', 2]])]);
  const pendencias = pendenciasEstoque(estoque);
  assert.equal(pendencias.semSaldo.length, 1);
  assert.deepEqual(pendencias.semSaldo[0].kits, ['K2', 'K3']);
  assert.equal(pendencias.vinculos.length, 2);
  assert.equal(pendencias.prazos.length, 1);
  assert.equal(pendencias.semDetalhePedido.length, 1);
  assert.match(consultaEstoque(estoque, 'Quais arquivos faltam para o estoque?'), /média de quatro meses já está/);
});

test('planejamento soma consumo confirmado, mostra estruturas pendentes e acompanha entrada em processo', () => {
  const estoque = data([item('P1', { monthlyAverage: 3000 }), item('PM0001', { kind: 'insumo', stock: 900, incoming: 5000, leadTimeDays: 20 })],
    [kit('K1', 'P1', [['PM0001', 2]]), kit('K2', null, [['PM0001', 1]])]);
  const [p] = planoDeCompras(estoque);
  assert.equal(p.analise.monthlyDemand, 6000);
  assert.equal(p.estruturas.length, 2);
  assert.equal(p.semVinculo.length, 1);
  assert.equal(p.minimo, 4000);
  assert.equal(p.maximo, 16000);
  assert.equal(p.cobertura, 4.5);
  assert.equal(p.qtd, null);
  assert.match(p.acao, /Cobrar entrega/);
  assert.match(consultaEstoque(estoque, 'Devo comprar o PM0001?'), /5\.000 UN/);
  assert.match(consultaEstoque(estoque, 'Quais estruturas usam o código PM0001?'), /K2/);
});

test('histórico mensal recalcula a média sem sobrescrever os saldos e distingue zero de ausência', () => {
  const estoque = data([item('P1', { monthlyAverage: 400, stock: 100 })]);
  const preview = parseRows(parseCsv('Produto ERP;Mês;Quantidade vendida\nP1;2026-10;0\nP1;2026-11;200'), 'vendas', 'vendas.csv', estoque);
  assert.deepEqual(preview.errors, []);
  const next = applyImport(estoque, preview, '2026-12-17');
  assert.equal(next.referenceDate, estoque.referenceDate);
  assert.equal(next.items[0].stock, 100);
  next.settings.salesMonths = 2;
  assert.equal(mediaDeVendas(next, next.items[0]).value, 100);
  next.settings.salesMonths = 3;
  assert.equal(mediaDeVendas(next, next.items[0]).value, null);
});

test('regras de caixas por produto e saída de linha preservam saldo e evitam consumo duplicado', () => {
  const estoque = data([item('P1', { monthlyAverage: 720 }), item('P2', { monthlyAverage: 720, noReplenishment: true }),
    item('CX0001', { kind: 'insumo' })], [kit('K2', 'P2', [['CX0001', 1]])]);
  const preview = parseRows(parseCsv('Produto ERP;Material ERP;Unidades por caixa\nP1;CX0001;72\nP2;CX0001;72'), 'caixas', 'caixas.csv', estoque);
  assert.deepEqual(preview.errors, []);
  const next = applyImport(estoque, preview, '2026-12-17');
  assert.equal(analyzeStock(next).items[1].status, 'sem_reposicao');
  assert.equal(analyzeStock(next).items[2].monthlyDemand, 10);
  next.kits.push(kit('K1', 'P1', [['CX0001', 1]]));
  assert.equal(analyzeStock(next).items[2].monthlyDemand, 720);
  assert.equal(analyzeStock(next).items[2].demandPartial, true);
});

test('carteira de pedidos aceita materiais distintos no mesmo pedido sem duplicar a entrada do relatório', () => {
  const estoque = data([item('P1', { monthlyAverage: 900 }), item('PM0001', { kind: 'insumo', stock: 100, incoming: 1000 }), item('PM0002', { kind: 'insumo' })],
    [kit('K1', 'P1', [['PM0001', 1], ['PM0002', 1]])]);
  const cabecalho = 'Identificação pedido;Item ERP;Fornecedor;Quantidade aberta;Previsão entrega';
  const preview = parseRows(parseCsv(cabecalho + '\nPC1;PM0001;Teste;1000;2026-12-20\nPC1;PM0002;Teste;500;2026-12-20'), 'pedidos', 'pedidos.csv', estoque);
  assert.deepEqual(preview.errors, []);
  const next = applyImport(estoque, preview, '2026-12-17');
  const [p] = planoDeCompras(next);
  assert.equal(p.entrada, 1000);
  assert.equal(p.totalPedidos, 1000);
  assert.equal(p.conferirPedidos, false);
  assert.equal(p.analise.suggestedQuantity, null);
  assert.equal(p.qtd, null);
  const semPedidos = applyImport(next, parseRows(parseCsv(cabecalho), 'pedidos', 'pedidos.csv', next), '2026-12-17');
  assert.deepEqual(semPedidos.purchases, []);
  assert.equal(semPedidos.items[1].incoming, 1000);
});

test('importação de vínculo usa ERP confirmado e rejeita duas estruturas para o mesmo produto', () => {
  const estoque = data([item('P1'), item('PM0001', { kind: 'insumo' })],
    [kit('K1', null, [['PM0001', 1]]), kit('K2', null, [['PM0001', 2]])]);
  const cabecalho = 'Kit ERP;Produto ERP';
  const preview = parseRows(parseCsv(cabecalho + '\nK1;P1'), 'vinculos', 'vinculos.csv', estoque);
  const next = applyImport(estoque, preview, '2026-12-17');
  assert.equal(next.kits[0].productId, 'P1');
  assert.equal(next.kits[1].productId, null);
  assert.equal(planoDeCompras(next)[0].analise.monthlyDemand, 30);
  assert.ok(parseRows(parseCsv(cabecalho + '\nK1;P1\nK2;P1'), 'vinculos', 'vinculos.csv', estoque).errors.length);
});

test('o chat reconhece o código do pump e responde o consumo mensal derivado das vendas', () => {
  const estoque = data([
    item('P1', { description: 'PRODUTO A', monthlyAverage: 300 }),
    item('P2', { description: 'PRODUTO B', monthlyAverage: 200 }),
    item('PM0001', { description: 'PUMP BRANCO', kind: 'insumo', stock: 1400 }),
  ], [
    kit('A', 'P1', [['PM0001', 2]]),
    kit('B', 'P2', [['PM0001', 1]]),
    kit('C', null, [['PM0001', 1]]),
  ]);
  const pergunta = 'Quantos pumps com o codigo PM0001 é minha media mensal, baseado na minha media de vendas de produtos cabados';
  assert.equal(pedeConsultaItemEstoque(pergunta.toLowerCase()), true);
  assert.equal(pedeConsultaItemEstoque('qual o consumo mensal do pm 0001?'), true);
  assert.equal(pedeConsultaItemEstoque('qual a media mensal de atendimentos desde 2026?'), false);
  const resposta = consultaEstoque(estoque, pergunta);
  assert.match(resposta, /800 UN\/mês/);
  assert.match(resposta, /300 vendidos\/mês × 2 por unidade = 600 UN\/mês/);
  assert.match(resposta, /Estimativa parcial/);
  assert.doesNotMatch(resposta, /1\.400/);
  assert.match(consultaEstoque(estoque, 'Qual o consumo mensal do código PM 0001?'), /800 UN\/mês/);
});

test('o chat informa média indisponível quando o produto vinculado está sem vendas cadastradas', () => {
  const pump = item('PM0001', { kind: 'insumo' });
  const estoque = data([pump, item('P1', { monthlyAverage: null })], [kit('A', 'P1', [['PM0001', 2]])]);
  const resposta = consultaEstoque(estoque, 'Qual o consumo mensal do PM0001?');
  assert.match(resposta, /faltam composições vinculadas a produtos com média de vendas cadastrada/);
  assert.doesNotMatch(resposta, /0 UN\/mês/);
});

test('explica como usar a página de estoque e mantém o resumo para perguntas de prioridade', () => {
  const estoque = data([item('P1', { stock: 0 }), item('P2', { stock: 0 })]);
  const guia = consultaEstoque(estoque, 'como funciona essa pagina de estoque e reposição?');
  assert.match(guia, /Como ler esta tela/);
  assert.match(guia, /Calcular faltas/);
  assert.match(guia, /Importações/);
  assert.doesNotMatch(guia, /Entre .* itens/);
  assert.match(consultaEstoque(estoque, 'Como ler esta tela?'), /Visão geral/);
  assert.match(consultaEstoque(estoque, 'Como funciona o ponto de pedido?'), /consumo esperado durante o prazo/);
  assert.match(consultaEstoque(estoque, 'O que precisa de atenção no estoque?'), /2 estão críticos/);
});

test('lista kits com falta confirmada e contabiliza o saldo desconhecido separadamente', () => {
  const material = item('VALVULA', { kind: 'insumo', stock: -33 });
  const estoque = data([material], [
    { ...kit('100001', null, [['VALVULA', 1]]), description: 'KIT TESTE MENTA' },
    { ...kit('100002', null, [['FRASCO', 1]]), description: 'KIT TESTE MORANGO' },
  ]);
  const faltas = consultaEstoque(estoque, 'Quais kits tão faltando material?');
  assert.match(faltas, /lote de \*1 kit por composição\*/);
  assert.match(faltas, /Com falta confirmada\* · 1 composição/);
  assert.match(faltas, /Com saldo a conferir\* · 1 composição/);
  assert.match(faltas, /KIT TESTE MENTA — VALVULA: faltam 34 UN/);
  assert.doesNotMatch(faltas, /KIT TESTE MORANGO/);

  const lote = consultaEstoque(estoque, 'O que falta no kit 100001 para um lote de 35?');
  assert.match(lote, /faltam 68 UN/);
  const semSaldo = consultaEstoque(estoque, 'Quais kits estão com saldo a conferir?');
  assert.match(semSaldo, /KIT TESTE MORANGO — Saldo não identificado/);
  assert.doesNotMatch(semSaldo, /KIT TESTE MENTA/);
});

test('explica a situação crítica com o motivo registrado na análise do item', () => {
  const estoque = data([item('P1', { description: 'PRODUTO DE TESTE', stock: 4130, minimumStock: 5000, monthlyAverage: 4500 })]);
  const resposta = consultaEstoque(estoque, 'Por que tem item crítico?');
  assert.match(resposta, /1 item crítico/);
  assert.match(resposta, /PRODUTO DE TESTE/);
  assert.match(resposta, /4\.130 UN em estoque. O mínimo cadastrado é 5\.000 UN/);
});

test('simula o lote escrito em milhares e informa a capacidade e o material que falta', () => {
  const estoque = data([
    item('FRASCO', { kind: 'insumo', stock: 7000 }),
    item('ETIQUETA', { kind: 'insumo', stock: 13763 }),
  ], [{ ...kit('AMOSTRA', null, [['FRASCO', 1], ['ETIQUETA', 2]]), description: 'Exemplo de Simulação Menta' }]);
  const inicial = consultaEstoque(estoque, 'Quantos consigo montar do kit Exemplo de Simulação Menta?');
  assert.match(inicial, /Capacidade estimada: 6\.881 kits/);
  for (const pergunta of [
    'Quantos consigo montar do kit Exemplo de Simulação Menta e o que falta se eu pedir 7 mil kits?',
    'E se eu pedir 7 mil?',
    'E para sete mil?',
    'E para 7.000?',
  ]) {
    const resposta = consultaEstoque(estoque, pergunta, inicial);
    assert.match(resposta, /lote de 7\.000/);
    assert.match(resposta, /Capacidade estimada: 6\.881 kits/);
    assert.match(resposta, /ETIQUETA: faltam 237 UN/);
  }
});

test('carga inicial do servidor pode ser carregada com ou sem base privada', async () => {
  const seed = await lerCargaInicial() ?? estoqueVazio();
  assert.equal(validateStockData(seed), true);
  const result = analyzeStock(seed);
  assert.equal(result.items.length, seed.items.length);
  for (const a of result.items) {
    if (a.demandPartial) { assert.equal(a.suggestedQuantity, null); assert.equal(a.orderDate, null); }
    assert.notEqual(a.coverageDays, Infinity);
  }
});

test('códigos auxiliares parecidos preservam os estoques e o ID ERP correto', () => {
  const primeiro = item('A', { kind: 'insumo', code: 'CX 01', erpCode: '100001', stock: 240 });
  const segundo = item('B', { kind: 'insumo', code: 'CX01', erpCode: '100002', stock: 120 });
  const componente = { code: 'CX01', description: '', quantity: 1 };
  assert.equal(resolveComponent({ ...componente, erpCode: primeiro.erpCode }, [primeiro, segundo])?.stock, 240);
  assert.equal(resolveComponent({ ...componente, erpCode: segundo.erpCode }, [primeiro, segundo])?.stock, 120);
  assert.equal(resolveComponent({ ...componente, erpCode: 'inexistente' }, [primeiro, segundo]), null);
});

test('fórmulas reproduzem estoque máximo e ponto de pedido da planilha', () => {
  const d = data([item('P', { monthlyAverage: 300, stock: 400, leadTimeDays: 20, minimumStock: 100 })]);
  const a = analyzeStock(d).items[0];
  assert.equal(a.coverageDays, 40); assert.equal(a.reorderPoint, 300); assert.equal(a.targetStock, 900); assert.equal(a.suggestedQuantity, 500); assert.equal(a.orderDate, '2026-12-20');
  d.settings.safetyDays = 5;
  assert.equal(analyzeStock(d).items[0].reorderPoint, 350);
});

test('item abaixo do mínimo explica o alerta mesmo com 45 dias de estoque e não projeta data passada', () => {
  const base = data([item('P', { stock: 3, monthlyAverage: 2, leadTimeDays: 20, minimumStock: 300 })]);
  const analysis = analyzeStock(base).items[0];

  assert.equal(analysis.status, 'critico');
  assert.equal(analysis.coverageDays, 45);
  assert.match(analysis.reason, /mínimo cadastrado é 300 UN/);
  assert.equal(analysis.orderDate, null);
});

test('saldo que já atingiu o nível de reposição mostra o motivo sem sugerir uma data passada', () => {
  const base = data([item('P', { stock: 35, monthlyAverage: 30, leadTimeDays: 30, minimumStock: 10 })]);
  const analysis = analyzeStock(base).items[0];

  assert.equal(analysis.status, 'repor');
  assert.match(analysis.reason, /atingiu o nível de reposição/);
  assert.equal(analysis.orderDate, null);
});

test('o consumo de um insumo soma vendas × quantidade dos dois produtos', () => {
  const d = data([item('P1', { monthlyAverage: 100 }), item('P2', { monthlyAverage: 200 }), item('BOMBA', { kind: 'insumo', monthlyAverage: null, stock: 500 })], [kit('K1', 'P1', [['BOMBA', 2]]), kit('K2', 'P2', [['BOMBA', 3]])]);
  const a = analyzeStock(d).items[2]; assert.equal(a.monthlyDemand, 800); assert.equal(a.consumers.length, 2); assert.equal(a.demandPartial, false); assert.equal(a.suggestedQuantity, 1910);
  assert.equal(analyzeKits(d).get('K1')?.capacity, 250);
  assert.equal(analyzeKits(d).get('K2')?.capacity, 166);
});

test('subkits e materiais repetidos são expandidos e agregados', () => {
  const d = data([item('P'), item('X', { kind: 'insumo', stock: 35 })], [kit('K', 'P', [['SUB', 2], ['X', 1]]), kit('SUB', null, [['X', 3]])]);
  const a = analyzeKits(d).get('K')!; assert.deepEqual(a.leaves, [{ itemId: 'X', quantity: 7 }]); assert.equal(a.capacity, 5);
});

test('composição circular e componente ausente bloqueiam capacidade', () => {
  const d = data([], [kit('K1', null, [['K2', 1]]), kit('K2', null, [['K1', 1]]), kit('K3', null, [['FALTA', 1]])]);
  for (const a of analyzeKits(d).values()) { assert.equal(a.capacity, null); assert.ok(a.issues.length); }
});

test('lote sinaliza a falta conhecida mesmo com outro saldo não identificado', () => {
  const valve = item('VALVULA', { kind: 'insumo', stock: -33, incoming: 400 });
  const d = data([valve], [
    kit('KIT', null, [['VALVULA', 1], ['FRASCO', 1]]),
  ]);
  d.settings.considerIncoming = true;
  const analysis = analyzeKits(d).get('KIT')!;
  const result = planKit(analysis, new Map([[valve.id, valve]]), 10);

  assert.equal(analysis.capacity, null);
  assert.match(analysis.issues[0], /FRASCO/);
  assert.deepEqual(result.shortages.map(({ required, shortage }) => ({ required, shortage })), [
    { required: 10, shortage: 43 },
  ]);
});

test('quantidade fracionária com saldo exato não gera falta nem reduz a capacidade', () => {
  const filling = item('GRANEL', { kind: 'insumo', stock: 0.3, unit: 'KG' });
  const d = data([filling], [kit('KIT', null, [['GRANEL', 0.1]])]);
  const analysis = analyzeKits(d).get('KIT')!;
  const items = new Map([[filling.id, filling]]);

  assert.equal(analysis.capacity, 3);
  assert.equal(planKit(analysis, items, 3).shortages.length, 0);
  assert.equal(planKit(analysis, items, 4).shortages.length, 1);
});

test('kit sem vínculo bloqueia recomendação do material compartilhado', () => {
  const d = data([item('P'), item('X', { kind: 'insumo' })], [kit('K1', 'P', [['X', 1]]), kit('K2', null, [['X', 1]])]);
  const a = analyzeStock(d).items[1]; assert.equal(a.demandPartial, true); assert.equal(a.suggestedQuantity, null);
});

test('estruturas duplicadas para um produto não geram consumo subestimado', () => {
  const d = data([item('P'), item('X', { kind: 'insumo' })], [kit('K1', 'P', [['X', 1]]), kit('K2', 'P', [['X', 2]])]);
  const result = analyzeStock(d); assert.equal(result.items[1].demandPartial, true); assert.equal(result.items[1].suggestedQuantity, null); assert.ok(result.issues.length);
});

test('média ausente difere de média zero; saldo negativo continua crítico', () => {
  const result = analyzeStock(data([item('A', { monthlyAverage: null }), item('B', { monthlyAverage: 0 }), item('C', { monthlyAverage: null, stock: -10 })])).items;
  assert.equal(result[0].status, 'pendente'); assert.equal(result[0].suggestedQuantity, null);
  assert.equal(result[1].status, 'sem_consumo'); assert.equal(result[1].coverageDays, null);
  assert.equal(result[2].status, 'critico');
});

test('entrada em processo só altera a análise quando habilitada', () => {
  const d = data([item('P', { stock: 20, incoming: 80 })]);
  assert.equal(analyzeStock(d).items[0].coverageDays, 20);
  d.settings.considerIncoming = true; assert.equal(analyzeStock(d).items[0].coverageDays, 100);
});

test('CSV mantém decimal brasileiro, milhares, aspas e quebras internas', () => {
  assert.equal(parseNumber('1.397'), 1397); assert.equal(parseNumber('1.234,56'), 1234.56); assert.equal(parseNumber(1.397), 1.397); assert.equal(parseNumber(''), null);
  assert.deepEqual(parseCsv('Código;Descrição;Estoque\r\nP1;"Produto; com ""aspas""\nsegunda linha";"1.234,56"'), [['Código', 'Descrição', 'Estoque'], ['P1', 'Produto; com "aspas"\nsegunda linha', '1.234,56']]);
  assert.throws(() => parseCsv('A;"não fechou'));
});

test('importação é idempotente por ERP e preserva itens ausentes', () => {
  const d = data([item('acabado:123456', { code: 'ABC-A', erpCode: '123456' }), item('OUTRO')]);
  const rows = parseCsv('Código;Descrição;Código ERP;Tipo;Estoque real;Média mensal;Prazo dias;Estoque mínimo\nABC-A;Novo nome;123456;acabado;500;100;10;20');
  const p = parseRows(rows, 'auto', 'modelo.csv', d); assert.deepEqual(p.errors, []); assert.equal(p.items.length, 1);
  const first = applyImport(d, p, '2026-12-14'); const second = applyImport(first, p, '2026-12-14');
  assert.equal(second.items.length, 2); assert.equal(second.items[0].stock, 500); assert.equal(second.items[1].stock, 100);
});

test('ERP novo com auxiliar repetido vira item separado sem sobrescrever o antigo', () => {
  const d = data([item('acabado:123456', { code: 'P1', erpCode: '123456' })]);
  const p = parseRows(parseCsv('Código;Descrição;Código ERP;Estoque\nP1;Outro ERP;654321;500'), 'acabado', 'novo.csv', d);
  const next = applyImport(d, p, '2026-12-14'); assert.equal(next.items.length, 2); assert.equal(next.items[0].stock, 100);
});

test('saldo inválido e posições incompletas impedem importação parcial', () => {
  const d = data([]);
  const p = parseRows(parseCsv('Código;Descrição;Estoque\nP1;A;erro'), 'acabado', 'arquivo.csv', d);
  assert.ok(p.errors.length); assert.throws(() => applyImport(d, p, '2026-12-14')); assert.equal(d.items.length, 0);
  const incomplete = parseRows([['P1', '123456-Produto', 'UN', '10']], 'acabado', 'posição.csv', d); assert.ok(incomplete.errors.length);
});

test('IDs duplicados conflitantes e datas impossíveis são rejeitados', () => {
  const d = data([]); const p = parseRows(parseCsv('Código;Descrição;Estoque\nP1;A;10\nP1;B;20'), 'acabado', 'duplicado.csv', d);
  assert.throws(() => applyImport(d, p, '2026-12-14'), /conflitantes/);
  assert.equal(isValidDate('2026-02-30'), false); assert.throws(() => applyImport(d, { ...p, items: [] }, '2026-02-30'));
});

test('backups malformados não quebram a tela e não aceitam vínculos inválidos', () => {
  for (const value of [null, {}, { ...data([]), items: [null] }, { ...data([]), kits: [null] }, { ...data([]), sources: [null] }, { ...data([]), items: [item('X'), item('X')] }, data([item('A')], [kit('K', 'inexistente', [])])]) assert.equal(validateStockData(value), false);
});

test('consumo muito pequeno não causa exceção por data fora do intervalo', () => {
  const result = analyzeStock(data([item('A', { monthlyAverage: 0.000000001, stock: 1e10 })])); assert.equal(result.items[0].orderDate, null);
});

test('entrada negativa da fonte não reduz artificialmente o saldo e bloqueia sugestão', () => {
  const d = data([item('A', { incoming: -50 })]); d.settings.considerIncoming = true;
  const a = analyzeStock(d).items[0]; assert.equal(a.coverageDays, 100); assert.equal(a.suggestedQuantity, null); assert.ok(a.pending.some((s) => s.includes('negativa')));
});

test('importação parcial preserva a data dos saldos que não foram atualizados', () => {
  const d = data([item('P1'), item('P2')]);
  const p = parseRows(parseCsv('Código;Descrição;Estoque\nP1;P1;200'), 'acabado', 'novo.csv', d);
  const result = applyImport(d, p, '2026-12-14');
  assert.equal(result.items[0].referenceDate, '2026-12-14'); assert.equal(result.items[1].referenceDate, '2026-12-10');
  assert.equal(analyzeStock(result).items[1].orderDate, analyzeStock(d).items[1].orderDate);
});

test('importar somente parâmetros preserva os dados do relatório e sinaliza códigos ausentes', () => {
  const original = item('X', { kind: 'insumo', stock: 300, monthlyAverage: 30, source: 'relatorio.csv' });
  const d = data([original]);
  const p = parseRows(parseCsv('Código;Descrição;Estoque;Média mensal;Unidade;Grupo;Prazo dias;Estoque mínimo\nX;Material;999;80;KG;Outro;45;100\nZ;Ausente;999;80;KG;Outro;45;100'), 'parametros', 'parametros.csv', d);
  assert.deepEqual(p.errors, []);
  assert.equal(p.warnings.length, 1);
  assert.match(p.warnings[0], /parâmetros de Z ignorados/);
  const result = applyImport(d, p, '2026-12-14');
  assert.deepEqual(result.items, [{
    ...original, referenceDate: '2026-12-10', leadTimeDays: 45, minimumStock: 100, parameterSource: 'parametros.csv',
  }]);
  assert.equal(result.referenceDate, '2026-12-10');
});

test('uma estrutura explícita importada substitui o vínculo sem duplicar consumo', () => {
  const d = data([item('P'), item('X', { kind: 'insumo' })], [kit('ANTIGA', 'P', [['X', 1]])]);
  const result = applyImport(d, { name: 'nova.xlsx', mode: 'planilha', items: [], kits: [kit('NOVA', 'P', [['X', 2]])], warnings: [], errors: [] }, '2026-12-10');
  assert.equal(result.kits.find((k) => k.id === 'ANTIGA')!.productId, null); assert.equal(result.kits.find((k) => k.id === 'NOVA')!.productId, 'P');
});

test('parâmetros confirmados sem saldo são usados quando o ERP entra no relatório', () => {
  const original = data([], [kit('KIT', null, [['100220', 2]])]);
  original.parametersWithoutBalance = [{
    code: 'IN0115', erpCode: '100220', description: 'CAPSULAS ORGASTIC',
    leadTimeDays: 30, minimumStock: 1000, parameterSource: 'planilha.xlsx',
  }];
  assert.equal(validateStockData(original), true);
  assert.equal(analyzeKits(original).get('KIT')?.capacity, null);

  const preview = parseRows(parseCsv('Código;Código ERP;Descrição;Estoque\nIN0115;100220;CAPSULAS ORGASTIC;8'), 'acabado', 'saldo.csv', original);
  const updated = applyImport(original, preview, '2026-12-15');
  assert.equal(updated.items.length, 1);
  assert.equal(updated.items[0].stock, 8);
  assert.equal(updated.items[0].leadTimeDays, 30);
  assert.equal(updated.items[0].minimumStock, 1000);
  assert.equal(analyzeKits(updated).get('KIT')?.capacity, 4);
});

test('o assistente prepara uma composição por código ERP, código auxiliar e quantidade', () => {
  const materiais = [
    item('V', { description: 'VÁLVULA PRETA', code: 'VL0001', erpCode: '100588', unit: 'UNI' }),
    item('F', { description: 'FRASCO FLACONETE', code: 'FR0012', erpCode: '100575', unit: 'UN' }),
  ];
  const mensagem = 'Crie um kit chamado Amostra com 2 do ERP 100588 e 1 do código FR0012';
  assert.equal(pedeCriacaoKit(mensagem), true);
  assert.equal(pedeCriacaoKit('Quanto falta para montar 35 kits?'), false);
  const { rascunho } = rascunharKit(mensagem, materiais);
  assert.ok(isRascunhoKit(rascunho));
  assert.equal(rascunho.nome, 'Amostra');
  assert.deepEqual(rascunho.componentes.map((p) => [p.itemId, p.quantity]), [['V', 2], ['F', 1]]);
});

test('o assistente pede correção de materiais e unidades sem produzir um rascunho parcial', () => {
  const materiais = [
    item('F', { code: 'FR0012', erpCode: '100575', unit: 'UN' }),
    item('X', { code: 'FR0012', erpCode: '100576', unit: 'UN' }),
  ];
  const ambiguo = rascunharKit('Kit Amostra: FR0012 × 1; FR0000 × 1', materiais);
  assert.equal(ambiguo.rascunho, undefined);
  assert.match(ambiguo.texto, /mais de um item/);
  assert.match(ambiguo.texto, /Não encontrei “FR0000”/);
  const unidade = rascunharKit('Crie um kit chamado Amostra com 2 ml de ERP 100575', materiais);
  assert.equal(unidade.rascunho, undefined);
  assert.match(unidade.texto, /em UN/);
});
