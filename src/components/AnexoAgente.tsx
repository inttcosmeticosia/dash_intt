'use client';

import { BotMessageSquare, ClipboardPaste, ImagePlus, Mic, Square, X } from 'lucide-react';
import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { erroDeMidia, extensaoImagem, FORMATOS_MIDIA, identificarMidia, nomeDoAnexo, type AnexoAgente } from '@/lib/agente-midia';

type Gravacao = { stream?: MediaStream; recorder?: MediaRecorder; timeout?: ReturnType<typeof setTimeout> };

function liberarGravacao(gravacao: Gravacao) {
  clearTimeout(gravacao.timeout);
  gravacao.stream?.getTracks().forEach((track) => track.stop());
}

export function useAnexoAgente(suspenso = false) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState('');
  const [estado, setEstado] = useState<'inativo' | 'permissao' | 'gravando' | 'finalizando'>('inativo');
  const atual = useRef<Gravacao | null>(null);
  const leituraPrint = useRef<symbol | null>(null);

  useEffect(() => () => {
    leituraPrint.current = null;
    const gravacao = atual.current;
    atual.current = null;
    if (gravacao) liberarGravacao(gravacao);
  }, []);

  useEffect(() => {
    if (!suspenso) return;
    leituraPrint.current = null;
    const gravacao = atual.current;
    if (!gravacao) return;
    atual.current = null;
    liberarGravacao(gravacao);
    queueMicrotask(() => setEstado('inativo'));
  }, [suspenso]);

  function escolher(file: File) {
    leituraPrint.current = null;
    const problema = erroDeMidia(file);
    setErro(problema);
    if (!problema) setArquivo(file);
  }

  function anexarPrint(imagem: Blob) {
    const extensao = extensaoImagem(imagem.type);
    if (extensao) {
      escolher(new File([imagem], `Print.${extensao}`, { type: imagem.type }));
    } else {
      setErro('Cole um print em PNG, JPG ou WebP.');
    }
  }

  function aoColar(evento: ClipboardEvent<HTMLFormElement>, enviando: boolean) {
    if (enviando || estado !== 'inativo') return;
    const imagem = Array.from(evento.clipboardData.items)
      .find((item) => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
    if (!imagem) return;
    evento.preventDefault();
    leituraPrint.current = null;
    anexarPrint(imagem);
  }

  async function colarPrint() {
    const leitura = Symbol();
    leituraPrint.current = leitura;
    setErro('');
    try {
      const itens = await navigator.clipboard.read();
      for (const item of itens) {
        const tipo = item.types.find(extensaoImagem);
        if (!tipo) continue;
        const imagem = await item.getType(tipo);
        if (leituraPrint.current === leitura) anexarPrint(imagem);
        return;
      }
      if (leituraPrint.current === leitura) setErro('Copie um print e clique em Colar print novamente.');
    } catch {
      if (leituraPrint.current === leitura) setErro('Clique no campo da mensagem e use Ctrl+V (ou ⌘V no Mac) para colar o print.');
    } finally {
      if (leituraPrint.current === leitura) leituraPrint.current = null;
    }
  }

  function cancelarGravacao() {
    leituraPrint.current = null;
    const gravacao = atual.current;
    atual.current = null;
    if (gravacao) liberarGravacao(gravacao);
    setEstado('inativo');
  }

  function limpar() {
    cancelarGravacao();
    setArquivo(null);
    setErro('');
  }

  function parar() {
    const recorder = atual.current?.recorder;
    if (recorder?.state === 'recording') {
      setEstado('finalizando');
      recorder.stop();
    }
  }

  async function gravar() {
    if (atual.current) return;
    leituraPrint.current = null;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErro('O microfone não está disponível aqui. Você pode anexar um áudio pelo botão ao lado.');
      return;
    }

    const gravacao: Gravacao = {};
    atual.current = gravacao;
    setEstado('permissao');
    setErro('');
    try {
      gravacao.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (atual.current !== gravacao) {
        liberarGravacao(gravacao);
        return;
      }
      const mimeType = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((mime) => MediaRecorder.isTypeSupported(mime));
      if (!mimeType) throw new Error('Formato de gravação indisponível');
      const recorder = new MediaRecorder(gravacao.stream, { mimeType, audioBitsPerSecond: 64_000 });
      gravacao.recorder = recorder;
      const partes: Blob[] = [];
      recorder.ondataavailable = ({ data }) => { if (data.size) partes.push(data); };
      recorder.onerror = () => {
        if (atual.current !== gravacao) return;
        cancelarGravacao();
        setErro('A gravação falhou. Tente novamente ou anexe um áudio.');
      };
      recorder.onstop = () => {
        if (atual.current !== gravacao) return;
        cancelarGravacao();
        const ext = mimeType.split('/')[1];
        escolher(new File(partes, `Gravação.${ext}`, { type: recorder.mimeType }));
      };
      recorder.start();
      gravacao.timeout = setTimeout(parar, 120_000);
      setEstado('gravando');
    } catch (e) {
      if (atual.current !== gravacao) return;
      cancelarGravacao();
      setErro(e instanceof DOMException && e.name === 'NotAllowedError'
        ? 'Permita o acesso ao microfone no navegador ou anexe um áudio.'
        : 'Não consegui abrir o microfone. Tente novamente ou anexe um áudio.');
    }
  }

  return { arquivo, erro, estado, escolher, aoColar, colarPrint, gravar, parar, cancelarGravacao, limpar };
}

