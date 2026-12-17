'use client';

import Link from 'next/link';
import { ArrowRight, ArrowUp, BotMessageSquare, Maximize2, Minus, SquarePen } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useFilters } from '@/contexts/FilterContext';
import { AnexoNaConversa, AvatarAssistente, BotoesAnexoAgente, PreviaAnexoAgente, RespostaPendente, useAnexoAgente } from '@/components/AnexoAgente';
import { RevisarKitButton } from '@/components/estoque/RevisarKitButton';
import { areasAssistente, isRotaAssistente, type RotaAssistente } from '@/lib/agente-plataforma';
import { formatAgenteTextToHtml } from '@/lib/agente-format';
import { identificarMidia, type AnexoAgente } from '@/lib/agente-midia';
import { consultarAssistente } from '@/services/assistente-plataforma';
import type { AgenteMessage } from '@/services/agente';
import type { RascunhoKit } from '@/lib/estoque/rascunho-kit';

type Mensagem = { id: string; de: 'usuario' | 'assistente'; texto: string; anexo?: AnexoAgente; arquivo?: File; rota?: RotaAssistente; rascunhoKit?: RascunhoKit };
type Falha = { aviso: string; repetir?: { mensagemId: string; texto: string; arquivo: File } };
const ferramenta = 'grid size-8 shrink-0 place-items-center rounded-lg text-[#70521f] hover:bg-[#f5e6c2] disabled:opacity-40';

