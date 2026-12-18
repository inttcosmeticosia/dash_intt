'use client';

import { useState, type FormEvent } from 'react';
import { AlertCircle, FileSpreadsheet, Upload } from 'lucide-react';
import { analyzeKits, formatDate, formatQty, isValidDate, normalizeCode, normalizeText } from '@/lib/estoque/calculos';
import type { RascunhoKit } from '@/lib/estoque/rascunho-kit';
import { applyImport, readImportFile, type ImportKind } from '@/lib/estoque/importacao';
import type { ImportPreview, StockAnalysis, StockData, StockItem, StockKit } from '@/lib/estoque/types';
import { buttonClass, Field, inputClass, Modal, primaryClass, downloadFile } from './EstoqueUI';
import { EstoqueDiagnostico } from './EstoqueLeitura';

type Common = { data: StockData; onSave: (data: StockData, message: string) => void; onClose: () => void };

export function ItemDialog({ data, analysis, onSave, onClose }: Common & { analysis?: StockAnalysis }) {
  const item = analysis?.item;
  const [error, setError] = useState('');
  const [kind, setKind] = useState(item?.kind ?? 'acabado');
  const [editing, setEditing] = useState(!item);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const txt = (key: string) => String(form.get(key) ?? '').trim();
    const num = (key: string) => txt(key) === '' ? null : Number(txt(key));
    const code = txt('code'), erpCode = txt('erpCode');
    if (data.items.some((i) => i.id !== item?.id && i.kind === kind && (erpCode ? i.erpCode === erpCode : normalizeCode(i.code) === normalizeCode(code)))) { setError('Este código já está cadastrado. Edite o item existente.'); return; }
    const stock = num('stock')!;
    const next: StockItem = { ...item, id: item?.id ?? `${kind}:${erpCode || crypto.randomUUID()}`, code, erpCode, kind, description: txt('description'), group: txt('group') || 'Sem grupo', unit: txt('unit').toUpperCase(), stock, physical: num('physical') ?? stock, reserved: num('reserved') ?? 0, incoming: num('incoming') ?? 0, monthlyAverage: kind === 'acabado' ? num('monthlyAverage') : null, leadTimeDays: num('leadTimeDays'), minimumStock: num('minimumStock'), source: 'Cadastro manual', parameterSource: 'Cadastro manual', noReplenishment: form.has('noReplenishment'), origin: txt('origin') === 'nacional' ? 'nacional' : txt('origin') === 'importado' ? 'importado' : undefined };
    if (!isValidDate(txt('referenceDate'))) { setError('Informe uma data de posição válida.'); return; }
    next.referenceDate = txt('referenceDate');
    if (![next.stock, next.physical, next.reserved, next.incoming].every(Number.isFinite) || [next.monthlyAverage, next.leadTimeDays, next.minimumStock].some((n) => n !== null && (!Number.isFinite(n) || n < 0))) { setError('Confira os valores numéricos.'); return; }
    onSave({ ...data, items: item ? data.items.map((i) => i.id === item.id ? next : i) : [...data.items, next] }, item ? 'Item atualizado.' : 'Item cadastrado.'); onClose();
  }
  return <Modal title={item ? item.description : 'Cadastrar item'} description={item ? `${item.code} · ERP ${item.erpCode || 'não informado'}` : 'Produtos acabados, matérias-primas e embalagens.'} onClose={onClose} wide>
    {!editing && analysis && <>
      <EstoqueDiagnostico analysis={analysis} data={data} />
      <div className="mt-5 flex justify-end"><button type="button" onClick={() => setEditing(true)} className={buttonClass}>Editar cadastro</button></div>
    </>}
    {editing && <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo"><select name="kind" className={inputClass} disabled={!!item} value={kind} onChange={(e) => setKind(e.target.value as StockItem['kind'])}><option value="acabado">Produto acabado</option><option value="insumo">Insumo / semiacabado</option></select></Field>
        <Field label="Código auxiliar / SKU"><input name="code" required maxLength={80} defaultValue={item?.code} className={inputClass} /></Field>
        <Field label="Código interno do ERP" hint="Mantém separados materiais com códigos auxiliares parecidos."><input name="erpCode" maxLength={80} defaultValue={item?.erpCode} className={inputClass} /></Field>
        <Field label="Descrição"><input name="description" required maxLength={250} defaultValue={item?.description} className={inputClass} /></Field>
        <Field label="Grupo"><input name="group" maxLength={150} defaultValue={item?.group} className={inputClass} /></Field>
        <Field label="Data da posição deste saldo"><input type="date" name="referenceDate" required defaultValue={item?.referenceDate ?? data.referenceDate} className={inputClass} /></Field>
        <Field label="Unidade"><select name="unit" defaultValue={item?.unit ?? 'UN'} className={inputClass}>{[...new Set(['UN', 'KG', 'LT', 'ML', 'G', 'CXA', 'KIT', item?.unit ?? 'UN'])].map((u) => <option key={u}>{u}</option>)}</select></Field>
        <Field label="Saldo disponível (real)" hint="Saldo líquido das reservas; é a base dos cálculos."><input type="number" step="any" required name="stock" defaultValue={item?.stock ?? 0} className={inputClass} /></Field>
        <Field label="Estoque físico"><input type="number" step="any" name="physical" defaultValue={item?.physical} className={inputClass} /></Field>
        <Field label="Reservado"><input type="number" step="any" min="0" name="reserved" defaultValue={item?.reserved ?? 0} className={inputClass} /></Field>
        <Field label="Entrada em processo"><input type="number" step="any" min="0" name="incoming" defaultValue={item?.incoming ?? 0} className={inputClass} /></Field>
        {kind === 'acabado' && <Field label="Média mensal de vendas" hint="Deixe vazio se não houver informação. Zero significa sem vendas."><input type="number" step="any" min="0" name="monthlyAverage" defaultValue={item?.monthlyAverage ?? ''} className={inputClass} /></Field>}
        <Field label="Prazo de reposição / produção (dias)"><input type="number" step="any" min="0" max="3650" name="leadTimeDays" defaultValue={item?.leadTimeDays ?? ''} className={inputClass} /></Field>
        <Field label="Mínimo que a equipe quer manter" hint="Corresponde ao estoque de segurança da planilha."><input type="number" step="any" min="0" name="minimumStock" defaultValue={item?.minimumStock ?? ''} className={inputClass} /></Field>
        <Field label="Origem de abastecimento"><select name="origin" defaultValue={item?.origin ?? ''} className={inputClass}><option value="">A conferir</option><option value="nacional">Nacional</option><option value="importado">Importado</option></select></Field>
      </div>
      <label className="flex gap-3 rounded-xl border border-zinc-200 p-4 text-sm"><input name="noReplenishment" type="checkbox" defaultChecked={item?.noReplenishment} className="mt-1 accent-brand-800" /><span><b>Sem reposição / saída de linha</b><span className="mt-1 block text-xs text-zinc-600">Mantém o estoque registrado e desativa sugestões de compra. Produtos acabados marcados deixam de gerar demanda futura de insumos.</span></span></label>
      {item && <p className="text-xs text-zinc-400">Origem do saldo: {item.source}{item.sourceRow ? ` · linha ${item.sourceRow}` : ''} · Posição: {formatDate(item.referenceDate ?? data.referenceDate)}<br />Origem dos parâmetros: {item.parameterSource ?? 'Não informada'}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4"><button type="button" onClick={() => { if (item) { setError(''); setEditing(false); } else onClose(); }} className={buttonClass}>Cancelar</button><button className={primaryClass}>Salvar item</button></div>
    </form>}
  </Modal>;
}

