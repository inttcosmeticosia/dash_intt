import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validateStockData } from './calculos';
import type { StockData } from './types';

export async function lerCargaInicial(): Promise<StockData | null> {
  const origemPrivada = process.env.ESTOQUE_BLOB_URL?.trim();
  try {
    let dados: unknown;
    if (origemPrivada) {
      const url = new URL(origemPrivada);
      const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
      if (!token || url.protocol !== 'https:' || !url.hostname.endsWith('.private.blob.vercel-storage.com')) {
        throw new Error('Origem privada de estoque inválida.');
      }
      const resposta = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      });
      if (!resposta.ok) throw new Error('Carga inicial indisponível no armazenamento privado.');
      dados = await resposta.json();
    } else {
      const arquivo = await readFile(join(process.cwd(), 'src/data/estoque-inicial.json'), 'utf8');
      dados = JSON.parse(arquivo);
    }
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
