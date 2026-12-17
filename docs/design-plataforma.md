# Redesign visual da plataforma INTT

Estudo de interface no Doop e implementação em dezembro de 2026.

## Direção

Interface de operações com fundo mineral claro, superfícies brancas, navegação carvão e bordô INTT nas ações e na seleção. Geist, já disponível no projeto, agora é usada de fato como fonte global. Bronze é acento secundário. Estados de estoque e suporte mantêm suas cores semânticas e seus textos.

A busca de inspiração do Doop retornou que o catálogo não está configurado nessa instância. A direção foi definida a partir da marca e dos fluxos existentes. Foram criados tokens e oito componentes reutilizáveis no canvas, além de estudos de estoque, atendimento e agente. Os estudos usam dados ilustrativos e permanecem em rascunho para avaliação; a implementação local usa os dados reais e os cálculos existentes.

## Aplicação

- Menu global com grupos, seleção da rota, modo recolhido no desktop, localização no cabeçalho, link para pular ao conteúdo e menu móvel com foco de teclado e Escape.
- Cabeçalhos consistentes nos relatórios de atendimento, representantes, site, produtos, internacional, suporte e prompt da Cris.
- Indicadores em cartões individuais; valores tabulares, legendas com maior contraste e hierarquia padronizada.
- Painéis, filtros de período, pesquisa, abas, exportação e tabelas com estilos compartilhados.
- Gráficos com paleta consistente e tooltips atualizados.
- Estoque com o mesmo padrão de superfícies, abas, botões e formulários.
- Agente com fundo claro, histórico reorganizado e campo de mensagem mais limpo. A lista de chats fechada fica fora da navegação por teclado no celular.
- Login em duas áreas no desktop e uma coluna no celular, com campos rotulados, estados de carregamento/erro e mostrar/ocultar senha.
- Carregamento dos relatórios com esqueleto visual e respeito à preferência por movimento reduzido.

## Limites e validação

O redesign trata a apresentação e a navegação. A persistência de estoque continua no navegador, conforme descrito em `docs/estoque.md`.

Verificações: TypeScript, lint global, testes de estoque, compilação de produção e conferência visual no navegador em desktop e celular. O lint mantém um aviso anterior de variável não utilizada em `supabase/functions/agente-export/sheets.ts`.
