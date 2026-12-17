'use client';

import { areasAssistente, estoqueStorageKey, isRotaAssistente, type RotaAssistente } from '@/lib/agente-plataforma';
import { formatDate, formatQty, normalizeText, validateStockData } from '@/lib/estoque/calculos';
import { consultaEstoque, continuaSimulacaoKit, pedeConsultaItemEstoque, pedeOrientacaoEstoque } from '@/lib/estoque/consulta-assistente';
import { pedeCriacaoKit, responderCriacaoKit } from '@/lib/estoque/rascunho-kit';
import { enviarMensagemAgente, enviarMidiaAgente, type AgenteResponse } from '@/services/agente';
import {
  getMetricasAtendimento, getProdutosMencionados, getRelatorioInternacional, getRelatorioSite,
  getRelatorioSuporte, getRelatorioTransferencias, INICIO_REGISTRO_SITE, type PeriodFilter,
} from '@/services/analytics';

const estoque = '/dashboard/estoque';

function estoqueSalvo(userId: string | null) {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(estoqueStorageKey(userId));
    const data: unknown = raw ? JSON.parse(raw) : null;
    return validateStockData(data) ? data : null;
  } catch {
    return null;
  }
}

function resposta(text: string, rota?: RotaAssistente): AgenteResponse {
  return { messages: [{ kind: 'text', text }], metadata: rota ? { rota } : undefined };
}

async function consultarRelatorio(rota: RotaAssistente, periodo: PeriodFilter): Promise<string | null> {
  const fonte = `Período: ${formatDate(periodo.inicio)} a ${formatDate(periodo.fim)}.`;
  switch (rota) {
    case '/dashboard': {
      const m = await getMetricasAtendimento(periodo);
      return `*${formatQty(m.novos_atendimentos)} novos atendimentos*, ${formatQty(m.conversas_ativas)} conversas ativas, ${formatQty(m.transferidos)} encaminhamentos e ${formatQty(m.internacionais)} atendimentos internacionais.\n\n${fonte}`;
    }
    case '/dashboard/reclamacoes': {
      const linhas = await getRelatorioSuporte(periodo);
      const aguardando = linhas.filter((l) => !l.respondido);
      const urgentes = aguardando.filter((l) => l.urgencia === 'alta').length;
      return `*${formatQty(aguardando.length)} de ${formatQty(linhas.length)} pedidos de suporte* estão aguardando resposta. Entre os pendentes, ${formatQty(urgentes)} têm urgência alta.\n\n${fonte}`;
    }
    case '/dashboard/handoffs': {
      const linhas = await getRelatorioTransferencias(periodo);
      const comerciais = linhas.filter((l) => l.origem !== 'ia' || !/^suporte/i.test(l.destino ?? ''));
      return `*${formatQty(comerciais.length)} registros de encaminhamento comercial* aparecem em Representantes. A contagem usa até um registro por cliente por dia.\n\n${fonte}`;
    }
    case '/dashboard/site': {
      const linhas = await getRelatorioSite(periodo);
      const compre = linhas.filter((l) => l.site === 'compreintt').length;
      const loja = linhas.filter((l) => l.site === 'lojaintt').length;
      return `*${formatQty(linhas.length)} registros de links enviados*: ${formatQty(compre)} para Compre INTT e ${formatQty(loja)} para Loja INTT. O registro começou em ${formatDate(INICIO_REGISTRO_SITE)}.\n\n${fonte}`;
    }
    case '/dashboard/produtos': {
      const linhas = await getProdutosMencionados(periodo, { incluirCategorias: false, limite: 5 });
      const lista = linhas.map((l) => `• ${l.produto}: ${formatQty(l.conversas)} conversas`);
      return [lista.length ? '*Produtos mais citados*' : 'Nenhum produto citado no período.', ...lista, '', fonte].join('\n');
    }
    case '/dashboard/internacional': {
      const relatorio = await getRelatorioInternacional(periodo);
      const paises = [...relatorio.por_pais].sort((a, b) => b.total - a.total).slice(0, 5);
      return [`*${formatQty(relatorio.total)} atendimentos internacionais*`, ...paises.map((p) => `• ${p.pais}: ${formatQty(p.total)}`), '', fonte].join('\n');
    }
    default:
      return null;
  }
}

