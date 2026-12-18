# Estoque e reposição — primeira etapa

Nova seção **Operações → Estoque e reposição**, em `/dashboard/estoque`, dentro da autenticação existente. Esta entrega implementa o protótipo funcional discutido na reunião: carga manual, análise de cobertura, parâmetros de reposição e composições de produtos. Não executa compras, ordens de produção ou alterações no ERP.

## Funcionalidades

- Visão geral com contagem de itens por situação, alertas e insumos compartilhados.
- Produtos acabados e insumos/semiacabados com pesquisa, grupo, situação, paginação e CSV.
- Cadastro e edição de saldos, média mensal, prazo de reposição, segurança e data do saldo.
- Composições com subkits, vínculo a produtos, edição dos materiais e capacidade teórica.
- Planejamento de compras por código ou nome do material, consumo mensal discriminado por produto, entradas em processo, mínimos e máximos calculados e exportação das pendências de cadastro.
- Busca global por nome, código auxiliar ou ERP, com escolha explícita de candidatos quando o nome é ambíguo.
- Prévia e confirmação de CSV/XLSX, modelo CSV e histórico de fontes.
- Antecedência e cobertura máxima configuráveis; entradas em processo opcionais para simulação.
- Backup JSON e restauração validada, com confirmação antes de substituir a base.

## Dados da carga inicial

Arquivos enviados pelo usuário; posição de 10/12/2026:

| Fonte | Uso |
| --- | --- |
| `produto estoque acabado.pdf` | 302 produtos acabados, saldos e médias mensais |
| `produto semi acabado].csv` | 612 insumos, saldos, reservas e entradas |
| `kit de produtos.csv` | 567 composições |
| `PROJETO ANALISE ESTOQUE IA (1).xlsx` | Prazos, mínimos e quatro estruturas explícitas |
| `relação de kit.pdf` | Referência do relatório de kits |
| `produto estoque semi acabado.pdf` | Referência do relatório de insumos |

O CSV de insumos, emitido às 18:43, tem precedência sobre seu PDF das 18:09. O BANCO do XLSX contém uma posição anterior, portanto não substitui os saldos mais recentes na carga inicial. Uma nova importação de XLSX atualiza saldos e exige que o usuário confira a data; a opção **Parâmetros de reposição** preserva os saldos e suas datas.

Foram associadas 99 estruturas: quatro pelo vínculo com a planilha e 95 por nome completo normalizado único. As associações por nome exigem confirmação pelo ERP e deixam a análise parcial. As outras 468 ficam disponíveis para revisão. Vínculos iniciais usam código auxiliar único, composição explícita da planilha, ID ERP ou nome completo normalizado único, nessa ordem. Mais de um candidato exige revisão. Uma nova composição vinculada substitui o vínculo anterior do produto, preservando a composição antiga.

O ID ERP é a identidade principal. Códigos auxiliares parecidos podem representar registros distintos. A normalização de espaços só resolve um componente quando há um único candidato; um ERP explícito ausente nunca cai em outro material pelo auxiliar.

Entradas negativas são preservadas para rastreabilidade e sinalizadas como pendência. Elas bloqueiam a recomendação até revisão.

## Regras de cálculo

- Média mensal: coluna de média do relatório, sem dividir novamente pelo período de quatro meses.
- Consumo diário = média mensal / 30.
- Ponto de pedido = consumo diário × (prazo + antecedência) + estoque de segurança.
- Máximo = ponto de pedido + consumo diário × cobertura adicional.
- Quantidade para atingir o máximo = máximo − saldo considerado, limitada a zero e arredondada para cima. Em unidades inteiras, não recomenda frações; para peso/volume, usa três casas decimais.
- Data de pedido = data do saldo + dias até atingir o ponto de pedido. É uma projeção da posição importada, não uma leitura de estoque em tempo real.

Em **Planejamento de compras**, o mínimo proposto é o consumo durante o prazo de reposição com a folga. O máximo acrescenta a cobertura adicional. Ambos são arredondados para cima na unidade do material. A projeção usa o saldo real. Entradas em processo aparecem separadamente, e a quantidade sugerida fica bloqueada enquanto houver pedidos em aberto ou consumo parcial.

