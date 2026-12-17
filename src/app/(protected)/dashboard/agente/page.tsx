'use client';

import Image from 'next/image';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  ArrowUp,
  BarChart3,
  Boxes,
  Download,
  Loader2,
  MessageSquarePlus,
  MessagesSquare,
  Package,
  Trash2,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { PromptPropostaCard } from '@/components/PromptPropostaCard';
import { AnexoNaConversa, AvatarAssistente, BotoesAnexoAgente, PreviaAnexoAgente, RespostaPendente, useAnexoAgente, type ControleAnexo } from '@/components/AnexoAgente';
import { RevisarKitButton } from '@/components/estoque/RevisarKitButton';
import {
  createConversation,
  DEFAULT_CONVERSATION_TITLE,
  fetchRemoteConversations,
  loadConversations,
  mergeConversationLists,
  persistRemoteConversations,
  saveConversations,
  titleFromFirstMessage,
  withDerivedTitle,
  type AgenteConversation,
  type ChatMessage,
} from '@/lib/agente-conversations';
import { formatAgenteTextToHtml } from '@/lib/agente-format';
import { identificarMidia } from '@/lib/agente-midia';
import { kitDaRespostaAnterior } from '@/lib/estoque/consulta-assistente';
import type { AgenteMessage } from '@/services/agente';
import { consultarAssistente } from '@/services/assistente-plataforma';
import { useFilters } from '@/contexts/FilterContext';
import { getProfile } from '@/services/analytics';
import { cn } from '@/lib/utils';

const SUGGESTIONS = [
  {
    label: 'Transferências',
    prompt: 'Quantos transferidos nos últimos 7 dias?',
    icon: Users,
  },
  {
    label: 'Ranking',
    prompt: 'Ranking de representantes no último mês',
    icon: BarChart3,
  },
  {
    label: 'Produtos citados',
    prompt: 'Quais produtos os clientes mais citaram nos últimos 30 dias?',
    icon: Package,
  },
  {
    label: 'Prioridades do estoque',
    prompt: 'O que precisa de atenção no estoque?',
    icon: Boxes,
  },
  {
    label: 'Criar kit',
    prompt: 'Quero criar um kit',
    icon: Boxes,
  },
  {
    label: 'Analisar resposta da Cris',
    prompt: 'Por que a Cris respondeu assim ao cliente do número ',
    icon: Wand2,
  },
] as const;

const subscribeToHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function saudacaoDoDia(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Boa madrugada';
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

function primeiroNome(nome: string | null | undefined): string | null {
  const parte = nome?.trim().split(/\s+/)[0];
  return parte || null;
}

function relativeTime(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true, locale: ptBR });
  } catch {
    return '';
  }
}

function Composer({
  value,
  onChange,
  onSubmit,
  onKeyDown,
  disabled,
  inputRef,
  variant,
  anexo,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  disabled: boolean;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  variant: 'hero' | 'dock';
  anexo: ControleAnexo;
}) {
  const hero = variant === 'hero';

  return (
    <form onSubmit={onSubmit} onPaste={(evento) => anexo.aoColar(evento, disabled)} className={cn(hero ? 'w-full' : 'shrink-0 px-4 pb-4 pt-2 sm:px-6')}>
      <div
        className={cn(
          'mx-auto w-full space-y-2',
          hero
            ? 'surface max-w-xl rounded-[20px] px-4 py-3 shadow-[0_6px_24px_rgba(41,37,41,0.04)]'
            : 'surface max-w-2xl rounded-[18px] px-4 py-2.5'
        )}
      >
        <PreviaAnexoAgente anexo={anexo} disabled={disabled} />
        <div className="flex items-end gap-1">
          <BotoesAnexoAgente anexo={anexo} disabled={disabled} />
          <textarea
            ref={inputRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            rows={hero ? 2 : 1}
            maxLength={8000}
            aria-label="Mensagem para o agente"
            placeholder={
              anexo.arquivo ? 'Adicionar legenda' : hero
                ? 'Descreva o que você precisa…'
                : 'Pergunte ou descreva o que quer fazer…'
            }
            disabled={disabled}
            className={cn(
              'max-h-36 min-h-[44px] min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-zinc-900 placeholder:text-zinc-500',
              'focus:outline-none disabled:opacity-60',
              hero && 'min-h-[56px]'
            )}
          />
          <button
            type="submit"
            disabled={disabled || anexo.estado !== 'inativo' || (!value.trim() && !anexo.arquivo)}
            className={cn(
              'mb-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition-all',
              'hover:bg-brand-700 hover:scale-[1.03] active:scale-95',
              'disabled:opacity-35 disabled:hover:scale-100'
            )}
            aria-label="Enviar"
          >
            {disabled ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUp className="h-4 w-4" strokeWidth={2.5} />
            )}
          </button>
        </div>
      </div>
    </form>
  );
}

function ChatSidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
  open,
  onClose,
  newDisabled,
}: {
  conversations: AgenteConversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  open: boolean;
  onClose: () => void;
  /** Only blocks "Nova conversa" / delete — selecting another chat stays allowed. */
  newDisabled?: boolean;
}) {
  return (
    <>
      {/* Mobile overlay — md matches DashboardShell nav breakpoint */}
      <button
        type="button"
        aria-label="Fechar lista de chats"
        aria-hidden={!open}
        tabIndex={open ? 0 : -1}
        onClick={onClose}
        className={cn(
          'fixed inset-0 z-30 bg-zinc-900/40 transition-opacity md:hidden',
          open ? 'opacity-100' : 'pointer-events-none invisible opacity-0'
        )}
      />

      <aside
        className={cn(
          'flex h-full w-[232px] shrink-0 flex-col border-r border-zinc-200/80 bg-[#f9f8f7]',
          // Mobile: drawer. Desktop (md+): always in-flow and visible — never leave -translate-x-full on.
          'fixed inset-y-0 left-0 z-40 shadow-xl transition-transform duration-200',
          'md:static md:translate-x-0 md:shadow-none',
          open ? 'translate-x-0' : '-translate-x-full invisible md:visible md:translate-x-0'
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-zinc-200/80 px-3 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            Conversas
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 md:hidden"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-3 pb-4 pt-3">
          <button
            type="button"
            onClick={onNew}
            disabled={newDisabled}
            className={cn(
              'flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-3 py-2.5',
              'text-sm font-medium text-white shadow-sm transition-colors',
              'hover:bg-brand-700 active:scale-[0.99] disabled:opacity-50'
            )}
          >
            <MessageSquarePlus className="h-4 w-4" />
            Nova conversa
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 pt-1">
          {conversations.filter((c) => c.messages.length > 0 || c.id === activeId).length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-zinc-500">Nenhuma conversa ainda</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {conversations
                .filter((c) => c.messages.length > 0 || c.id === activeId)
                .map((c) => {
                const active = c.id === activeId;
                return (
                  <li key={c.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => onSelect(c.id)}
                      className={cn(
                        'w-full rounded-xl px-3 py-2.5 text-left transition-colors',
                        active
                          ? 'bg-brand-50 text-brand-900 ring-1 ring-brand-200/80'
                          : 'text-zinc-700 hover:bg-zinc-100/80'
                      )}
                    >
                      <span className="block truncate pr-6 text-sm font-medium">
                        {c.messages.length === 0 ? 'Nova conversa' : c.title}
                      </span>
                      <span
                        className={cn(
                          'mt-0.5 block text-[11px]',
                          active ? 'text-brand-700/70' : 'text-zinc-500'
                        )}
                      >
                        {c.messages.length === 0 ? 'Rascunho' : relativeTime(c.updatedAt)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onDelete(c.id);
                      }}
                      disabled={newDisabled}
                      className={cn(
                        'absolute right-2 top-2.5 rounded-md p-1 text-zinc-500',
                        'pointer-events-none opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600',
                        'group-hover:pointer-events-auto group-hover:opacity-100',
                        'focus:pointer-events-auto focus:opacity-100',
                        'disabled:pointer-events-none',
                        active && 'pointer-events-auto opacity-70'
                      )}
                      aria-label={`Excluir ${c.title}`}
                      title="Excluir conversa"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}

export default function AgentePage() {
  const { periodo } = useFilters();
  const [conversations, setConversations] = useState<AgenteConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const anexo = useAnexoAgente();
  const [loading, setLoading] = useState(false);
  const [etapa, setEtapa] = useState('');
  const [anexosEnviados, setAnexosEnviados] = useState(() => new Map<string, { arquivo: File; legenda: string }>());
  const [loadingConvId, setLoadingConvId] = useState<string | null>(null);
  const [nome, setNome] = useState<string | null>(null);
  const mounted = useSyncExternalStore(subscribeToHydration, clientSnapshot, serverSnapshot);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);
  const loadingConvIdRef = useRef<string | null>(null);

  function setActiveConversation(id: string) {
    activeIdRef.current = id;
    setActiveId(id);
  }

  useEffect(() => {
    let cancelled = false;
    void getProfile().then(async (p) => {
      if (cancelled || !p?.id) return;
      setUserId(p.id);
      setNome(primeiroNome(p.nome));

      const local = loadConversations(p.id).map(withDerivedTitle);
      let remote: AgenteConversation[] = [];
      try {
        remote = await fetchRemoteConversations(p.id);
      } catch {
        // Offline / RLS — keep local cache
      }
      if (cancelled) return;

      const stored = mergeConversationLists(local, remote);
      // #region agent log
      fetch('http://127.0.0.1:7617/ingest/48344d34-49d3-4296-a2de-2c9892396c64',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'7e6ed1'},body:JSON.stringify({sessionId:'7e6ed1',runId:'post-fix',hypothesisId:'E',location:'agente/page.tsx:hydrate',message:'hydrate merge local+remote',data:{userIdSuffix:p.id.slice(-6),localCount:local.length,remoteCount:remote.length,mergedCount:stored.length,mergedWithMsgs:stored.filter((c)=>c.messages.length>0).length,ua:typeof navigator!=='undefined'?navigator.userAgent.slice(0,80):''},timestamp:Date.now()})}).catch(()=>{});
      // #endregion

      setConversations((prev) => {
        // Don't wipe in-flight / already-typed chats if hydrate arrives late
        const merged = new Map<string, AgenteConversation>();
        for (const c of stored) merged.set(c.id, c);
        for (const c of prev) {
          const existing = merged.get(c.id);
          if (!existing || c.messages.length >= existing.messages.length) {
            merged.set(c.id, withDerivedTitle(c));
          }
        }
        let list = [...merged.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        // At most one empty draft
        const empty = list.filter((c) => c.messages.length === 0);
        const withMsgs = list.filter((c) => c.messages.length > 0);
        if (empty.length > 1) {
          list = [...withMsgs, empty[0]];
        } else if (list.length === 0) {
          list = [createConversation()];
        }
        saveConversations(p.id, list);
        void persistRemoteConversations(p.id, list).catch(() => {});
        const prefer =
          (activeIdRef.current && list.find((c) => c.id === activeIdRef.current)?.id) ||
          list.find((c) => c.messages.length > 0)?.id ||
          list[0].id;
        setActiveConversation(prefer);
        return list;
      });
      hydratedRef.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current || !userId) return;
    // Never persist an empty wipe over real history during mount races
    if (conversations.length === 0) return;
    saveConversations(userId, conversations);
    void persistRemoteConversations(userId, conversations).catch(() => {});
  }, [conversations, userId]);

  const active = conversations.find((c) => c.id === activeId) ?? null;
  const itens: ChatMessage[] = useMemo(() => active?.messages ?? [], [active?.messages]);

  useEffect(() => {
    const painel = messagesScrollRef.current;
    if (painel) painel.scrollTop = painel.scrollHeight;
  }, [itens, etapa, loading, activeId]);

  function novaConversa() {
    if (loading) return;
    anexo.limpar();

    // Reuse existing empty draft — don't spam "Nova conversa" entries
    const existingEmpty = conversations.find((c) => c.messages.length === 0);
    if (existingEmpty) {
      setConversations((prev) => {
        const kept = prev.filter((c) => c.messages.length > 0 || c.id === existingEmpty.id);
        const draft = kept.find((c) => c.id === existingEmpty.id)!;
        return [{ ...draft, updatedAt: new Date().toISOString() }, ...kept.filter((c) => c.id !== draft.id)];
      });
      setActiveConversation(existingEmpty.id);
      setInput('');
      setSidebarOpen(false);
      inputRef.current?.focus();
      return;
    }

    const fresh = createConversation();
    setConversations((prev) => {
      const withMsgs = prev.filter((c) => c.messages.length > 0);
      return [fresh, ...withMsgs];
    });
    setActiveConversation(fresh.id);
    setInput('');
    setSidebarOpen(false);
    inputRef.current?.focus();
  }

  function selecionar(id: string) {
    if (id === activeIdRef.current) {
      setSidebarOpen(false);
      return;
    }
    anexo.limpar();
    setActiveConversation(id);
    setInput('');
    setSidebarOpen(false);
  }

  function excluir(id: string) {
    if (loading && loadingConvIdRef.current === id) return;
    if (activeIdRef.current === id) anexo.limpar();
    const removida = conversations.find((conversa) => conversa.id === id);
    setAnexosEnviados((anteriores) => {
      const arquivos = new Map(anteriores);
      for (const mensagem of removida?.messages ?? []) {
        if (mensagem.role === 'user' && mensagem.id) arquivos.delete(mensagem.id);
      }
      return arquivos;
    });
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id);
      const withMsgs = next.filter((c) => c.messages.length > 0);
      if (activeIdRef.current !== id) {
        // Keep at most one empty draft among remaining
        const empty = next.find((c) => c.messages.length === 0);
        return empty ? [...withMsgs, empty] : withMsgs.length > 0 ? withMsgs : [createConversation()];
      }
      if (withMsgs.length > 0) {
        setActiveConversation(withMsgs[0].id);
        return withMsgs;
      }
      const fresh = createConversation();
      setActiveConversation(fresh.id);
      return [fresh];
    });
  }

  function patchConversation(
    conversationId: string,
    updater: (c: AgenteConversation) => AgenteConversation
  ) {
    setConversations((prev) => {
      const next = prev.map((c) => (c.id === conversationId ? updater(c) : c));
      return [...next].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    });
  }

  async function enviar(texto: string, arquivo?: File, repetirId?: string) {
    const message = texto.trim();
    if ((!message && !arquivo) || loadingConvIdRef.current || anexo.estado !== 'inativo') return;

    let conversationId = activeIdRef.current;
    if (!conversationId) {
      const fresh = createConversation();
      setConversations((prev) => [fresh, ...prev]);
      setActiveConversation(fresh.id);
      conversationId = fresh.id;
    }

    const cid = conversationId;
    const id = repetirId ?? crypto.randomUUID();
    const midia = arquivo && identificarMidia(arquivo);
    const usuario: ChatMessage = {
      role: 'user',
      id,
      text: message,
      anexo: arquivo && midia ? { tipo: midia.tipo, nome: arquivo.name } : undefined,
    };
    loadingConvIdRef.current = cid;
    setLoadingConvId(cid);
    setLoading(true);
    setEtapa(midia?.tipo === 'imagem' ? 'Analisando a imagem…' : midia?.tipo === 'audio' ? 'Transcrevendo o áudio…' : 'Preparando a resposta…');
    if (!repetirId) {
      setInput('');
      if (arquivo) {
        setAnexosEnviados((anteriores) => new Map(anteriores).set(id, { arquivo, legenda: message }));
        anexo.limpar();
      }
    }
    patchConversation(cid, (c) => ({
      ...c,
      title: c.title === DEFAULT_CONVERSATION_TITLE
        ? titleFromFirstMessage(message || usuario.anexo?.nome || '')
        : c.title,
      updatedAt: new Date().toISOString(),
      messages: repetirId
        ? c.messages.filter((item) => item.role !== 'error' || item.mensagemId !== id)
          .map((item) => item.role === 'user' && item.id === id ? usuario : item)
        : [...c.messages, usuario],
    }));

    try {
      const ultima = active?.messages.findLast((m) => m.role === 'assistant');
      const textoAnterior = ultima?.messages.find((m) => m.kind === 'text')?.text;
      const referencia = kitDaRespostaAnterior(textoAnterior) ? textoAnterior : undefined;
      const res = await consultarAssistente(message, cid, {
        pathname: '/dashboard/agente', periodo, userId, referencia, arquivo,
        onTranscricao: (transcricao) => {
          setEtapa('Preparando a resposta…');
          patchConversation(cid, (c) => ({
            ...c,
            messages: c.messages.map((item) => item.role === 'user' && item.id === id
              ? { ...item, text: [message, transcricao].filter(Boolean).join('\n\n') }
              : item),
          }));
        },
      });
      patchConversation(cid, (c) => ({
        ...c,
        updatedAt: new Date().toISOString(),
        messages: [...c.messages, { role: 'assistant', messages: res.messages }],
      }));
    } catch (e) {
      const errText =
        e instanceof Error ? e.message : 'Não foi possível obter resposta do agente.';
      patchConversation(cid, (c) => ({
        ...c,
        updatedAt: new Date().toISOString(),
        messages: [...c.messages, { role: 'error', text: errText, mensagemId: arquivo ? id : undefined }],
      }));
    } finally {
      loadingConvIdRef.current = null;
      setLoadingConvId(null);
      setLoading(false);
      if (activeIdRef.current === cid) requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    void enviar(input, anexo.arquivo ?? undefined);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void enviar(input, anexo.arquivo ?? undefined);
    }
  }

  const vazio = itens.length === 0 && !(loading && loadingConvId === activeId);
  const saudacao = mounted ? saudacaoDoDia() : 'Olá';
  const titulo = nome ? `${saudacao}, ${nome}` : saudacao;
  const showLoadingInPanel = loading && loadingConvId === activeId;

  return (
    <div
      className={cn(
        'relative flex h-full min-h-0 flex-1 overflow-hidden',
        'bg-background'
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-zinc-200"
      />

      <ChatSidebar
        conversations={conversations}
        activeId={activeId}
        onSelect={selecionar}
        onNew={novaConversa}
        onDelete={excluir}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        newDisabled={loading}
      />

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Mobile chats toggle */}
        <div className="flex shrink-0 items-center gap-2 border-b border-zinc-200/70 bg-white/60 px-3 py-2 backdrop-blur-sm md:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5',
              'text-sm font-medium text-zinc-700 shadow-sm hover:border-brand-300 hover:text-brand-800'
            )}
          >
            <MessagesSquare className="h-4 w-4 text-bronze-500" />
            Chats
          </button>
          <span className="truncate text-sm text-zinc-500">
            {active?.title ?? DEFAULT_CONVERSATION_TITLE}
          </span>
        </div>

        {vazio ? (
          <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-8 sm:px-6">
            <div
              className={cn(
                'agent-welcome flex w-full max-w-2xl flex-col items-center text-center',
                'animate-[agente-fade-in_0.55s_ease-out_both]'
              )}
            >
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-950 shadow-sm shadow-brand-900/10">
                <Image
                  src="/logo-intt-letra-amarela.webp"
                  alt="INTT"
                  width={44}
                  height={32}
                  className="h-auto w-11 object-contain"
                  priority
                />
              </div>

              <h1 className="font-sans text-[28px] font-semibold tracking-[-0.04em] text-zinc-900 sm:text-[34px]">
                {titulo}
              </h1>
              <p className="mt-1.5 font-sans text-lg font-medium text-zinc-600 sm:text-xl">
                como posso te ajudar hoje?
              </p>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-zinc-500">
                Consulte os relatórios de atendimento, simule a disponibilidade de kits ou prepare uma nova composição.
              </p>

              <div className="mt-8 w-full animate-[agente-fade-in_0.55s_ease-out_0.12s_both]">
                <Composer
                  value={input}
                  onChange={setInput}
                  onSubmit={onSubmit}
                  onKeyDown={onKeyDown}
                  disabled={loading}
                  inputRef={inputRef}
                  anexo={anexo}
                  variant="hero"
                />
              </div>

              <div className="mt-8 w-full animate-[agente-fade-in_0.55s_ease-out_0.22s_both]">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                  Comece com uma pergunta
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {SUGGESTIONS.map(({ label, prompt, icon: Icon }) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => {
                        // Sugestão que termina em espaço precisa de complemento (ex.: telefone): só preenche.
                        if (prompt.endsWith(' ')) {
                          setInput(prompt);
                          inputRef.current?.focus();
                        } else void enviar(prompt);
                      }}
                      className={cn(
                        'inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5',
                        'text-xs text-zinc-700 transition-all',
                        'hover:border-brand-300 hover:bg-brand-50/60 hover:text-brand-800 hover:shadow',
                        'active:scale-[0.98]'
                      )}
                      title={prompt}
                    >
                      <Icon className="h-3.5 w-3.5 text-bronze-500" strokeWidth={2} />
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div
              ref={messagesScrollRef}
              role="log"
              aria-label="Histórico da conversa"
              className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6"
            >
              <div className="mx-auto flex max-w-2xl flex-col gap-4">
                {itens.map((item, i) => {
                  const key = `${activeId}-${i}-${item.role}`;
                  if (item.role === 'user') {
                    return (
                      <div
                        key={key}
                        className="flex justify-end animate-[agente-fade-in_0.3s_ease-out]"
                      >
                        <div className="min-w-0 max-w-[85%] space-y-2 rounded-2xl rounded-br-sm bg-[#f6e6be] px-3.5 py-2.5 text-sm text-[#3c2b13]">
                          <span className="sr-only">Você: </span>
                          {item.anexo && <AnexoNaConversa anexo={item.anexo} arquivo={item.id ? anexosEnviados.get(item.id)?.arquivo : undefined} />}
                          {item.text && <p className="break-words whitespace-pre-wrap">{item.text}</p>}
                        </div>
                      </div>
                    );
                  }

                  if (item.role === 'error') {
                    const arquivo = item.mensagemId && i === itens.length - 1 ? anexosEnviados.get(item.mensagemId) : undefined;
                    return (
                      <div
                        key={key}
                        role="alert"
                        className="self-start rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
                      >
                        {item.text}
                        {arquivo && <button type="button" className="mt-1.5 block text-xs font-semibold underline underline-offset-2" disabled={loading || anexo.estado !== 'inativo'} onClick={() => void enviar(arquivo.legenda, arquivo.arquivo, item.mensagemId)}>Tentar novamente</button>}
                      </div>
                    );
                  }

                  return (
                    <div
                      key={key}
                      className="flex items-start gap-2 animate-[agente-fade-in_0.3s_ease-out]"
                    >
                      <AvatarAssistente />
                      <div className="flex min-w-0 max-w-[90%] flex-col items-start gap-2">
                        {item.messages.map((msg: AgenteMessage, j: number) => {
                          if (msg.kind === 'text') {
                            return (
                              <div
                                key={j}
                                aria-label="Resposta do assistente"
                                className="max-w-full break-words rounded-2xl rounded-tl-sm border border-zinc-200/80 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-zinc-800 shadow-sm"
                                dangerouslySetInnerHTML={{
                                  __html: formatAgenteTextToHtml(msg.text ?? ''),
                                }}
                              />
                            );
                          }
                          if (
                            msg.kind === 'document' &&
                            typeof msg.url === 'string' &&
                            /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/sign\//i.test(
                              msg.url
                            )
                          ) {
                            return (
                              <div key={j} className="flex">
                                <a
                                  href={msg.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  download={msg.title ? `${msg.title}.xlsx` : undefined}
                                  className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-700"
                                >
                                  <Download className="h-4 w-4" />
                                  Baixar Excel
                                  {msg.title ? (
                                    <span className="font-normal text-white/80">— {msg.title}</span>
                                  ) : null}
                                </a>
                              </div>
                            );
                          }
                          if (msg.kind === 'prompt_proposta' && Number.isFinite(Number(msg.proposta_id))) {
                            return <PromptPropostaCard key={j} propostaId={Number(msg.proposta_id)} />;
                          }
                          if (msg.kind === 'kit_rascunho') {
                            return <div key={j}><RevisarKitButton rascunho={msg.rascunho} /></div>;
                          }
                          return null;
                        })}
                      </div>
                    </div>
                  );
                })}

                {showLoadingInPanel && <RespostaPendente texto={etapa} />}
              </div>
            </div>

            <div className="relative shrink-0 border-t border-zinc-200/70 bg-white/70 backdrop-blur-sm">
              <Composer
                value={input}
                onChange={setInput}
                onSubmit={onSubmit}
                onKeyDown={onKeyDown}
                disabled={loading}
                inputRef={inputRef}
                anexo={anexo}
                variant="dock"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
