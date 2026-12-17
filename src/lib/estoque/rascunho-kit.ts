import { normalizeCode, normalizeText, formatQty } from './calculos';
import { parseNumber } from './importacao';
import type { AgenteResponse } from '@/services/agente';
import type { KitComponent, StockItem } from './types';

export type RascunhoKit = {
  id: string;
  nome: string;
  componentes: (KitComponent & { itemId: string })[];
};

const instrucao = 'Informe o nome do kit e a quantidade de cada material por unidade. Exemplo: “Crie um kit chamado Amostra com 2 do código VL0001 e 1 do código FR0012”. Você também pode usar “Kit Amostra: VL0001 × 2; FR0012 × 1”.';
const numero = String.raw`\d+(?:[.,]\d+)*`;
const quantidadeAntes = new RegExp(`^(${numero})\\s+(?:(unidades?|uni|un|unid|kg|klg|g|ml|lt|l|pc)\\s+)?(.+)$`, 'i');
const quantidadeDepois = new RegExp(`^(.+?)\\s*(?:[x×]|:)\\s*(${numero})(?:\\s+(unidades?|uni|un|unid|kg|klg|g|ml|lt|l|pc))?$`, 'i');
const separador = new RegExp(`[;\\n]+|,\\s+(?=${numero}\\s)|\\s+e\\s+(?=${numero}\\s)`, 'i');

export function pedeCriacaoKit(pergunta: string): boolean {
  const texto = normalizeText(pergunta).trim();
  return /\b(?:criar|crie|cria|cadastrar|cadastre|cadastra|registrar|registre)\b[^!?\n]{0,90}\b(?:kits?|composica(?:o|oes))\b/.test(texto)
    || /\b(?:monte|monta)\s+(?:um |o )?kit\s+chamado\b/.test(texto)
    || /^kit\s+[^:\n]{1,250}(?::\s*\S|\s+com\s+\d)/.test(texto);
}

function unidadeNormalizada(unidade: string): string {
  const valor = normalizeText(unidade).trim();
  if (/^(uni|un|unid|unidades?)$/.test(valor)) return 'un';
  if (valor === 'klg') return 'kg';
  if (valor === 'lt') return 'l';
  return valor;
}

export function rascunharKit(pergunta: string, itens: StockItem[]): { texto: string; rascunho?: RascunhoKit } {
  const inicio = pergunta.search(/\b(?:kit|composi[cç][aã]o)\b/i);
  const receita = inicio >= 0 ? pergunta.slice(inicio).replace(/^(?:kit|composi[cç][aã]o)\s+/i, '') : '';
  const corte = receita.match(/:\s*|\s+com\s+/i);
  if (!corte || corte.index == null) return { texto: instrucao };
  const nome = receita.slice(0, corte.index)
    .replace(/^(?:chamad[oa]|com o nome|de nome|nomead[oa])\s+/i, '').replace(/^[“"']+|[”"']+$/g, '').trim();
  const partes = receita.slice(corte.index + corte[0].length).replace(/[.!?]+$/g, '').split(separador).map((p) => p.trim()).filter(Boolean);
  if (!nome || nome.length > 250 || !partes.length || partes.length > 30) return { texto: instrucao };

  const componentes = new Map<string, RascunhoKit['componentes'][number]>();
  const problemas: string[] = [];
  for (const trecho of partes) {
    const antes = trecho.match(quantidadeAntes);
    const depois = antes ? null : trecho.match(quantidadeDepois);
    const quantidade = parseNumber(antes?.[1] ?? depois?.[2]);
    const unidade = antes?.[2] ?? depois?.[3];
    const referencia = (antes?.[3] ?? depois?.[1])?.trim()
      .replace(/^(?:(?:do|da|de|das|dos)\s+)?(?:(?:código|codigo|material|insumo)\s+)?/i, '');
    if (!referencia || quantidade == null || quantidade <= 0 || quantidade > 1e12) {
      problemas.push(`Informe o material e uma quantidade válida para “${trecho}”.`);
      continue;
    }
    const erpExplicito = /^erp\s+([\d.]+)$/i.exec(referencia);
    const erp = erpExplicito?.[1].replace(/\./g, '') ?? referencia;
    const exatos = itens.filter((item) => item.erpCode === erp);
    const busca = normalizeText(referencia);
    const codigos = erpExplicito ? [] : itens.filter((item) =>
      normalizeCode(item.code) === normalizeCode(referencia) || normalizeText(item.description).trim() === busca,
    );
    const encontrados = exatos.length ? exatos : codigos;
    if (encontrados.length !== 1) {
      problemas.push(encontrados.length
        ? `“${referencia}” corresponde a mais de um item. Use o código ERP: ${encontrados.slice(0, 4).map((item) => `${item.description} (${item.erpCode || item.code})`).join(', ')}.`
        : `Não encontrei “${referencia}” no estoque. Confira o código ERP, código auxiliar ou nome completo do material.`);
      continue;
    }
    const item = encontrados[0];
    if (unidade && unidadeNormalizada(unidade) !== unidadeNormalizada(item.unit)) {
      problemas.push(`Informe a quantidade de “${item.description}” em ${item.unit}, a unidade cadastrada no estoque.`);
      continue;
    }
    const total = quantidade + (componentes.get(item.id)?.quantity ?? 0);
    if (total > 1e12) {
      problemas.push(`A quantidade total de “${item.description}” excede o limite do cadastro.`);
      continue;
    }
    componentes.set(item.id, { itemId: item.id, code: item.code, erpCode: item.erpCode, description: item.description, quantity: total });
  }
  if (problemas.length) return { texto: ['Ainda preciso conferir estes dados para preparar a composição.', ...problemas.map((p) => `• ${p}`), '', instrucao].join('\n') };
  const rascunho = { id: `manual-${crypto.randomUUID()}`, nome, componentes: [...componentes.values()] };
  return {
    texto: [
      `Preparei a composição de *${nome}* para revisão.`,
      ...rascunho.componentes.map((p) => `• ${formatQty(p.quantity, 6)} de ${p.description} (${p.code || p.erpCode})`),
      'Abra a revisão para conferir os materiais e salvar o kit.',
    ].join('\n'),
    rascunho,
  };
}

export function isRascunhoKit(value: unknown): value is RascunhoKit {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<RascunhoKit>;
  return typeof draft.id === 'string' && /^manual-[0-9a-f-]{36}$/.test(draft.id)
    && typeof draft.nome === 'string' && draft.nome.trim().length > 0 && draft.nome.length <= 250
    && Array.isArray(draft.componentes) && draft.componentes.length > 0 && draft.componentes.length <= 30
    && draft.componentes.every((p) => p
      && [p.itemId, p.code, p.erpCode, p.description].every((v) => typeof v === 'string' && v.length <= 1000)
      && Number.isFinite(p.quantity) && p.quantity > 0 && p.quantity <= 1e12);
}

export function responderCriacaoKit(pergunta: string, itens: StockItem[]): AgenteResponse {
  const { texto, rascunho } = rascunharKit(pergunta, itens);
  return {
    messages: [{ kind: 'text', text: texto }, ...(rascunho ? [{ kind: 'kit_rascunho' as const, rascunho }] : [])],
    metadata: rascunho ? { rota: '/dashboard/estoque' } : undefined,
  };
}