export function SettingsDialog({ data, onSave, onClose }: Common) {
  return <Modal title="Regras de reposição" description="Ajuste os parâmetros usados na análise de todos os itens." onClose={onClose}>
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); onSave({ ...data, settings: { safetyDays: Number(f.get('safetyDays')), targetDays: Number(f.get('targetDays')), considerIncoming: f.has('considerIncoming'), salesMonths: Number(f.get('salesMonths')) } }, 'Regras atualizadas.'); onClose(); }}>
      <Field label="Janela da média de vendas (meses)" hint="O relatório inicial já traz a média de quatro meses. Para recalcular outra janela, importe o histórico mensal completo."><input className={inputClass} type="number" name="salesMonths" required min="1" max="12" step="1" defaultValue={data.settings.salesMonths ?? 4} /></Field>
      <Field label="Antecedência adicional (dias)" hint="Ex.: prazo de 30 dias + antecedência de 5 dias = alerta com 35 dias, além do estoque de segurança."><input className={inputClass} type="number" name="safetyDays" required min="0" max="3650" step="1" defaultValue={data.settings.safetyDays} /></Field>
      <Field label="Cobertura adicional do estoque máximo (dias)" hint="O máximo é o ponto de pedido mais este período de consumo. A planilha usa 60 dias."><input className={inputClass} type="number" name="targetDays" required min="0" max="3650" step="1" defaultValue={data.settings.targetDays} /></Field>
      <label className="flex items-start gap-3 rounded-xl border border-zinc-200 p-4 text-sm"><input name="considerIncoming" type="checkbox" defaultChecked={data.settings.considerIncoming} className="mt-1 accent-brand-800" /><span>Considerar entradas em processo<span className="mt-1 block text-xs leading-relaxed text-zinc-500">As fontes não informam a data de chegada. Ative apenas para simulação; as entradas podem chegar depois da ruptura.</span></span></label>
      <div className="rounded-xl bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-600"><b>Como calculamos</b><p className="mt-2">Consumo diário = média mensal ÷ 30.<br />Ponto de pedido = consumo diário × (prazo + antecedência) + estoque de segurança.<br />Estoque máximo = ponto de pedido + consumo diário × cobertura adicional.</p><p className="mt-2">Insumos compartilhados somam o consumo de cada produto vinculado. Recomendações ficam bloqueadas quando esse consumo está incompleto.</p></div>
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={buttonClass}>Cancelar</button><button className={primaryClass}>Salvar regras</button></div>
    </form>
  </Modal>;
}