As importações complementares de vínculos, vendas mensais, pedidos em aberto e unidades por caixa preservam os saldos e a data da posição. A exportação de pendências identifica os códigos sem saldo, os vínculos sem confirmação, os prazos ausentes e as entradas em processo sem detalhes.

Antecedência inicial zero e cobertura adicional de 60 dias reproduzem as fórmulas da planilha. A margem adicional citada na reunião não teve um valor aprovado e permanece configurável. O estoque disponível já é líquido das reservas; elas não são descontadas novamente. Entradas não são incluídas por padrão, pois não há datas de chegada.

Para insumos, somam-se média de cada produto × quantidade do material na composição expandida. Componentes repetidos são agregados. As capacidades dos kits **não** são somadas: o mesmo saldo pode atender vários produtos. A capacidade considera apenas os componentes cadastrados; estruturas de embalagem não comprovam disponibilidade de granel ou de materiais ausentes.

Falta de média é diferente de média zero. Falta de prazo, segurança, vínculos, componentes ou consumo completo impede a sugestão de compra. Saldos negativos ou abaixo da segurança continuam críticos, mesmo com parâmetros pendentes. O consumo conhecido pode aparecer como parcial, mas não produz recomendação nem data de pedido. Importações parciais preservam a data dos registros não atualizados. Ciclos, profundidade excessiva e componentes ambíguos são sinalizados.

## Persistência e limites desta etapa

A carga inicial é opcional. Em ambientes autorizados, gere o arquivo privado `src/data/estoque-inicial.json` antes de executar o servidor. O arquivo é ignorado pelo Git e servido somente após autenticação. Em uma instalação sem o arquivo, use **Importar dados** ou restaure um backup. Edições são salvas em `localStorage` por usuário autenticado. Exportar backup permite levar a base a outro computador.

Na Vercel, conecte um armazenamento Blob **privado** ao projeto e envie o
JSON para esse armazenamento. Configure `ESTOQUE_BLOB_URL` com a URL
privada do arquivo no ambiente de produção. A aplicação lê a base pelo
servidor após o login, usando as credenciais fornecidas pelo projeto Vercel.
Mantenha o JSON e o token de armazenamento fora do GitHub.

**Ainda não há armazenamento compartilhado no Supabase, sincronização entre computadores, integração automática com ERP, histórico diário de snapshots ou permissões por módulo.** A interface explicita esse escopo. Para uso operacional por uma equipe, a próxima etapa precisa de persistência no servidor, controle de concorrência, RLS e definição de acesso por usuário. Nenhuma migração foi aplicada a produção.

Arquivos novos aceitos: CSV UTF-8 ou Windows-1252 e XLSX, até 15 MB. O importador entende os dois relatórios CSV enviados, as abas do XLSX e o modelo padronizado. PDFs foram processados na preparação da carga inicial; a tela não faz OCR ou importação recorrente de PDFs. Linhas inválidas e registros conflitantes impedem aplicar parcialmente um arquivo. IDs de ERP novos não sobrescrevem registros de outro ERP com o mesmo auxiliar. Na aba INSUMOS, parâmetros repetidos usam o maior prazo e o maior mínimo com aviso na prévia.

## Reproduzir e validar

```powershell
npm ci
npm run test:estoque
npx tsc --noEmit
npx eslint src/components/estoque src/lib/estoque tests/estoque.test.ts 'src/app/(protected)/dashboard/estoque'
npm run build
npm run dev
```

Para reconstruir **esta carga inicial** a partir dos seis arquivos originais, instale as dependências Python opcionais e execute:

```powershell
python -m pip install -r scripts/estoque/requirements.txt
python scripts/estoque/carga_inicial.py --fontes 'C:/pasta/com/os/arquivos'
```

O script valida os totais esperados desta remessa (302/612/567), lê valores tipados e fórmulas do XLSX com openpyxl e extrai os PDFs com pdfplumber. Para novas remessas com outros totais, use a importação da interface; não substitua a carga inicial sem revisar o parser. Os arquivos originais e a transcrição não foram copiados para o repositório.

Testes cobrem conflitos de código, fórmulas, compartilhamento, subkits, ciclos, zero versus ausência, entradas negativas, datas, importação idempotente, arquivos inválidos, substituição de vínculos e backups. A interface foi conferida em navegador, incluindo edição, recarregamento, CSV original, pesquisa, gargalo de kit e tela de celular.
