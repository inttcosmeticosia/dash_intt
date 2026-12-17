/** Escapa HTML e aplica negrito de WhatsApp ou Markdown, além das quebras de linha. */
export function formatAgenteTextToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  return escaped
    .replace(/(\*{1,2})([^*\n]+)\1/g, '<strong>$2</strong>')
    .replace(/\n/g, '<br />');
}