export type ControleAnexo = ReturnType<typeof useAnexoAgente>;

const botao = 'grid size-9 shrink-0 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-40';

export function BotoesAnexoAgente({ anexo, disabled }: { anexo: ControleAnexo; disabled: boolean }) {
  const campo = useRef<HTMLInputElement>(null);
  const gravando = anexo.estado === 'gravando';
  const rotulo = gravando ? 'Parar gravação' : 'Gravar áudio';
  return <>
    <input
      ref={campo}
      hidden
      type="file"
      accept={FORMATOS_MIDIA}
      onChange={(e) => {
        const arquivo = e.currentTarget.files?.[0];
        if (arquivo) anexo.escolher(arquivo);
        e.currentTarget.value = '';
      }}
    />
    <button
      type="button"
      title="Anexar imagem ou áudio"
      aria-label="Anexar imagem ou áudio"
      className={botao}
      disabled={disabled || anexo.estado !== 'inativo'}
      onClick={() => campo.current?.click()}
    ><ImagePlus size={18} /></button>
    <button
      type="button"
      title="Colar print (Ctrl+V)"
      aria-label="Colar print"
      className={botao}
      disabled={disabled || anexo.estado !== 'inativo'}
      onClick={() => void anexo.colarPrint()}
    ><ClipboardPaste size={18} /></button>
    <button
      type="button"
      title={rotulo}
      aria-label={rotulo}
      className={`${botao} ${gravando ? '!bg-red-50 !text-red-700' : ''}`}
      disabled={disabled || (!gravando && anexo.estado !== 'inativo')}
      onClick={gravando ? anexo.parar : () => void anexo.gravar()}
    >{gravando ? <Square size={16} /> : <Mic size={18} />}</button>
  </>;
}

function PreviewAnexo({ arquivo, naConversa = false }: { arquivo: File; naConversa?: boolean }) {
  const [preview, setPreview] = useState<{ arquivo: File; url: string } | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(arquivo);
    const frame = requestAnimationFrame(() => setPreview({ arquivo, url }));
    return () => {
      cancelAnimationFrame(frame);
      URL.revokeObjectURL(url);
    };
  }, [arquivo]);
  if (preview?.arquivo !== arquivo) return null;
  if (identificarMidia(arquivo)?.tipo === 'audio') {
    return <audio controls preload="metadata" aria-label={naConversa ? 'Ouvir áudio enviado' : 'Ouvir áudio antes de enviar'} src={preview.url} className="h-9 w-full max-w-72" />;
  }
  return <div
    role="img"
    aria-label={naConversa ? `Imagem enviada: ${arquivo.name}` : 'Prévia da imagem'}
    className={`shrink-0 rounded-md bg-zinc-100 bg-contain bg-center bg-no-repeat ${naConversa ? 'aspect-video w-64 max-w-full' : 'h-14 w-20'}`}
    style={{ backgroundImage: `url(${preview.url})` }}
  />;
}

export function AnexoNaConversa({ anexo, arquivo }: { anexo: AnexoAgente; arquivo?: File }) {
  return <div className="space-y-2">
    {arquivo && <PreviewAnexo arquivo={arquivo} naConversa />}
    <p className="break-all text-xs font-medium">{nomeDoAnexo(anexo)} · {anexo.nome}</p>
  </div>;
}

export function AvatarAssistente() {
  return <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-[#f5e4ba] text-[#684813]">
    <BotMessageSquare size={15} />
  </span>;
}

export function RespostaPendente({ texto }: { texto: string }) {
  return <div className="flex items-center gap-2" role="status">
    <AvatarAssistente />
    <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm border border-zinc-200 bg-white px-3 py-2.5 text-xs text-zinc-600">
      <span aria-hidden="true" className="flex gap-1">
        <span className="size-1.5 rounded-full bg-[#ac8849] motion-safe:animate-pulse" />
        <span className="size-1.5 rounded-full bg-[#ac8849] [animation-delay:160ms] motion-safe:animate-pulse" />
        <span className="size-1.5 rounded-full bg-[#ac8849] [animation-delay:320ms] motion-safe:animate-pulse" />
      </span>
      {texto}
    </div>
  </div>;
}

export function PreviaAnexoAgente({ anexo, disabled }: { anexo: ControleAnexo; disabled: boolean }) {
  const { arquivo, erro, estado } = anexo;
  return <>
    {arquivo && <div className="flex items-start gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-2 text-left">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-xs text-zinc-700">
        <PreviewAnexo arquivo={arquivo} />
        <span className="max-w-full truncate" title={arquivo.name}>{arquivo.name}</span>
      </div>
      <button type="button" className={botao} aria-label="Remover anexo" disabled={disabled} onClick={anexo.limpar}><X size={16} /></button>
    </div>}
    {estado !== 'inativo' && (
      <div className="flex items-center justify-between gap-2 text-left text-xs text-red-700">
        <span role="status">{estado === 'gravando' ? 'Gravando áudio… Até 2 minutos.' : estado === 'permissao' ? 'Aguardando acesso ao microfone…' : 'Finalizando gravação…'}</span>
        <button type="button" className="px-1 py-2 underline" onClick={anexo.cancelarGravacao}>Cancelar</button>
      </div>
    )}
    {erro && <p role="alert" className="text-left text-xs text-red-800">{erro}</p>}
  </>;
}