export async function consultarAssistente(
  mensagem: string,
  conversationId: string,
  { pathname, periodo, userId, flutuante = false, referencia, arquivo, onTranscricao }: {
    pathname: string;
    periodo: PeriodFilter;
    userId: string | null;
    flutuante?: boolean;
    referencia?: string;
    arquivo?: File;
    onTranscricao?: (texto: string) => void;
  },
): Promise<AgenteResponse> {
  if (arquivo) {
    const midia = await enviarMidiaAgente(arquivo, mensagem);
    if (midia.tipo === 'imagem') return resposta(midia.texto);
    onTranscricao?.(midia.texto);
    mensagem = [mensagem, midia.texto].filter(Boolean).join('\n\n').slice(0, 8000);
  }
  const atual = isRotaAssistente(pathname) ? pathname : '/dashboard/agente';
  const texto = normalizeText(mensagem);
  if (pedeCriacaoKit(mensagem)) {
    const data = estoqueSalvo(userId);
    return data
      ? responderCriacaoKit(mensagem, data.items)
      : enviarMensagemAgente(mensagem, conversationId, { rota: estoque, periodo, criarKit: true });
  }
  const pergunta = /\b(resum[aoe]|quant[oa]s?|total|numero|quais|qual|situacao|como esta|o que precisa)\b/.test(texto);
  const orientar = /\b(como funciona|como ler|onde vejo|onde fica|para que serve)\b/.test(texto);
  const acoes = /^(?:altere|atualize|cadastre|envie|exclua|publique|reescreva|transfira)\b/.test(texto.trim());
  if (flutuante && (acoes || /\b(aprovar|aprove|publicar|restaurar|descartar|desfazer|voltar como estava|pode publicar)\b/.test(texto) && !orientar)) {
    return resposta('Para revisar uma proposta ou alterar o comportamento da Cris, abra o Prompt da Cris.', '/dashboard/prompt-cris');
  }
  let rota: RotaAssistente = atual;
  const seguindoKit = continuaSimulacaoKit(texto, referencia);
  const consultaItem = pedeConsultaItemEstoque(texto);
  if (consultaItem || seguindoKit || /\b(estoque|saldo|kits?|reposicao|repor|insumos?|semiacabados?|itens criticos|item critico)\b/.test(texto)) rota = estoque;
  else if (/\bprompt\b/.test(texto)) rota = '/dashboard/prompt-cris';
  else if (/\b(internaciona[li]s?|fora do brasil|paises)\b/.test(texto)) rota = '/dashboard/internacional';
  else if (/\b(suporte|reclamac(?:ao|oes)|aguardando resposta)\b/.test(texto)) rota = '/dashboard/reclamacoes';
  else if (/\b(representantes?|handoffs?|encaminhamento comercial)\b/.test(texto)) rota = '/dashboard/handoffs';
  else if (/\b(link|links|enviados ao site)\b/.test(texto)) rota = '/dashboard/site';
  else if (/\b(mais solicitados|mais citados|citacoes|produtos.+citaram)\b/.test(texto)) rota = '/dashboard/produtos';
  else if (/\b(atendimentos?|conversas ativas|transferidos)\b/.test(texto)) rota = '/dashboard';

  if (/\b(o que posso consultar|o que voce (?:faz|pode fazer)|como funciona a plataforma)\b/.test(texto)) {
    return resposta(['Posso ajudar você a consultar estas áreas:', ...Object.entries(areasAssistente)
      .filter(([path]) => path !== '/dashboard/agente')
      .map(([, area]) => `• *${area.nome}*: ${area.ajuda}`)].join('\n'));
  }
  if (!acoes && orientar && rota !== estoque) {
    return resposta(areasAssistente[rota].ajuda, rota);
  }
  const orientarEstoque = pedeOrientacaoEstoque(texto);
  const temaEstoque = /\b(estoque|saldo|kits?|reposicao|repor|insumos?|semiacabados?|cadastros?|lote|cobertura|criticos?|pendentes|regras)\b/.test(texto);
  if (!acoes && rota === estoque && (consultaItem || temaEstoque || orientarEstoque || seguindoKit)) {
    const precisaInterpretar = !consultaItem && !orientarEstoque && /\b(analise|compare|interprete|recomende|monte um plano|explique)\b/.test(texto);
    const data = estoqueSalvo(userId);
    const dados = data ? resposta(consultaEstoque(data, mensagem, referencia), estoque)
      : await enviarMensagemAgente(mensagem, conversationId, { rota, periodo, consultaEstoque: true, referencia });
    const resumo = dados.messages[0];
    if (precisaInterpretar && resumo?.kind === 'text') {
      const resultado = await enviarMensagemAgente(mensagem, conversationId, { rota, periodo, somenteConsulta: flutuante, referencia: resumo.text });
      return { ...resultado, metadata: { ...resultado.metadata, rota } };
    }
    return { ...dados, metadata: { rota } };
  }
  if (!acoes && pergunta && !/\b(cliente especifico|telefone|numero do cliente|ranking|quem foi|por que|ontem|hoje|ultim[oa]s?|semana passada|mes passado)\b|\d{2}\/\d{2}/.test(texto)) {
    try {
      const resumo = await consultarRelatorio(rota, periodo);
      if (resumo) return resposta(resumo, rota);
    } catch {
      throw new Error('Não consegui carregar os dados desse relatório. Tente novamente ou consulte a tela pelo menu.');
    }
  }
  return enviarMensagemAgente(mensagem, conversationId, { rota, periodo, somenteConsulta: flutuante, referencia });
}
