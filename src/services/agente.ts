import type { RotaAssistente } from '@/lib/agente-plataforma';
import type { RascunhoKit } from '@/lib/estoque/rascunho-kit';
import type { PeriodFilter } from '@/services/analytics';

export type AgenteMessage =
  | { kind: 'text'; text: string; typing_seconds?: number }
  | {
      kind: 'document';
      url: string;
      title?: string;
      mime?: string;
      extension?: string;
      source?: string;
      id?: string;
    }
  | { kind: 'prompt_proposta'; proposta_id: number }
  | { kind: 'kit_rascunho'; rascunho: RascunhoKit };

export type AgenteResponse = {
  messages: AgenteMessage[];
  metadata?: Record<string, unknown>;
};

export async function enviarMidiaAgente(arquivo: File, mensagem: string): Promise<{ tipo: 'audio' | 'imagem'; texto: string }> {
  const form = new FormData();
  form.set('arquivo', arquivo);
  form.set('mensagem', mensagem);
  const signal = AbortSignal.timeout(70_000);
  const res = await fetch('/api/agente/midia', { method: 'POST', body: form, signal }).catch(() => {
    throw new Error(signal.aborted ? 'O envio demorou demais. Tente novamente.' : 'A conexão falhou durante o envio. Tente novamente.');
  });
  const data = await res.json().catch(() => null);
  if (res.ok && (data?.tipo === 'audio' || data?.tipo === 'imagem') && typeof data.texto === 'string') {
    return { tipo: data.tipo, texto: data.texto };
  }
  throw new Error(typeof data?.error === 'string' ? data.error : 'Não consegui processar o anexo. Tente novamente.');
}

export async function enviarMensagemAgente(
  message: string,
  conversationId?: string,
  context?: { rota: RotaAssistente; periodo: PeriodFilter; consultaEstoque?: boolean; criarKit?: boolean; somenteConsulta?: boolean; referencia?: string },
): Promise<AgenteResponse> {
  const res = await fetch('/api/agente', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, conversationId, context }),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const errMsg =
      typeof data?.error === 'string' ? data.error : `Erro ${res.status} ao falar com o agente`;
    throw new Error(errMsg);
  }

  return data as AgenteResponse;
}
