import { isValidDate, normalizeCode, normalizeText, validateStockData } from './calculos';
import type { ImportPreview, ItemKind, StockData, StockItem, StockKit } from './types';

type Cell = string | number | boolean | Date | null | undefined;
export type ImportKind = 'auto' | 'acabado' | 'insumo' | 'kits' | 'parametros' | 'vendas' | 'vinculos' | 'pedidos' | 'caixas';
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
const text = (v: Cell) => v == null ? '' : String(v).trim();
const key = (v: Cell) => normalizeText(text(v)).replace(/[^a-z0-9]/g, '');

export function parseNumber(value: Cell): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  let s = text(value).replace(/\s/g, '');
  if (!s || s.startsWith('=') || !/^-?[\d.,]+$/.test(s)) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const result = Number(s);
  return Number.isFinite(result) ? result : null;
}

/** CSV com campos entre aspas, aspas escapadas e quebras de linha internas. */
export function parseCsv(source: string): string[][] {
  const first = source.replace(/^\uFEFF/, '').split(/\r?\n/).find((line) => line.trim()) ?? '';
  const separator = first.split(';').length >= first.split(',').length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  const s = source.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') {
      if (quoted && s[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === separator && !quoted) { row.push(field); field = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (quoted) throw new Error('CSV com aspas não fechadas. Revise o arquivo antes de importar.');
  if (field || row.length) { row.push(field); rows.push(row); }
  if (rows.length > 100000) throw new Error('O arquivo excede o limite de 100 mil linhas.');
  return rows;
}

function findExisting(data: StockData, kind: ItemKind, rawCode: string, erpCode = '') {
  if (erpCode) {
    const exact = data.items.filter((i) => i.kind === kind && i.erpCode === erpCode);
    if (exact.length === 1) return exact[0];
    return undefined;
  }
  const exact = data.items.filter((i) => i.kind === kind && i.code.toUpperCase() === rawCode.toUpperCase());
  if (exact.length === 1) return exact[0];
  const normalized = data.items.filter((i) => i.kind === kind && normalizeCode(i.code) === normalizeCode(rawCode));
  return normalized.length === 1 ? normalized[0] : undefined;
}

function positionItem(values: Cell[], kind: ItemKind, group: string, source: string, data: StockData, row: number): StockItem | null {
  const v = values.map(text).filter(Boolean);
  if (v.length !== 9 || !/^[A-Z0-9][A-Z0-9 _.-]*$/i.test(v[0]) || !/^\d{6}-/.test(v[1]) || !/^Compra:/i.test(v[5])) return null;
  const erpCode = v[1].slice(0, 6), existing = findExisting(data, kind, v[0], erpCode);
  const nums = [v[3], v[4], v[5].replace(/^Compra:\s*/i, ''), v[6], v[8]].map(parseNumber);
  if (nums.some((n) => n == null)) throw new Error(`Linha ${row}: saldo ou média inválidos para ${v[0]}.`);
  return {
    ...existing,
    id: existing?.id ?? `${kind}:${erpCode}`, code: v[0], erpCode, description: v[1].slice(7).trim(), kind, group, unit: v[2],
    physical: nums[0]!, reserved: nums[1]!, incoming: nums[2]!, stock: nums[3]!, monthlyAverage: kind === 'acabado' ? nums[4]! : null,
    leadTimeDays: existing?.leadTimeDays ?? null, minimumStock: existing?.minimumStock ?? null, source, sourceRow: row,
    parameterSource: existing?.parameterSource,
  };
}

const modosPlanejamento: ImportKind[] = ['vendas', 'vinculos', 'pedidos', 'caixas'];

function parsePlanejamento(rows: Cell[][], mode: ImportKind, name: string, data: StockData): ImportPreview {
  const preview: ImportPreview = { name, mode, items: [], kits: [], warnings: [], errors: [] };
  const columns = mode === 'vendas' ? ['produtoerp', 'mes', 'quantidadevendida']
    : mode === 'vinculos' ? ['kiterp', 'produtoerp']
    : mode === 'pedidos' ? ['identificacaopedido', 'itemerp', 'fornecedor', 'quantidadeaberta', 'previsaoentrega']
    : ['produtoerp', 'materialerp', 'unidadesporcaixa'];
  const header = rows.findIndex(row => columns.every(c => row.map(key).includes(c)));
  if (header === -1) {
    preview.errors.push('Colunas do planejamento não reconhecidas. Use o modelo desta importação.');
    return preview;
  }
  const indexes = rows[header].map(key);
  if (mode === 'pedidos') preview.purchases = [];
  const sales = new Map<string, StockItem>();
  const seen = new Set<string>();
  const resolve = (erp: string, kind?: ItemKind) => {
    const found = data.items.filter(i => i.erpCode === erp && (!kind || i.kind === kind));
    return erp && found.length === 1 ? found[0] : undefined;
  };
  const iso = (value: Cell) => value instanceof Date ? value.toISOString().slice(0, 10) : text(value);
  for (let index = header + 1; index < rows.length; index++) {
    const row = rows[index];
    if (!row.some(c => text(c))) continue;
    const value = (c: string) => row[indexes.indexOf(c)];
    const error = (msg: string) => preview.errors.push(`Linha ${index + 1}: ${msg}`);
    if (mode === 'vendas') {
      const product = resolve(text(value('produtoerp')), 'acabado');
      const month = iso(value('mes')).match(/^\d{4}-(?:0[1-9]|1[0-2])(?:-01)?$/)?.[0]?.slice(0, 7);
      const qty = parseNumber(value('quantidadevendida'));
      if (!product || !month || qty == null || qty < 0) { error('produto, mês (AAAA-MM) ou quantidade inválidos.'); continue; }
      const id = JSON.stringify([product.id, month]);
      const item = sales.get(product.id) ?? { ...product, salesByMonth: { ...product.salesByMonth } };
      if (seen.has(id) && item.salesByMonth![month] !== qty) { error('vendas conflitantes para o mesmo produto e mês.'); continue; }
      seen.add(id); item.salesByMonth![month] = qty; sales.set(product.id, item);
    } else if (mode === 'vinculos') {
      const kit = data.kits.find(k => k.id === text(value('kiterp')));
      const produto = resolve(text(value('produtoerp')), 'acabado');
      if (!kit || !produto) { error('kit ou produto acabado não identificado por código ERP.'); continue; }
      if (preview.kits.some(k => k.id === kit.id || k.productId === produto.id)) { error('mais de um vínculo para o kit ou produto.'); continue; }
      preview.kits.push({ ...kit, productId: produto.id, productCode: produto.code, linkSource: 'vinculo_erp_confirmado' });
    } else if (mode === 'pedidos') {
      const item = resolve(text(value('itemerp')));
      const id = text(value('identificacaopedido'));
      const quantity = parseNumber(value('quantidadeaberta'));
      const supplier = text(value('fornecedor'));
      const expectedDate = iso(value('previsaoentrega')) || null;
      const chave = JSON.stringify([id, item?.id]);
      if (!item || !id || quantity == null || quantity <= 0 || (expectedDate && !isValidDate(expectedDate)) || seen.has(chave)) {
        error('pedido, código ERP, quantidade aberta ou data inválidos/duplicados.'); continue;
      }
      seen.add(chave);
      (preview.purchases ??= []).push({ id, itemId: item.id, quantity, supplier, expectedDate });
    } else {
      const produto = resolve(text(value('produtoerp')), 'acabado');
      const material = resolve(text(value('materialerp')), 'insumo');
      const unitsPerBox = parseNumber(value('unidadesporcaixa'));
      const id = JSON.stringify([produto?.id, material?.id]);
      if (!produto || !material || unitsPerBox == null || !Number.isInteger(unitsPerBox) || unitsPerBox < 1 || seen.has(id)) {
        error('produto, caixa ou unidades por caixa inválidos/duplicados.'); continue;
      }
      seen.add(id);
      (preview.cartons ??= []).push({ productId: produto.id, itemId: material.id, unitsPerBox });
    }
  }
  preview.items = [...sales.values()];
  if (!preview.items.length && !preview.kits.length && !preview.purchases && !preview.cartons?.length && !preview.errors.length) preview.errors.push('Nenhuma linha válida encontrada.');
  if (mode === 'vinculos' && preview.kits.some(k => data.kits.some(old => old.id !== k.id && old.productId === k.productId))) {
    preview.warnings.push('Os vínculos informados substituem a associação anterior de cada produto. As outras estruturas permanecem para conferência.');
  }
  if (mode === 'pedidos') preview.warnings.push('Envie a carteira completa de pedidos em aberto. A importação substitui os detalhes dos pedidos; os saldos e entradas do relatório continuam como estavam.');
  return preview;
}

export function parseKitRows(rows: Cell[][]): StockKit[] {
  const kits: StockKit[] = [];
  let kit: StockKit | undefined;
  let pending: StockKit['components'][number] | undefined;
  for (let index = 0; index < rows.length; index++) {
    const cells = rows[index].map(text).filter(Boolean);
    if (!cells.length) continue;
    const header = cells[0].match(/^KIT:\s*(\d+)\s*-\s*(.*?)\s*\(([^)]+)\)\s*$/);
    if (header) {
      if (pending) throw new Error(`Componente incompleto no kit ${kit?.id}, linha ${index + 1}.`);
      kit = { id: header[1], description: header[2], productCode: header[3], productId: null, linkSource: null, components: [] };
      kits.push(kit); pending = undefined; continue;
    }
    if (!kit) continue;
    if (/^\d{3}\.\d{3}$/.test(cells[0]) && cells.length >= 3) {
      if (pending) throw new Error(`Componente incompleto no kit ${kit.id}, linha ${index + 1}.`);
      const quantity = parseNumber(cells[cells.length - 1]);
      if (quantity == null || quantity <= 0) throw new Error(`Quantidade inválida no kit ${kit.id}, linha ${index + 1}.`);
      pending = { erpCode: cells[0].replace('.', ''), code: '', description: cells[cells.length - 2], quantity, sourceRow: index + 1 };
    } else if (pending && /^[A-Z][A-Z0-9 _.-]*$/i.test(cells[0])) {
      pending.code = cells[0]; kit.components.push(pending); pending = undefined;
    }
  }
  if (pending) throw new Error(`Componente incompleto no kit ${kit?.id}.`);
  if (new Set(kits.map((k) => k.id)).size !== kits.length) throw new Error('Há IDs de kits duplicados no arquivo.');
  if (kits.some((k) => !k.components.length)) throw new Error('Há kits sem componentes legíveis. Confira o formato do relatório.');
  return kits;
}

const columnAliases = {
  code: ['codproduto', 'codinsumo', 'codigo', 'sku', 'produto'], description: ['descricao', 'descricaoproduto', 'nome'],
  erpCode: ['iderp', 'idinterno', 'codigointernodoerp', 'codigoerp'], stock: ['estoque', 'estoquereal', 'saldo'], physical: ['estoquefisico'],
  reserved: ['saidareservada', 'reservado'], incoming: ['entradaemprocesso', 'entrada', 'compras'], group: ['grupo', 'categoria'],
  unit: ['unidade', 'un'], monthlyAverage: ['mediadevenda', 'mediamensal', 'vendasmediault4meses', 'media'],
  leadTimeDays: ['leadtime', 'leadtimeenvase', 'prazodereposicao', 'prazodias'], minimumStock: ['estoqueminimo', 'estoqueseguranca', 'minimo'], kind: ['tipo'],
};
const parameterFields = ['leadTimeDays', 'minimumStock'] as const;

function parseTable(rows: Cell[][], mode: ImportKind, source: string, data: StockData, result: ImportPreview, sheetName = '') {
  const headerIndex = rows.findIndex((row) => row.some((c) => columnAliases.code.includes(key(c))) && row.some((c) => columnAliases.description.includes(key(c))));
  if (headerIndex < 0) return;
  const header = rows[headerIndex].map(key);
  const columns = Object.fromEntries(Object.entries(columnAliases).map(([name, aliases]) => [name, header.findIndex((c) => aliases.includes(c))]));
  const sheetKey = key(sheetName);
  for (let index = headerIndex + 1; index < rows.length; index++) {
    const row = rows[index], get = (name: keyof typeof columnAliases) => row[columns[name]];
    const rawCode = text(get('code'));
    if (!rawCode || /^(total|subtotal)$/i.test(rawCode)) continue;
    if (!/^[A-Z0-9][A-Z0-9 _.-]*$/i.test(rawCode)) { result.errors.push(`Linha ${index + 1}: código inválido.`); continue; }
    const sameCode = data.items.filter((i) => i.code.toUpperCase() === rawCode.toUpperCase());
    const inferred = sameCode.length === 1 ? sameCode[0].kind : undefined;
    const kind: ItemKind = mode === 'insumo' || sheetKey === 'insumos' || key(get('kind')) === 'insumo' ? 'insumo' : mode === 'acabado' || key(get('kind')) === 'acabado' ? 'acabado' : inferred ?? 'acabado';
    let erpCode = text(get('erpCode')), description = text(get('description'));
    const descMatch = description.match(/^(\d{6})-(.*)$/);
    if (descMatch) { erpCode = erpCode || descMatch[1]; description = descMatch[2]; }
    const existing = findExisting(data, kind, rawCode, erpCode);
    if (mode === 'parametros') {
      const fields = parameterFields.filter((field) => text(get(field)));
      if (!fields.length) continue;
      if (!existing) {
        result.warnings.push(`Linha ${index + 1}: parâmetros de ${rawCode} ignorados porque não há cadastro único na base. Confira o código ERP.`);
        continue;
      }
      const item = { ...existing, parameterSource: source };
      for (const field of fields) {
        const value = parseNumber(get(field));
        if (value == null || value < 0) result.errors.push(`Linha ${index + 1}: ${field === 'leadTimeDays' ? 'prazo de reposição' : 'estoque mínimo'} inválido em ${rawCode}.`);
        else item[field] = value;
      }
      result.items.push(item);
      continue;
    }
    const stock = parseNumber(get('stock')) ?? existing?.stock;
    if (stock == null) { result.errors.push(`Linha ${index + 1}: informe estoque para ${rawCode}.`); continue; }
    const item: StockItem = existing ? { ...existing } : { id: `${kind}:${erpCode || normalizeCode(rawCode)}`, code: rawCode, erpCode, description, kind, group: 'Sem grupo', unit: 'UN', stock, physical: stock, reserved: 0, incoming: 0, monthlyAverage: null, leadTimeDays: null, minimumStock: null, source };
    item.code = rawCode; item.description = description || item.description; item.erpCode = erpCode || item.erpCode;
    for (const field of ['stock', 'physical', 'reserved', 'incoming', 'monthlyAverage', 'leadTimeDays', 'minimumStock'] as const) {
      if (columns[field] < 0 || !text(get(field))) continue;
      const n = parseNumber(get(field));
      if (n == null || (field !== 'stock' && field !== 'physical' && n < 0)) { result.errors.push(`Linha ${index + 1}: ${field} inválido em ${rawCode}.`); continue; }
      item[field] = n;
    }
    item.group = text(get('group')) || item.group; item.unit = text(get('unit')) || item.unit;
    item.source = source; item.sourceRow = index + 1;
    if (columns.leadTimeDays >= 0 || columns.minimumStock >= 0) item.parameterSource = source;
    result.items.push(item);
  }
}

export function parseRows(rows: Cell[][], mode: ImportKind, name: string, data: StockData): ImportPreview {
  if (modosPlanejamento.includes(mode)) return parsePlanejamento(rows, mode, name, data);
  const preview: ImportPreview = { name, mode, items: [], kits: [], warnings: [], errors: [] };
  if (mode === 'parametros') {
    parseTable(rows, mode, name, data, preview);
    if (!preview.items.length && !preview.errors.length) preview.errors.push('Nenhum parâmetro encontrado para os itens cadastrados. Confira os códigos, prazos e estoques mínimos.');
    return preview;
  }
  if (rows.some((r) => /^KIT:\s*\d+/.test(text(r[0])))) {
    preview.kits = parseKitRows(rows); preview.mode = 'kits'; return preview;
  }
  if (mode === 'kits') { preview.errors.push('O arquivo não contém cabeçalhos de kits do ERP.'); return preview; }
  let group = '';
  const nameKey = normalizeText(name);
  const positionRows = rows.filter((r) => r.some((c) => /^\d{6}-/.test(text(c))));
  if (mode === 'auto' && positionRows.length && !/semi|insumo|acabad/.test(nameKey)) {
    preview.errors.push('Selecione se a posição do ERP é de produtos acabados ou insumos. O nome deste arquivo não identifica o tipo.');
    return preview;
  }
  const kind = mode === 'acabado' || mode === 'auto' && !/semi|insumo/.test(nameKey) && /acabad/.test(nameKey) ? 'acabado' : 'insumo';
  for (let index = 0; index < rows.length; index++) {
    const first = text(rows[index][0]);
    if (first.startsWith('Grupo:')) group = first.replace(/^Grupo:\s*/, '').replace(/\s*\(\d+\)$/, '');
    const item = positionItem(rows[index], kind, group, name, data, index + 1);
    if (item) preview.items.push(item);
    else if (rows[index].some((cell) => /^\d{6}-/.test(text(cell)))) preview.errors.push(`Linha ${index + 1}: posição de estoque incompleta. Nenhuma alteração será aplicada.`);
  }
  if (preview.items.length) { preview.mode = kind; return preview; }
  parseTable(rows, mode, name, data, preview);
  if (!preview.items.length && !preview.kits.length && !preview.errors.length) preview.errors.push('Nenhuma linha reconhecida. Use o modelo CSV ou um relatório do ERP.');
  return preview;
}

export async function readImportFile(file: File, mode: ImportKind, data: StockData): Promise<ImportPreview> {
  if (file.size > MAX_FILE_BYTES) throw new Error('O limite por arquivo é 15 MB.');
  if (/\.json$/i.test(file.name)) throw new Error('Use a opção Restaurar backup para arquivos JSON.');
  if (/\.csv$/i.test(file.name)) {
    const bytes = await file.arrayBuffer();
    let content: string;
    try { content = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { content = new TextDecoder('windows-1252').decode(bytes); }
    return parseRows(parseCsv(content), mode, file.name, data);
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Selecione CSV ou XLSX. Os PDFs recebidos já foram usados na carga inicial.');
  const { default: readExcelFile } = await import('read-excel-file/universal-single-thread');
  const sheets = await readExcelFile(await file.arrayBuffer());
  if (sheets.reduce((sum, s) => sum + s.data.length, 0) > 30000) throw new Error('A planilha excede o limite de 30 mil linhas.');
  if (modosPlanejamento.includes(mode)) {
    const resultados = sheets.map(sheet => parsePlanejamento(sheet.data, mode, file.name, data));
    const validos = resultados.filter(p => p.items.length || p.kits.length || p.purchases || p.cartons?.length || !p.errors.some(e => e.startsWith('Colunas do planejamento')));
    if (validos.length !== 1) throw new Error('Use uma única aba com o modelo de planejamento selecionado.');
    return validos[0];
  }
  const combined: ImportPreview = { name: file.name, items: [], kits: [], warnings: [], errors: [], mode: mode === 'parametros' ? mode : 'planilha' };
  // BANCO contém os saldos; depois, as abas de parâmetros complementam esses registros.
  const ordered = [...sheets].sort((a, b) => Number(key(b.sheet) === 'banco') - Number(key(a.sheet) === 'banco'));
  let working = data;
  for (const sheet of ordered) {
    const sheetKey = key(sheet.sheet);
    if (mode === 'parametros' && ['banco', 'estruturaproduto'].includes(sheetKey)) continue;
    if (sheetKey === 'estruturaproduto') {
      const grouped = new Map<string, StockKit>();
      for (const row of sheet.data.slice(3)) {
        const product = findExisting(working, 'acabado', text(row[0]));
        const qty = parseNumber(row[4]);
        if (!product || !text(row[2]) || !qty || qty <= 0) continue;
        if (!grouped.has(product.id)) grouped.set(product.id, { id: `estrutura-${product.code}`, description: `Estrutura ${product.description}`, productId: product.id, linkSource: 'estrutura_planilha', components: [] });
        grouped.get(product.id)!.components.push({ code: text(row[2]), erpCode: '', description: text(row[3]), quantity: qty });
      }
      combined.kits.push(...grouped.values()); continue;
    }
    const result: ImportPreview = { name: file.name, items: [], kits: [], warnings: [], errors: [], mode };
    if (sheetKey === 'banco') {
      for (const row of sheet.data) {
        if (!/^[A-Z]+\d+$/i.test(text(row[0])) || parseNumber(row[2]) == null) continue;
        parseTable([['Código', 'Descrição', 'Estoque', 'Média de venda'], row], 'acabado', file.name, working, result);
      }
    } else parseTable(sheet.data, mode, file.name, working, result, sheet.sheet);
    if (sheetKey === 'insumos') {
      const unique = new Map<string, StockItem>();
      for (const item of result.items) {
        const previous = unique.get(item.id);
        if (previous) {
          if (previous.stock !== item.stock) result.errors.push(`Saldos conflitantes para ${item.code} na aba INSUMOS.`);
          if (previous.leadTimeDays !== item.leadTimeDays || previous.minimumStock !== item.minimumStock) combined.warnings.push(`${item.code}: múltiplos parâmetros na aba INSUMOS; serão usados o maior prazo e o maior estoque mínimo.`);
          item.leadTimeDays = previous.leadTimeDays == null && item.leadTimeDays == null ? null : Math.max(previous.leadTimeDays ?? 0, item.leadTimeDays ?? 0);
          item.minimumStock = previous.minimumStock == null && item.minimumStock == null ? null : Math.max(previous.minimumStock ?? 0, item.minimumStock ?? 0);
        }
        unique.set(item.id, item);
      }
      result.items = [...unique.values()];
    }
    combined.items.push(...result.items); combined.errors.push(...result.errors);
    combined.warnings.push(...result.warnings);
    working = { ...working, items: [...new Map([...working.items, ...result.items].map((i) => [i.id, i])).values()] };
  }
  combined.items = [...new Map(combined.items.map((i) => [i.id, i])).values()];
  const replaced = combined.kits.filter((k) => k.productId && data.kits.some((old) => old.id !== k.id && old.productId === k.productId)).length;
  if (replaced) combined.warnings.push(`${replaced} vínculo(s) de produtos serão substituídos pelas estruturas desta planilha. As estruturas anteriores serão preservadas sem vínculo.`);
  combined.warnings = [...new Set(combined.warnings)];
  if (!combined.items.length && !combined.kits.length) combined.errors.push('Nenhuma aba compatível foi encontrada.');
  return combined;
}

export function applyImport(data: StockData, preview: ImportPreview, referenceDate: string): StockData {
  if (preview.errors.length) throw new Error('Corrija os erros antes de importar.');
  if (!isValidDate(referenceDate)) throw new Error('Informe uma data de posição válida.');
  if (preview.mode === 'vendas' && preview.items.some(i => Object.keys(i.salesByMonth ?? {}).some(month => month >= referenceDate.slice(0, 7)))) {
    throw new Error('Informe uma data de referência posterior aos meses de vendas importados.');
  }
  const planejamento = modosPlanejamento.includes(preview.mode as ImportKind);
  const seen = new Map<string, StockItem>();
  for (const item of preview.items) {
    if (seen.has(item.id) && JSON.stringify(seen.get(item.id)) !== JSON.stringify(item)) throw new Error(`Há valores conflitantes para ${item.code} no arquivo.`);
    seen.set(item.id, item);
  }
  const itemMap = new Map(data.items.map((i) => [i.id, { ...i, referenceDate: i.referenceDate ?? data.referenceDate }]));
  const parametersByErp = new Map(data.parametersWithoutBalance?.map((p) => [p.erpCode, p]));
  for (const item of seen.values()) {
    const parameters = item.kind === 'acabado' ? parametersByErp.get(item.erpCode) : undefined;
    itemMap.set(item.id, {
      ...item,
      leadTimeDays: item.leadTimeDays ?? parameters?.leadTimeDays ?? null,
      minimumStock: item.minimumStock ?? parameters?.minimumStock ?? null,
      parameterSource: item.parameterSource ?? parameters?.parameterSource,
      referenceDate: preview.mode === 'parametros' || planejamento ? item.referenceDate ?? data.referenceDate : referenceDate,
    });
  }
  const kitMap = new Map(data.kits.map((k) => [k.id, k]));
  if (new Set(preview.kits.map((k) => k.id)).size !== preview.kits.length) throw new Error('Há IDs de kits duplicados no arquivo.');
  const explicitProducts = preview.kits.map((k) => k.productId).filter(Boolean);
  if (new Set(explicitProducts).size !== explicitProducts.length) throw new Error('Mais de uma composição no arquivo está vinculada ao mesmo produto.');
  for (const kit of preview.kits) {
    const old = kitMap.get(kit.id);
    const candidates = [...itemMap.values()].filter((i) => i.kind === 'acabado' && (i.code === kit.productCode || i.erpCode === kit.id));
    const product = candidates.length === 1 ? candidates[0] : undefined;
    let productId = kit.productId ?? (old ? old.productId : product?.id ?? null);
    if (kit.productId) {
      for (const [id, existing] of kitMap) if (id !== kit.id && existing.productId === productId) kitMap.set(id, { ...existing, productId: null, linkSource: null });
    } else if (!old && [...kitMap.values()].some((k) => k.id !== kit.id && k.productId === productId)) productId = null;
    kitMap.set(kit.id, { ...kit, productId, linkSource: productId ? kit.linkSource ?? old?.linkSource ?? 'codigo_auxiliar' : null });
  }
  const caixas = new Map((data.cartons ?? []).map(c => [JSON.stringify([c.productId, c.itemId]), c]));
  for (const caixa of preview.cartons ?? []) caixas.set(JSON.stringify([caixa.productId, caixa.itemId]), caixa);
  const next: StockData = {
    ...data, referenceDate: preview.mode === 'parametros' || planejamento ? data.referenceDate : referenceDate,
    updatedAt: new Date().toISOString(), items: [...itemMap.values()], kits: [...kitMap.values()],
    ...(preview.mode === 'vendas' ? { salesReferenceDate: referenceDate } : {}),
    ...(preview.mode === 'pedidos' ? { purchases: preview.purchases ?? [] } : {}),
    ...(preview.mode === 'caixas' ? { cartons: [...caixas.values()] } : {}),
    sources: [{ name: preview.name, kind: preview.mode, rows: preview.items.length + preview.kits.length + (preview.purchases?.length ?? 0) + (preview.cartons?.length ?? 0), referenceDate, importedAt: new Date().toISOString() }, ...data.sources].slice(0, 40),
  };
  if (!validateStockData(next)) throw new Error('O arquivo contém dados inválidos. A base anterior foi preservada.');
  return next;
}