export function ImportDialog({ data, onSave, onClose }: Common) {
  const [mode, setMode] = useState<ImportKind>('auto');
  const [date, setDate] = useState(data.referenceDate);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const suplementar = ['vendas', 'vinculos', 'pedidos', 'caixas'].includes(mode);
  const modelos: Partial<Record<ImportKind, string>> = {
    vendas: 'Produto ERP;Mês;Quantidade vendida\r\n999999;2026-11;100\r\n',
    vinculos: 'Kit ERP;Produto ERP\r\n999998;999999\r\n',
    pedidos: 'Identificação pedido;Item ERP;Fornecedor;Quantidade aberta;Previsão entrega\r\nPC-001;999999;Fornecedor exemplo;1000;2026-12-31\r\n',
    caixas: 'Produto ERP;Material ERP;Unidades por caixa\r\n999999;999998;72\r\n',
  };
  const totalRegistros = preview ? preview.items.length + preview.kits.length + (preview.purchases?.length ?? 0) + (preview.cartons?.length ?? 0) : 0;
  async function read(file?: File) {
    if (!file) return;
    setBusy(true); setError(''); setPreview(null);
    try { setPreview(await readImportFile(file, mode, data)); } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível ler o arquivo.'); } finally { setBusy(false); }
  }
  function confirm() {
    if (!preview) return;
    try { const result = applyImport(data, preview, date); onSave(result, `Importação concluída: ${totalRegistros} registros.`); onClose(); } catch (e) { setError(e instanceof Error ? e.message : 'Importação não concluída.'); }
  }
  return <Modal title="Importar dados de estoque" description="Revise os dados antes de atualizar sua base. CSV ou XLSX, até 15 MB." onClose={onClose} wide>
    <div className="grid gap-4 sm:grid-cols-2"><Field label="Tipo de informação"><select className={inputClass} value={mode} disabled={busy} onChange={(e) => { setMode(e.target.value as ImportKind); setPreview(null); }}><option value="auto">Detectar formato / planilha do projeto</option><option value="acabado">Posição de produtos acabados</option><option value="insumo">Posição de insumos / semiacabados</option><option value="kits">Relação de kits</option><option value="parametros">Parâmetros de reposição</option><option value="vendas">Histórico mensal de vendas</option><option value="vinculos">Vínculos entre kits e produtos</option><option value="pedidos">Carteira de pedidos em aberto</option><option value="caixas">Unidades por caixa de embarque</option></select></Field><Field label={mode === 'vendas' ? 'Data de referência (meses encerrados)' : suplementar ? 'Data do relatório complementar' : 'Data da posição de estoque'}><input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} /></Field></div>
    <label className={`my-5 flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50 px-6 py-8 text-center hover:border-brand-300 ${busy ? 'pointer-events-none opacity-50' : ''}`}><Upload size={28} className="mb-3 text-brand-800" /><span className="text-sm font-semibold">{busy ? 'Analisando arquivo…' : 'Selecionar arquivo'}</span><span className="mt-1 text-xs text-zinc-500">Relatórios do ERP ou o modelo padronizado</span><input className="sr-only" aria-label="Arquivo de estoque" type="file" accept=".csv,.xlsx" disabled={busy} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} /></label>
    <button type="button" className="text-xs font-medium text-brand-800 underline underline-offset-4" onClick={() => downloadFile(`modelo-${mode}.csv`, '\uFEFF' + (modelos[mode] ?? 'Código;Descrição;Código ERP;Tipo;Grupo;Unidade;Estoque real;Média mensal;Prazo dias;Estoque mínimo\r\nEXEMPLO001;Produto de exemplo;999999;acabado;Exemplo;UN;150;60;30;20\r\n'), 'text/csv;charset=utf-8')}>Baixar modelo CSV</button>
    {preview && <div className="mt-5 rounded-xl border border-zinc-200 p-4"><div className="flex items-center gap-2 text-sm font-semibold"><FileSpreadsheet size={18} />{preview.name}</div><p className="my-3 text-sm text-zinc-500">{totalRegistros} registros · atualização por código interno</p>{preview.errors.map((s, i) => <p key={i} className="mb-1 text-xs text-red-700">{s}</p>)}{preview.warnings.map((s, i) => <p key={i} className="mb-1 text-xs text-amber-800">{s}</p>)}<div className="max-h-48 overflow-auto text-xs">
      {preview.items.slice(0, 10).map((i, n) => <p key={n} className="flex justify-between gap-2 border-b border-zinc-100 py-2"><span>{i.code} · {i.description}</span><span>{mode === 'vendas' ? Object.entries(i.salesByMonth ?? {}).map(([mes, quantidade]) => `${mes}: ${formatQty(quantidade)}`).join(' · ') : `${formatQty(i.stock)} ${i.unit}`}</span></p>)}
      {preview.kits.slice(0, 5).map((k) => <p key={k.id} className="border-b border-zinc-100 py-2">{k.id} · {k.description} · {mode === 'vinculos' ? data.items.find(i => i.id === k.productId)?.description : `${k.components.length} componentes`}</p>)}
      {preview.purchases?.slice(0, 10).map(p => <p key={JSON.stringify([p.id,p.itemId])} className="border-b border-zinc-100 py-2">{p.id} · {data.items.find(i => i.id === p.itemId)?.description} · {p.supplier} · {formatQty(p.quantity)} · {p.expectedDate ? formatDate(p.expectedDate) : 'Previsão a conferir'}</p>)}
      {preview.cartons?.slice(0, 10).map(c => <p key={JSON.stringify([c.productId,c.itemId])} className="border-b border-zinc-100 py-2">{data.items.find(i => i.id === c.productId)?.description} · {data.items.find(i => i.id === c.itemId)?.description} · {formatQty(c.unitsPerBox)} unidades/caixa</p>)}
    </div><p className="mt-3 text-[11px] leading-relaxed text-zinc-500">{suplementar ? 'Prévia das primeiras linhas. Estas informações complementam a base e preservam os saldos.' : 'Prévia das primeiras linhas. A importação atualiza registros encontrados e adiciona novos; itens ausentes do arquivo são preservados. Confira a data do relatório, pois arquivos antigos podem substituir saldos recentes.'}</p></div>}
    {!suplementar && date < data.referenceDate && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Esta posição é anterior à base atual. Use somente se deseja voltar para um saldo antigo.</p>}
    {error && <p role="alert" className="mt-4 flex gap-2 text-sm text-red-700"><AlertCircle size={18} />{error}</p>}
    <div className="mt-6 flex justify-end gap-2"><button type="button" className={buttonClass} onClick={onClose}>Cancelar</button><button type="button" className={primaryClass} disabled={!preview || !!preview.errors.length || busy || !date} onClick={confirm}>Confirmar importação</button></div>
  </Modal>;
}

