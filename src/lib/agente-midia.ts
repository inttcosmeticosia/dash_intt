export const LIMITE_MIDIA = 4 * 1024 * 1024;

const formatosImagem: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const formatosAudio: Record<string, string> = {
  webm: 'audio/webm', mp4: 'audio/mp4', m4a: 'audio/mp4', ogg: 'audio/ogg',
  mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac',
};

export const FORMATOS_MIDIA = [...Object.keys(formatosImagem), ...Object.keys(formatosAudio)]
  .map((ext) => `.${ext}`).join(',');

export type AnexoAgente = { tipo: 'audio' | 'imagem'; nome: string };

export function extensaoImagem(mime: string) {
  return Object.keys(formatosImagem).find((ext) => formatosImagem[ext] === mime);
}

export function identificarMidia(file: File) {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (Object.hasOwn(formatosImagem, ext)) return { tipo: 'imagem' as const, mime: formatosImagem[ext], ext };
  if (Object.hasOwn(formatosAudio, ext)) return { tipo: 'audio' as const, mime: formatosAudio[ext], ext };
  return null;
}

export function erroDeMidia(file: File) {
  if (!file.size) return 'O arquivo está vazio.';
  if (file.size > LIMITE_MIDIA) return 'Escolha um arquivo de até 4 MB.';
  if (!identificarMidia(file)) return 'Envie uma imagem PNG, JPG ou WebP, ou um áudio WebM, M4A, MP4, OGG, MP3, WAV ou FLAC.';
  return '';
}

export function nomeDoAnexo(anexo: AnexoAgente) {
  return anexo.tipo === 'audio' ? 'Áudio' : 'Imagem';
}
