import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validateStockData } from './calculos';
import type { StockData } from './types';

export async function lerCargaInicial(): Promise<StockData | null> {
  try {
    const arquivo = await readFile(join(process.cwd(), 'src/data/estoque-inicial.json'), 'utf8');
    const dados: unknown = JSON.parse(arquivo);
    if (!validateStockData(dados)) throw new Error('Formato inválido da carga inicial de estoque.');
    return dados;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    console.error('Não foi possível carregar a base inicial de estoque.');
    return null;
  }
}

export function estoqueVazio(): StockData {
  const agora = new Date();
  return {
    schemaVersion: 1,
    referenceDate: new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' }).format(agora),
    updatedAt: agora.toISOString(),
    items: [],
    kits: [],
    sources: [],
    settings: { safetyDays: 0, targetDays: 60, considerIncoming: false },
  };
}