export function KitDialog({ data, kit, rascunho, onSave, onClose }: Common & { kit?: StockKit; rascunho?: RascunhoKit }) {
  const [productId, setProductId] = useState(kit?.productId ?? '');
  const [parts, setParts] = useState(() => kit?.components ?? rascunho?.componentes.map((parte) => {
    const item = data.items.find((i) => i.id === parte.itemId) ?? parte;
    return { code: item.code, erpCode: item.erpCode, description: item.description, quantity: parte.quantity };
  }) ?? []);
  const [selected, setSelected] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [error, setError] = useState('');
  const products = data.items.filter((i) => i.kind === 'acabado');
  const inputs = data.items.filter((i) => i.kind === 'insumo');
  const other = data.kits.find((k) => k.id !== kit?.id && k.productId === productId);
  const jaSalvo = rascunho && data.kits.some((k) => k.id === rascunho.id);
  const materiaisMudaram = rascunho?.componentes.some((parte) => !data.items.some((item) => item.id === parte.itemId));
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (jaSalvo || materiaisMudaram) return;
    if (!parts.length) { setError('Adicione pelo menos um componente.'); return; }
    const description = String(new FormData(e.currentTarget).get('description')).trim();
    if (!description) { setError('Informe o nome da composição.'); return; }
    if (rascunho && data.kits.some((k) => normalizeText(k.description.trim()) === normalizeText(description))) {
      setError('Já existe uma composição com esse nome. Confira o kit em Estrutura e kits ou escolha outro nome.');
      return;
    }
    const next: StockKit = { id: kit?.id ?? rascunho?.id ?? `manual-${crypto.randomUUID()}`, description, productId: productId || null, linkSource: productId ? 'manual' : null, components: parts, productCode: products.find((p) => p.id === productId)?.code };
    const nextData = { ...data, kits: [...data.kits.filter((k) => k.id !== next.id).map((k) => k.productId && k.productId === productId ? { ...k, productId: null, linkSource: null } : k), next] };
    const checked = analyzeKits(nextData).get(next.id)!;
    if (rascunho ? checked.issues.length > 0 : checked.issues.some((i) => /circular|si mesmo|Quantidade/.test(i))) { setError(checked.issues.join(' ')); return; }
    onSave(nextData, 'Composição salva.'); onClose();
  }
  return <Modal title={kit ? 'Editar composição e vínculo' : rascunho ? 'Revisar composição do kit' : 'Nova composição'} description={rascunho ? 'Confira o nome e as quantidades por kit antes de salvar.' : 'Defina quanto de cada material é necessário para produzir uma unidade.'} onClose={onClose} wide>
    <form onSubmit={save} className="space-y-5"><Field label="Nome da composição"><input className={inputClass} name="description" required maxLength={250} defaultValue={kit?.description ?? rascunho?.nome} /></Field><Field label="Produto acabado atendido"><select className={inputClass} value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">Sem vínculo — revisar depois</option>{products.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.description}</option>)}</select></Field>
      {other && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Ao salvar, esta composição substituirá o vínculo de “{other.description}”. A composição anterior ficará disponível sem vínculo.</p>}
      <div className="max-h-64 overflow-auto rounded-lg border border-zinc-200">
        {parts.map((p, i) => <div key={i} className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 p-3 text-xs">
          <span className="min-w-0 flex-1 basis-32">{p.code} · {p.description}<span className="mt-1 block text-zinc-500">ERP {p.erpCode || 'não informado'}</span></span>
          {rascunho ? <label className="flex shrink-0 items-center gap-1.5">
            <input
              type="number"
              aria-label={`Quantidade por kit de ${p.description}`}
              className={`${inputClass} !w-24`}
              required
              step="any"
              min={0}
              max={1e12}
              value={p.quantity || ''}
              onChange={(event) => {
                const novo = Number(event.target.value);
                setParts((atuais) => atuais.map((parte, index) => index === i ? { ...parte, quantity: novo } : parte));
              }}
            />
            por kit
          </label> : <span className="shrink-0">{formatQty(p.quantity, 4)} por unidade</span>}
          <button type="button" aria-label={`Remover ${p.code}`} className="text-red-700 underline" onClick={() => setParts((atuais) => atuais.filter((_, n) => n !== i))}>Remover</button>
        </div>)}
        {!parts.length && <p className="p-5 text-sm text-zinc-500">Nenhum componente adicionado.</p>}
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_100px_auto]"><Field label="Material"><select value={selected} onChange={(e) => setSelected(e.target.value)} className={inputClass}><option value="">Selecionar insumo…</option>{inputs.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.description} ({p.unit})</option>)}</select></Field><Field label="Quantidade"><input type="number" min="0.000001" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={inputClass} /></Field><button type="button" className={buttonClass} disabled={!selected || !Number.isFinite(Number(quantity)) || Number(quantity) <= 0} onClick={() => { const p = inputs.find((i) => i.id === selected)!; setParts([...parts, { code: p.code, erpCode: p.erpCode, description: p.description, quantity: Number(quantity) }]); setSelected(''); setQuantity('1'); }}>Adicionar</button></div>
      <p className="text-xs leading-relaxed text-zinc-500">Materiais repetidos são somados dentro da composição. A capacidade é calculada por kit. Produções diferentes disputam o mesmo saldo.</p>
      {jaSalvo && <p role="status" className="text-sm text-zinc-600">Este rascunho já foi salvo em Estrutura e kits.</p>}
      {materiaisMudaram && <p role="alert" className="text-sm text-red-700">Um material do rascunho saiu da base. Peça ao assistente para preparar uma nova composição.</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={buttonClass}>Cancelar</button><button className={primaryClass} disabled={!!jaSalvo || materiaisMudaram}>Salvar composição</button></div>
    </form>
  </Modal>;
}