export function AssistenteFlutuante({ userId, pathname, hidden }: {
  userId: string;
  pathname: string;
  hidden: boolean;
}) {
  const { periodo } = useFilters();
  const [aberto, setAberto] = useState(false);
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [rascunho, setRascunho] = useState('');
  const [etapa, setEtapa] = useState('');
  const [falha, setFalha] = useState<Falha | null>(null);
  const carregando = Boolean(etapa);
  const anexo = useAnexoAgente(hidden);
  const conversationId = useRef<string>(null);
  const enviando = useRef(false);
  const campo = useRef<HTMLInputElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const historico = useRef<HTMLDivElement>(null);
  const rota = isRotaAssistente(pathname) ? pathname : '/dashboard';
  const area = areasAssistente[rota];
  const sugestoes = [area.sugestao, rota === '/dashboard/estoque' ? 'Quero criar um kit' : 'O que posso consultar na plataforma?'];

  useEffect(() => {
    if (aberto && !hidden && historico.current) historico.current.scrollTop = historico.current.scrollHeight;
  }, [aberto, hidden, mensagens, etapa, falha]);

  function minimizar() {
    anexo.cancelarGravacao();
    setAberto(false);
    requestAnimationFrame(() => botao.current?.focus());
  }

  function limpar() {
    conversationId.current = null;
    setMensagens([]);
    setRascunho('');
    setFalha(null);
    anexo.limpar();
    campo.current?.focus();
  }

  async function enviar(texto: string, arquivo?: File, repetirId?: string) {
    const mensagem = texto.trim();
    if ((!mensagem && !arquivo) || enviando.current || anexo.estado !== 'inativo') return;
    enviando.current = true;
    const id = conversationId.current ??= crypto.randomUUID();
    const midia = arquivo && identificarMidia(arquivo);
    const usuario: Mensagem = {
      id: repetirId ?? crypto.randomUUID(),
      de: 'usuario',
      texto: mensagem,
      anexo: arquivo && midia ? { tipo: midia.tipo, nome: arquivo.name } : undefined,
      arquivo,
    };
    setMensagens((atuais) => repetirId
      ? atuais.map((item) => item.id === repetirId ? usuario : item)
      : [...atuais, usuario]);
    if (!repetirId) {
      setRascunho('');
      if (arquivo) anexo.limpar();
    }
    setFalha(null);
    setEtapa(midia?.tipo === 'imagem' ? 'Analisando a imagem…' : midia?.tipo === 'audio' ? 'Transcrevendo o áudio…' : 'Preparando a resposta…');

    try {
      const referencia = mensagens.findLast((m) => m.de === 'assistente' && m.rota)?.texto;
      const resultado = await consultarAssistente(mensagem, id, {
        pathname, periodo, userId, flutuante: true, referencia, arquivo,
        onTranscricao: (transcricao) => {
          setEtapa('Preparando a resposta…');
          setMensagens((atuais) => atuais.map((item) => item.id === usuario.id
            ? { ...item, texto: [mensagem, transcricao].filter(Boolean).join('\n\n') }
            : item));
        },
      });
      const destino = resultado.metadata?.rota;
      const rascunho = resultado.messages.find((m) => m?.kind === 'kit_rascunho')?.rascunho;
      const respostas = resultado.messages.filter((m): m is Extract<AgenteMessage, { kind: 'text' }> =>
        m?.kind === 'text' && typeof m.text === 'string',
      );
      const novas: Mensagem[] = respostas.length
        ? respostas.map((m, i) => ({
          id: crypto.randomUUID(), de: 'assistente', texto: m.text,
          rota: i === respostas.length - 1 && isRotaAssistente(destino) ? destino : undefined,
          rascunhoKit: i === respostas.length - 1 ? rascunho : undefined,
        }))
        : [{ id: crypto.randomUUID(), de: 'assistente', texto: 'Abra o Agente completo para conversar sobre documentos e propostas.', rota: '/dashboard/agente' }];
      setMensagens((atuais) => [...atuais, ...novas]);
    } catch (e) {
      setFalha({
        aviso: e instanceof Error ? e.message : 'Não consegui responder. Tente novamente.',
        repetir: arquivo ? { mensagemId: usuario.id, texto: mensagem, arquivo } : undefined,
      });
      if (!arquivo) setRascunho((atual) => atual || mensagem);
    } finally {
      enviando.current = false;
      setEtapa('');
    }
  }

  function enviarFormulario(evento: FormEvent) {
    evento.preventDefault();
    void enviar(rascunho, anexo.arquivo ?? undefined);
  }

  if (hidden) return null;

  return <div className="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-40">
    {!aberto && <button
      ref={botao}
      type="button"
      aria-label="Abrir assistente INTT"
      aria-expanded={false}
      title="Assistente INTT"
      className="grid size-14 place-items-center rounded-full border border-[#c89638] bg-[#e4b65c] text-[#35250c] shadow-lg shadow-[#694914]/25 transition hover:-translate-y-0.5 hover:bg-[#f0c879] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8b5d17]"
      onClick={() => { setAberto(true); if (window.matchMedia('(pointer: fine)').matches) requestAnimationFrame(() => campo.current?.focus()); }}
    ><BotMessageSquare size={25} strokeWidth={1.8} /></button>}
    {aberto && <section
      role="dialog"
      aria-label="Assistente INTT"
      className="flex h-[min(34rem,calc(100dvh-2rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[#e6d4ab] bg-white text-zinc-900 shadow-[0_20px_60px_rgba(65,44,16,0.20)]"
      onKeyDown={(evento) => { if (evento.key === 'Escape') { evento.stopPropagation(); minimizar(); } }}
    >
      <header className="flex items-center gap-2 border-b border-[#eadfc6] bg-[#fff7e5] px-3 py-3 sm:px-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#f3d491] text-[#4f3714]"><BotMessageSquare size={19} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-[#382919]">Assistente INTT</h2>
          <p className="truncate text-[11px] text-[#705830]" title={area.nome}>{area.nome}</p>
        </div>
        <button type="button" title="Nova conversa" aria-label="Nova conversa" className={ferramenta} onClick={limpar} disabled={carregando || (!mensagens.length && !anexo.arquivo && !rascunho && anexo.estado === 'inativo')}><SquarePen size={16} /></button>
        <Link href="/dashboard/agente" title="Abrir agente completo" aria-label="Abrir agente completo" className={ferramenta}><Maximize2 size={15} /></Link>
        <button type="button" title="Minimizar" aria-label="Minimizar assistente" className={ferramenta} onClick={minimizar}><Minus size={18} /></button>
      </header>

      <div ref={historico} role="log" aria-label="Histórico da conversa" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
        {mensagens.length === 0 && <div className="space-y-4 pt-2">
          <div>
            <h3 className="text-base font-semibold">Como posso ajudar?</h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-600">Pergunte sobre a tela atual ou sobre outra área da plataforma.</p>
          </div>
          <div className="space-y-2">{sugestoes.map((sugestao) =>
            <button type="button" key={sugestao} onClick={() => void enviar(sugestao)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#e9ddc1] bg-[#fffcf4] px-3 py-2.5 text-left text-xs font-medium text-[#604819] hover:bg-[#fff1d2]">
              {sugestao}<ArrowRight className="shrink-0" size={14} />
            </button>
          )}</div>
        </div>}
        {mensagens.map((m) => <div key={m.id} className={`flex items-start gap-2 ${m.de === 'usuario' ? 'justify-end' : ''}`}>
          {m.de === 'assistente' && <AvatarAssistente />}
          <div className={`min-w-0 max-w-[88%] space-y-2 break-words rounded-2xl px-3 py-2.5 text-[13px] leading-relaxed ${m.de === 'usuario' ? 'rounded-br-sm bg-[#f6e6be] text-[#3c2b13]' : 'rounded-tl-sm border border-zinc-200 bg-zinc-50 text-zinc-800'}`}>
            <span className="sr-only">{m.de === 'usuario' ? 'Você: ' : 'Assistente: '}</span>
            {m.anexo && <AnexoNaConversa anexo={m.anexo} arquivo={m.arquivo} />}
            {m.texto && <div dangerouslySetInnerHTML={{ __html: formatAgenteTextToHtml(m.texto) }} />}
            {m.rascunhoKit && <RevisarKitButton rascunho={m.rascunhoKit} />}
            {!m.rascunhoKit && m.rota && m.rota !== rota && <Link className="flex items-center gap-1 text-xs font-semibold text-[#694b16] underline underline-offset-2" href={m.rota}>{areasAssistente[m.rota].nome}<ArrowRight size={13} /></Link>}
          </div>
        </div>)}
        {carregando && <RespostaPendente texto={etapa} />}
        {falha && <div className="rounded-xl bg-red-50 p-3 text-xs text-red-800" role="alert">
          {falha.aviso}
          {falha.repetir && <button type="button" className="mt-1.5 block font-semibold underline underline-offset-2" disabled={anexo.estado !== 'inativo'} onClick={() => {
            const repetir = falha.repetir;
            if (repetir) void enviar(repetir.texto, repetir.arquivo, repetir.mensagemId);
          }}>Tentar novamente</button>}
        </div>}
      </div>
      <form className="space-y-2 border-t border-zinc-200 px-3 py-3 sm:px-4" onSubmit={enviarFormulario} onPaste={(evento) => anexo.aoColar(evento, carregando)}>
        <PreviaAnexoAgente anexo={anexo} disabled={carregando} />
        <div className="flex items-center gap-1">
          <BotoesAnexoAgente anexo={anexo} disabled={carregando} />
          <input
            ref={campo}
            aria-label="Mensagem para o assistente"
            placeholder={anexo.arquivo ? 'Adicionar legenda' : 'Digite sua mensagem'}
            value={rascunho}
            maxLength={8000}
            disabled={carregando && Boolean(anexo.arquivo)}
            onChange={(evento) => setRascunho(evento.target.value)}
            className="h-10 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-base outline-none placeholder:text-zinc-500 focus:border-[#a97824] sm:text-sm"
          />
          <button type="submit" aria-label="Enviar mensagem" disabled={carregando || anexo.estado !== 'inativo' || (!rascunho.trim() && !anexo.arquivo)} className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e4b65c] text-[#35250c] hover:bg-[#f0c879] disabled:opacity-50"><ArrowUp size={18} /></button>
        </div>
      </form>
    </section>}
  </div>;
}
