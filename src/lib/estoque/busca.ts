import { normalizeText } from './calculos';

/** Códigos digitados com separadores e palavras acentuadas são pesquisáveis da mesma forma. */
export function termosEstoque(value: string): string[] {
  return normalizeText(value)
    .replace(/\b(\d{3})\.(\d{3})\b/g, '$1$2')
    .replace(/\b([a-z]{2,5})[ -]+(0\d{2,7})\b/g, '$1$2')
    .replace(/[^a-z0-9-]+/g, ' ')
    .trim().split(/\s+/).filter(Boolean);
}

export function correspondeBuscaEstoque(query: string, ...fields: (string | undefined)[]): boolean {
  const haystack = fields.flatMap(field => termosEstoque(field ?? ''));
  return termosEstoque(query).every(term => haystack.some(word => word.includes(term)));
}

type Identidade = { codes: (string | undefined)[]; names: (string | undefined)[] };

const comuns = new Set([
  'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'em', 'e', 'ao', 'na', 'no', 'nas', 'nos',
  'um', 'uma', 'por', 'para', 'pra', 'com', 'que', 'qual', 'quais', 'quanto', 'quantos', 'quanta', 'quantas', 'eu', 'voce', 'ele', 'ela', 'esta', 'esse', 'essa', 'foi',
  'tem', 'tenho', 'meu', 'minha', 'me', 'mostre', 'mostra', 'queria', 'quero', 'saber', 'ver',
  'pesquisa', 'pesquisar', 'busca', 'buscar', 'procure', 'consulta', 'consultar', 'informe', 'diga',
  'codigo', 'erp', 'sku', 'auxiliar', 'nome', 'chamado', 'item', 'itens', 'produto', 'produtos',
  'material', 'materiais', 'insumo', 'insumos', 'acabado', 'acabados', 'semiacabado', 'semiacabados',
  'saldo', 'estoque', 'disponivel', 'disponiveis', 'real', 'unidades', 'unidade', 'consumo', 'consome',
  'media', 'mensal', 'mensais', 'mes', 'venda', 'vendas', 'vendidos', 'vende', 'consumido', 'demanda',
  'compra', 'compras', 'comprar', 'pedido', 'pedidos', 'aberto', 'abertos', 'entrada', 'processo',
  'fornecedor', 'entrega', 'cobrar', 'prazo', 'repor', 'reposicao', 'minimo', 'maximo', 'cobertura',
  'dias', 'dia', 'critico', 'critica', 'criticos', 'situacao', 'necessario', 'preciso', 'precisa',
  'kit', 'kits', 'lote', 'montar', 'produzir', 'simular', 'simulacao', 'falta', 'faltam', 'faltando',
  'estrutura', 'estruturas', 'composicao', 'composicoes', 'componentes', 'usa', 'usam', 'utiliza', 'utilizam',
  'contem', 'usados', 'usado', 'porque', 'hoje', 'agora', 'baseado', 'baseada', 'consigo', 'posso',
  'devo', 'calcule', 'calcular', 'explique', 'analise', 'informacao', 'informacoes', 'detalhes', 'sobre',
]);

export function codigosNaPergunta(text: string): string[] {
  return termosEstoque(text).filter(word => /^(?:[a-z]{2,5}\d{3,8}(?:-\d+)?|\d{5,8})$/.test(word));
}

/** Retorna todos os candidatos equivalentes; quem consulta decide como apresentar a ambiguidade. */
export function identificarEstoque<T>(text: string, records: T[], identity: (record: T) => Identidade): T[] {
  const query = termosEstoque(text);
  const phrase = ` ${query.join(' ')} `;
  const exact = records.filter(record => identity(record).codes.some(code => {
    const normalized = termosEstoque(code ?? '').join(' ');
    return normalized.length >= 4 && phrase.includes(` ${normalized} `);
  }));
  if (exact.length) return exact;
  if (codigosNaPergunta(text).length) return [];
  const names = records.flatMap(record => identity(record).names.flatMap(name => {
    const normalized = termosEstoque(name ?? '').join(' ');
    return normalized.length >= 4 && phrase.includes(` ${normalized} `) ? [{ record, normalized }] : [];
  }));
  if (names.length) {
    // Se um nome completo contém outro, seleciona o nome mais específico; nomes iguais continuam ambíguos.
    return [...new Set(names.filter(candidate => !names.some(other =>
      other.normalized.length > candidate.normalized.length
      && ` ${other.normalized} `.includes(` ${candidate.normalized} `),
    )).map(candidate => candidate.record))];
  }
  const terms = query.filter(word => word.length > 1 && !comuns.has(word) && !/^\d+$/.test(word));
  if (!terms.length) return [];
  return records.filter(record => {
    const words = identity(record).names.flatMap(name => termosEstoque(name ?? ''));
    return terms.every(term => words.some(word => word === term || (term.length >= 3 && (word.startsWith(term) || term === `${word}s`))));
  });
}
