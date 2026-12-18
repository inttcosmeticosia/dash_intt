export const areasAssistente = {
  '/dashboard': {
    nome: 'Visão geral do atendimento',
    ajuda: 'Mostra novos atendimentos, conversas ativas, encaminhamentos e destinos dos clientes no período.',
    sugestao: 'Resuma os atendimentos do período',
  },
  '/dashboard/reclamacoes': {
    nome: 'Reclamações e suporte',
    ajuda: 'Reúne pedidos de suporte, urgência e situação da resposta da equipe.',
    sugestao: 'Quantos pedidos de suporte estão aguardando resposta?',
  },
  '/dashboard/handoffs': {
    nome: 'Representantes',
    ajuda: 'Mostra encaminhamentos comerciais, destinos, regiões e origem do encaminhamento.',
    sugestao: 'Resuma os encaminhamentos para representantes',
  },
  '/dashboard/site': {
    nome: 'Enviados ao site',
    ajuda: 'Mostra os registros de links da loja enviados durante o atendimento.',
    sugestao: 'Quantos envios de link para o site aparecem no período?',
  },
  '/dashboard/produtos': {
    nome: 'Mais solicitados',
    ajuda: 'Mostra produtos e termos citados nas conversas. A contagem é de conversas, em que um cliente pode citar vários produtos.',
    sugestao: 'Quais foram os produtos mais citados?',
  },
  '/dashboard/internacional': {
    nome: 'Internacional',
    ajuda: 'Mostra os atendimentos fora do Brasil e a distribuição por país.',
    sugestao: 'Resuma os atendimentos internacionais',
  },
  '/dashboard/estoque': {
    nome: 'Estoque e reposição',
    ajuda: 'Mostra saldos, componentes de kits e planejamento de compras por material, com consumo mensal, entradas em processo e parâmetros de reposição.',
    sugestao: 'O que precisa de atenção no estoque?',
  },
  '/dashboard/prompt-cris': {
    nome: 'Prompt da Cris',
    ajuda: 'Mostra as instruções da Cris, as propostas de alteração e o histórico de versões. A publicação acontece nessa página após revisão.',
    sugestao: 'Como funciona o Prompt da Cris?',
  },
  '/dashboard/agente': {
    nome: 'Agente',
    ajuda: 'Reúne as conversas com o assistente da plataforma. Use o botão dourado nas demais telas para consultar o assistente sem sair da página.',
    sugestao: 'O que posso consultar na plataforma?',
  },
} as const;

export type RotaAssistente = keyof typeof areasAssistente;

export function isRotaAssistente(value: unknown): value is RotaAssistente {
  return typeof value === 'string' && Object.hasOwn(areasAssistente, value);
}

export const estoqueStorageKey = (userId: string) => `intt:estoque:v1:${userId}`;
