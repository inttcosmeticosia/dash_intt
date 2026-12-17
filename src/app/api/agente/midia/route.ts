import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { erroDeMidia, identificarMidia, LIMITE_MIDIA } from '@/lib/agente-midia';

export const maxDuration = 75;

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

  const length = Number(request.headers.get('content-length'));
  if (length > LIMITE_MIDIA + 64 * 1024) {
    return NextResponse.json({ error: 'Escolha um arquivo de até 4 MB.' }, { status: 413 });
  }
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data;')) {
    return NextResponse.json({ error: 'Envie um arquivo de áudio ou imagem.' }, { status: 415 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Não foi possível ler o arquivo enviado.' }, { status: 400 });
  }
  const file = form.get('arquivo');
  if (!(file instanceof File) || form.getAll('arquivo').length !== 1) {
    return NextResponse.json({ error: 'Envie um arquivo por mensagem.' }, { status: 400 });
  }
  const midia = identificarMidia(file);
  const erro = erroDeMidia(file);
  if (erro || !midia) {
    return NextResponse.json({ error: erro }, { status: file.size > LIMITE_MIDIA ? 413 : 400 });
  }
  const prompt = form.get('mensagem');
  const mensagem = typeof prompt === 'string' ? prompt.trim() : '';
  if (mensagem.length > 8000) {
    return NextResponse.json({ error: 'A mensagem excede o limite de 8.000 caracteres.' }, { status: 400 });
  }

  const webhook = process.env.N8N_AGENTE_MIDIA_WEBHOOK_URL?.trim();
  const secret = process.env.N8N_AGENTE_MIDIA_WEBHOOK_SECRET?.trim();
  if (!webhook || !secret) {
    return NextResponse.json({ error: 'O processamento de áudio e imagem está indisponível neste servidor.' }, { status: 503 });
  }

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(60_000)]);
  try {
    const upstream = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Agente-Midia-Secret': secret },
      redirect: 'error',
      body: JSON.stringify({
        tipo: midia.tipo,
        mime: midia.mime,
        nome: `anexo.${midia.ext}`,
        dados: Buffer.from(await file.arrayBuffer()).toString('base64'),
        mensagem: midia.tipo === 'imagem' ? mensagem : '',
      }),
      signal,
    });
    const result = upstream.ok ? await upstream.json().catch(() => null) : null;
    const texto = typeof result?.texto === 'string' ? result.texto.trim().slice(0, 8000) : '';
    if (!texto) {
      const error = midia.tipo === 'audio'
        ? 'Não consegui transcrever o áudio. Confira se está audível e tente novamente.'
        : 'Não consegui analisar a imagem. Confira se ela abre corretamente e tente novamente.';
      return NextResponse.json({ error }, { status: 502 });
    }
    return NextResponse.json({ tipo: midia.tipo, texto });
  } catch {
    return NextResponse.json({
      error: signal.aborted ? 'O arquivo demorou demais para ser processado. Tente novamente.' : 'O processamento do arquivo está indisponível. Tente novamente.',
    }, { status: signal.aborted ? 504 : 502 });
  }
}
