'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Boxes, CalendarDays, Check, Download, FileSpreadsheet, GitBranch, Layers3, Package, Plus, Search, Settings2, ShoppingCart, Upload } from 'lucide-react';
import { estoqueStorageKey } from '@/lib/agente-plataforma';
import { useKitDraft } from '@/contexts/KitDraftContext';
import { analyzeStock, formatDate, formatQty, normalizeText, STATUS, validateStockData } from '@/lib/estoque/calculos';
import { correspondeBuscaEstoque } from '@/lib/estoque/busca';
import { aplicarCorrecoesIniciais } from '@/lib/estoque/correcoes';
import type { StockAnalysis, StockData, StockKit, StockSource } from '@/lib/estoque/types';
import { ItemDialog, ImportDialog, KitDialog, SettingsDialog } from './EstoqueDialogs';
import { EstoqueKits } from './EstoqueKits';
import { EstoqueResumo } from './EstoqueResumo';
import { EstoqueCompras } from './EstoqueCompras';
import { planoDeCompras } from '@/lib/estoque/planejamento';
import { EstoqueCategorias, EstoqueGuia } from './EstoqueLeitura';
import { buttonClass, csvCell, downloadFile, inputClass, primaryClass } from './EstoqueUI';

const tabs = [
  { id: 'resumo', label: 'Visão geral', icon: Layers3 },
  { id: 'acabado', label: 'Produtos acabados', icon: Package },
  { id: 'insumo', label: 'Insumos e semiacabados', icon: Boxes },
  { id: 'compras', label: 'Planejamento de compras', icon: ShoppingCart },
  { id: 'kits', label: 'Estrutura e kits', icon: GitBranch },
  { id: 'importacoes', label: 'Importações', icon: FileSpreadsheet },
] as const;
type Tab = typeof tabs[number]['id'];
type Dialog = { type: 'item'; analysis?: StockAnalysis } | { type: 'import' | 'settings' } | { type: 'kit'; kit?: StockKit } | null;

export default function EstoqueDashboard({ initialData, userId }: { initialData: StockData; userId: string }) {
  const storageKey = estoqueStorageKey(userId);
  const { kitEmRevisao, fecharRevisao } = useKitDraft();
  const [data, setData] = useState(initialData);
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState('Carregando dados salvos…');
  const [storageError, setStorageError] = useState('');
  const [tab, setTab] = useState<Tab>('resumo');
  const [buscaGlobal, setBuscaGlobal] = useState('');
  const [kitAberto, setKitAberto] = useState<{ id: string; key: string } | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('todos');
  const [group, setGroup] = useState('todos');
  const [sort, setSort] = useState('prioridade');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState('');
  const restoreInput = useRef<HTMLInputElement>(null);
  const [openedAt] = useState(() => Date.now());

  useEffect(() => {
    // O estado persistido só existe no navegador; a carga inicial permanece protegida pelo servidor.
    let active = true;
    void Promise.resolve().then(() => {
    if (!active) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const saved: unknown = JSON.parse(raw);
        if (validateStockData(saved)) {
          const corrected = aplicarCorrecoesIniciais(saved, initialData);
          setData({ ...corrected, parametersWithoutBalance: corrected.parametersWithoutBalance ?? initialData.parametersWithoutBalance });
          if (corrected !== saved) {
            localStorage.setItem(storageKey, JSON.stringify(corrected));
            setNotice('A composição da carga inicial foi corrigida com base no relatório original.');
          }
        }
        else setStorageError('O arquivo salvo neste navegador está inválido. A carga inicial foi aberta; restaure um backup válido para continuar.');
      }
      if (!raw) setData(initialData);
      setSaveState(raw ? 'Dados carregados deste navegador' : initialData.sources.length ? 'Carga inicial dos arquivos recebidos' : 'Importação manual');
    } catch { setStorageError('Não foi possível ler os dados salvos. Exporte um backup após editar para preservar seu trabalho.'); }
    setReady(true);
    });
    return () => { active = false; };
  }, [storageKey, initialData]);

  function commit(next: StockData, message: string) {
    if (!ready) return;
    const updated = { ...next, updatedAt: new Date().toISOString() };
    if (!validateStockData(updated)) { setNotice('Os dados não passaram na validação. A alteração não foi aplicada.'); return; }
    setData(updated); setNotice(message);
    try { localStorage.setItem(storageKey, JSON.stringify(updated)); setSaveState('Alterações salvas neste navegador'); setStorageError(''); }
    catch { setStorageError('As alterações estão apenas nesta sessão: o navegador não permitiu salvar. Exporte um backup agora.'); setSaveState('Salvamento indisponível'); }
  }

  useEffect(() => { if (!notice) return; const id = setTimeout(() => setNotice(''), 7000); return () => clearTimeout(id); }, [notice]);

  const analysis = useMemo(() => analyzeStock(data), [data]);
  const compra = useMemo(() => planoDeCompras(data, analysis), [data, analysis]);
  const byId = useMemo(() => new Map(data.items.map((i) => [i.id, i])), [data.items]);
  const search = normalizeText(query.trim());
  const unclassified = 'Sem categoria';
  const groups = [...new Set(data.items.filter((i) => i.kind === tab).map((i) => i.group.trim() || unclassified))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const typeItems = analysis.items.filter((a) => a.item.kind === tab);
  const criticalInTab = typeItems.filter((a) => a.status === 'critico').length;
  const stockedErp = new Set(data.items.map((item) => item.erpCode));
  const parametersWithoutBalance = tab === 'acabado' && group === 'todos' && ['todos', 'pendencias'].includes(status)
    ? (data.parametersWithoutBalance ?? []).filter((item) => !stockedErp.has(item.erpCode)
      && correspondeBuscaEstoque(search, item.code, item.erpCode, item.description))
    : [];
  const filtered = typeItems.filter((a) => {
    const matchesStatus = status === 'todos' || status === a.status
      || (status === 'urgentes' && (a.status === 'critico' || a.status === 'repor'))
      || (status === 'pendencias' && a.pending.length > 0);
    return matchesStatus
      && (group === 'todos' || (a.item.group.trim() || unclassified) === group)
      && correspondeBuscaEstoque(search, a.item.code, a.item.erpCode, a.item.description);
  }).sort((a, b) => (sort === 'prioridade' ? STATUS[a.status].order - STATUS[b.status].order : 0)
    || a.item.description.localeCompare(b.item.description, 'pt-BR'));
  const stale = Math.floor((openedAt - Date.parse(`${data.referenceDate}T12:00:00-03:00`)) / 86400000) > 2;
  const semBase = data.sources.length === 0 && data.items.length === 0 && data.kits.length === 0;
  const buscaGlobalAtiva = buscaGlobal.trim().length >= 2;
  const encontrados = buscaGlobalAtiva ? analysis.items.filter(({ item }) => correspondeBuscaEstoque(buscaGlobal, item.code, item.erpCode, item.description)) : [];
  const kitsEncontrados = buscaGlobalAtiva ? data.kits.filter(kit => {
    const product = kit.productId ? byId.get(kit.productId) : undefined;
    return correspondeBuscaEstoque(buscaGlobal, kit.id, kit.productCode, kit.description, product?.code, product?.erpCode, product?.description)
      || kit.components.some(c => correspondeBuscaEstoque(buscaGlobal, c.code, c.erpCode, c.description))
      || analysis.kits.get(kit.id)?.leaves.some(c => {
        const item = byId.get(c.itemId);
        return item && correspondeBuscaEstoque(buscaGlobal, item.code, item.erpCode, item.description);
      });
  }) : [];
  const cadastrosEncontrados = buscaGlobalAtiva ? (data.parametersWithoutBalance ?? []).filter(p => !stockedErp.has(p.erpCode)
    && correspondeBuscaEstoque(buscaGlobal, p.code, p.erpCode, p.description)) : [];

  function navigate(next: Tab, nextStatus = 'todos') { setTab(next); setStatus(nextStatus); setGroup('todos'); setQuery(''); setKitAberto(null); }
  function exportCsv() {
    const rows = [['Código', 'Código ERP', 'Descrição', 'Tipo', 'Grupo', 'Unidade', 'Saldo disponível', 'Consumo mensal', 'Prazo dias', 'Estoque segurança', 'Cobertura dias', 'Ponto de pedido', 'Máximo', 'Quantidade sugerida', 'Data de pedido', 'Situação', 'Motivo', 'Pendências'], ...filtered.map((a) => [a.item.code, a.item.erpCode, a.item.description, a.item.kind, a.item.group, a.item.unit, a.item.stock, a.monthlyDemand, a.item.leadTimeDays, a.item.minimumStock, a.coverageDays, a.reorderPoint, a.targetStock, a.suggestedQuantity, a.orderDate, STATUS[a.status].label, a.reason, a.pending.join(' ')])];
    downloadFile(`estoque-${tab}-${data.referenceDate}.csv`, '\uFEFF' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  }
  function exportBackup() { downloadFile(`backup-estoque-intt-${data.referenceDate}.json`, JSON.stringify(data, null, 2), 'application/json'); }
  async function restore(file?: File) {
    if (!file) return;
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error('O backup excede 15 MB.');
      const value: unknown = JSON.parse(await file.text());
      if (!validateStockData(value)) throw new Error('Backup inválido ou de uma versão incompatível.');
      // A substituição só ocorre após validação e confirmação do backup selecionado.
      if (window.confirm(`Restaurar ${value.items.length} itens e ${value.kits.length} estruturas do backup “${file.name}”? Esta ação substitui a base deste navegador.`)) commit(value, 'Backup restaurado.');
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Não foi possível restaurar o backup.'); }
  }

  return <div className="mx-auto max-w-[1600px] space-y-6 text-zinc-900">
    <section className="flex flex-wrap items-start justify-between gap-4">
      <div><div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-800"><span className="h-1.5 w-1.5 rounded-full bg-brand-800" />Planejamento de operações</div><h1 className="text-[28px] font-semibold tracking-[-0.04em] sm:text-[34px]">Estoque e reposição</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-500">Do produto ao insumo. Antecipe a reposição e acompanhe o que sua produção precisa.</p></div>
      <div className="flex flex-wrap gap-2"><button type="button" className={buttonClass} onClick={() => setDialog({ type: 'settings' })} disabled={!ready}><Settings2 size={16} />Regras</button><button type="button" className={buttonClass} onClick={() => setDialog({ type: 'item' })} disabled={!ready}><Plus size={16} />Cadastrar item</button><button type="button" className={primaryClass} onClick={() => setDialog({ type: 'import' })} disabled={!ready}><Upload size={16} />Importar dados</button></div>
    </section>

    <div className="flex flex-wrap items-center justify-between gap-3 surface px-4 py-3 text-xs text-zinc-500">
      <span className="flex items-center gap-2"><CalendarDays size={15} />{semBase
        ? 'Importe um relatório para começar a acompanhar o estoque.'
        : <span>Dados do relatório de <b className="text-zinc-800">{formatDate(data.referenceDate)}</b>{stale && <span className="ml-2 text-amber-700">· Importe um relatório recente antes de decidir compras</span>}</span>}
      </span>
      <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-bronze-500" />Protótipo · {saveState}</span>
    </div>
    {storageError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{storageError} <button type="button" className="font-semibold underline" onClick={exportBackup}>Exportar backup</button></div>}

    <section className="surface p-4">
      <label className="mb-2 block text-xs font-semibold" htmlFor="busca-global-estoque">Pesquisar em todo o estoque</label>
      <div className="relative"><Search size={16} className="pointer-events-none absolute left-3 top-3 text-zinc-500" /><input id="busca-global-estoque" type="search" className={`${inputClass} pl-9`} value={buscaGlobal} onChange={e => setBuscaGlobal(e.target.value)} placeholder="Nome, código auxiliar ou ERP de produto, insumo ou kit…" /></div>
      {buscaGlobalAtiva && <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-zinc-100 text-xs">
        {encontrados.length + kitsEncontrados.length + cadastrosEncontrados.length === 0 && <p className="p-3 text-zinc-600">Nenhum cadastro encontrado. Confira o nome ou o código.</p>}
        {encontrados.slice(0, 20).map(a => <button type="button" key={a.item.id} className="flex w-full items-center justify-between gap-3 border-b border-zinc-100 p-3 text-left hover:bg-zinc-50" onClick={() => { setBuscaGlobal(''); setDialog({ type: 'item', analysis: a }); }}>
          <span><b>{a.item.description}</b><span className="ml-2 text-zinc-500">{a.item.code} · ERP {a.item.erpCode}</span></span>
          <span className="shrink-0 text-zinc-600">{a.item.kind === 'acabado' ? 'Produto' : 'Material'}</span>
        </button>)}
        {kitsEncontrados.slice(0, 20).map(k => <button type="button" key={k.id} className="flex w-full items-center justify-between gap-3 border-b border-zinc-100 p-3 text-left hover:bg-zinc-50" onClick={() => { setBuscaGlobal(''); navigate('kits'); setKitAberto({ id: k.id, key: crypto.randomUUID() }); }}>
          <span><b>{k.description}</b><span className="ml-2 text-zinc-500">ERP do kit {k.id}</span></span><span className="shrink-0 text-zinc-600">Kit</span>
        </button>)}
        {cadastrosEncontrados.map(p => <button type="button" key={p.erpCode} className="flex w-full items-center justify-between gap-3 p-3 text-left hover:bg-zinc-50" onClick={() => { navigate('acabado'); setQuery(p.erpCode); setBuscaGlobal(''); }}>
          <span><b>{p.description}</b><span className="ml-2 text-zinc-500">{p.code} · ERP {p.erpCode}</span></span><span className="shrink-0 text-zinc-600">Saldo a conferir</span>
        </button>)}
        {(encontrados.length > 20 || kitsEncontrados.length > 20) && <p className="p-3 text-zinc-600">Encontramos {encontrados.length} itens e {kitsEncontrados.length} kits. Refine o nome ou informe o código para localizar um cadastro específico.</p>}
      </div>}
    </section>

    <div role="tablist" aria-label="Seções de estoque" className="stock-tabs">{tabs.map(({ id, label, icon: Icon }) => <button type="button" role="tab" disabled={!ready} aria-selected={tab === id} id={`tab-${id}`} aria-controls="estoque-panel" key={id} onClick={() => navigate(id)} className={`flex shrink-0 items-center gap-2 border-b-2 px-4 pb-3 pt-2 text-sm font-medium transition ${tab === id ? 'border-brand-800 text-brand-800' : 'border-transparent text-zinc-500 hover:text-zinc-800'}`}><Icon size={16} />{label}</button>)}</div>

    <div id="estoque-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
    {tab === 'resumo' && <EstoqueResumo
      data={data}
      items={analysis.items}
      onItem={(item) => setDialog({ type: 'item', analysis: item })}
      onList={navigate}
      onKits={() => navigate('kits')}
      onCompras={() => navigate('compras')}
      onSettings={() => setDialog({ type: 'settings' })}
    />}

    {(tab === 'acabado' || tab === 'insumo') && <>
      <EstoqueGuia tab={tab} />
      <section className="surface overflow-hidden">
        <PanelHeading
          title={tab === 'acabado' ? 'Produtos acabados' : 'Insumos e semiacabados'}
          subtitle={tab === 'acabado' ? 'Produtos prontos para venda, organizados pelas categorias do relatório.' : 'Materiais da produção, separados em categorias como bisnagas, cartuchos e etiquetas.'}
          action={<button type="button" className={buttonClass} onClick={exportCsv}><Download size={14} />Exportar CSV</button>}
        />
        <div className="border-y border-zinc-100 bg-zinc-50 px-5 py-3 text-sm text-zinc-700">
          <strong>{formatQty(criticalInTab)} de {formatQty(typeItems.length)} itens estão críticos.</strong>
          <p className="mt-1 text-xs leading-relaxed">
            {sort === 'prioridade' ? 'Dentro de cada categoria, os itens críticos aparecem primeiro.' : 'Itens em ordem alfabética dentro de cada categoria. Use o filtro de situação para ver os que precisam de atenção.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-100 px-5 py-4">
          <SearchBox value={query} onChange={setQuery} />
          <select aria-label="Filtrar por situação" className={`${inputClass} sm:!w-auto`} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="todos">Todas as situações</option>
            <option value="urgentes">Críticos ou a repor</option>
            <option value="pendencias">Com dados para revisar</option>
            {Object.entries(STATUS).map(([value, entry]) => <option value={value} key={value}>{entry.label}</option>)}
          </select>
          <select aria-label="Filtrar por categoria" className={`${inputClass} sm:!w-auto sm:max-w-64`} value={group} onChange={(event) => setGroup(event.target.value)}>
            <option value="todos">Todas as categorias</option>
            {groups.map((value) => <option key={value}>{value}</option>)}
          </select>
          <label className="flex items-center gap-2 text-xs text-zinc-600">Ordenar por
            <select className={`${inputClass} !w-auto`} value={sort} onChange={(event) => setSort(event.target.value)}>
              <option value="prioridade">Prioridade</option>
              <option value="nome">Nome do item</option>
            </select>
          </label>
        </div>
        {parametersWithoutBalance.length > 0 && <section aria-label="Produtos com saldo a conferir" className="m-4 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 sm:m-5">
          <h4 className="text-sm font-semibold text-amber-950">Produtos com saldo a conferir</h4>
          <p className="mt-1 text-xs text-amber-900">O cadastro e os parâmetros foram encontrados na planilha. O saldo está ausente do relatório de {formatDate(data.referenceDate)}.</p>
          <ul className="mt-3 space-y-2">
            {parametersWithoutBalance.map((item) => <li key={item.erpCode} className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200/70 pt-2 text-xs text-amber-950">
              <span><strong>{item.description}</strong> · {item.code} · ERP {item.erpCode}</span>
              <span>Prazo de reposição {item.leadTimeDays == null ? 'pendente' : `${item.leadTimeDays} dias`} · Estoque mínimo {formatQty(item.minimumStock)}</span>
            </li>)}
          </ul>
        </section>}
        {(filtered.length > 0 || parametersWithoutBalance.length === 0) && <EstoqueCategorias
          key={JSON.stringify([tab, search, status, group, sort])}
          rows={filtered} isMaterial={tab === 'insumo'} expandMatches={!!search || group !== 'todos'} referenceDate={data.referenceDate}
          onOpen={(analysis) => setDialog({ type: 'item', analysis })} />}
      </section>
    </>}

    {tab === 'compras' && <EstoqueCompras data={data} planos={compra}
      onEdit={item => setDialog({ type: 'item', analysis: item })}
      onKit={kit => setDialog({ type: 'kit', kit })}
      onSettings={() => setDialog({ type: 'settings' })}
      onImport={() => setDialog({ type: 'import' })} />}
    {tab === 'kits' && <EstoqueKits key={kitAberto?.key ?? 'kits'} initialKitId={kitAberto?.id} kits={analysis.kits} items={byId} referenceDate={data.referenceDate} onEdit={(kit) => setDialog({ type: 'kit', kit })} />}

    {tab === 'importacoes' && <div className="space-y-6"><section className="grid gap-6 surface p-6 lg:grid-cols-2"><div><span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-800"><Upload size={22} /></span><h3 className="text-lg font-semibold">Atualize sua posição de estoque</h3><p className="mt-2 max-w-lg text-sm leading-relaxed text-zinc-500">Importe relatórios CSV do ERP ou a planilha XLSX do projeto. Você confere uma prévia antes de confirmar a atualização.</p><button className={`${primaryClass} mt-5`} onClick={() => setDialog({ type: 'import' })}><Plus size={16} />Nova importação</button></div><div className="rounded-xl bg-zinc-50 p-5"><h4 className="text-sm font-semibold">Sua base neste protótipo</h4><p className="mt-2 text-xs leading-6 text-zinc-500">As alterações são salvas neste navegador e neste usuário. Elas não são compartilhadas com outros computadores. A integração automática com ERP e o armazenamento compartilhado ficam para a próxima etapa.</p><div className="mt-4 flex flex-wrap gap-2"><button className={buttonClass} onClick={exportBackup}><ArrowDownToLine size={15} />Exportar backup</button><button className={buttonClass} onClick={() => restoreInput.current?.click()}>Restaurar backup</button><input ref={restoreInput} className="hidden" type="file" accept=".json" aria-label="Restaurar backup de estoque" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ''; }} /></div></div></section><HistoricoImportacoes fontes={data.sources} /></div>}
    </div>
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-4 text-[11px] text-zinc-500"><span>INTT · Planejamento de estoque</span><span>Base manual · Sem integração automática com o ERP</span></footer>
    {notice && <div role="status" className="fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-3 surface px-5 py-4 text-sm shadow-xl"><Check size={18} className="mt-0.5 shrink-0 text-brand-800" /><span>{notice}</span><button aria-label="Fechar aviso" className="ml-2 text-zinc-500" onClick={() => setNotice('')}>×</button></div>}
    {dialog?.type === 'item' && <ItemDialog data={data} analysis={dialog.analysis} onSave={commit} onClose={() => setDialog(null)} />}
    {dialog?.type === 'settings' && <SettingsDialog data={data} onSave={commit} onClose={() => setDialog(null)} />}
    {dialog?.type === 'import' && <ImportDialog data={data} onSave={commit} onClose={() => setDialog(null)} />}
    {dialog?.type === 'kit' && <KitDialog data={data} kit={dialog.kit} onSave={commit} onClose={() => setDialog(null)} />}
    {ready && !dialog && kitEmRevisao && <KitDialog
      key={kitEmRevisao.id}
      data={data}
      rascunho={kitEmRevisao}
      onSave={(next, mensagem) => { commit(next, mensagem); navigate('kits'); }}
      onClose={fecharRevisao}
    />}
  </div>;
}

function PanelHeading({ title, subtitle, action }: { title: string; subtitle: string; action?: React.ReactNode }) { return <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5"><div><h3 className="text-sm font-semibold">{title}</h3><p className="mt-1 text-xs leading-relaxed text-zinc-500">{subtitle}</p></div>{action}</div>; }

function HistoricoImportacoes({ fontes }: { fontes: StockSource[] }) {
  const [busca, setBusca] = useState('');
  const grupos = new Map<string, { fonte: StockSource; importacoes: number }>();
  for (const fonte of fontes) {
    const kind = fonte.kind === 'insumo' ? 'insumos' : fonte.kind;
    const key = JSON.stringify([fonte.name, kind, fonte.rows, fonte.referenceDate]);
    const grupo = grupos.get(key);
    if (grupo) grupo.importacoes++;
    else grupos.set(key, { fonte: { ...fonte, kind }, importacoes: 1 });
  }
  return <section className="surface overflow-hidden">
    <PanelHeading title="Fontes e histórico de importações" subtitle="Relatórios iguais ficam agrupados. As reimportações ficam registradas aqui e atualizam os itens pelo código ERP." />
    <div className="px-5 pb-4"><input type="search" className={inputClass} aria-label="Buscar relatório importado" placeholder="Buscar nome do arquivo, tipo ou data…" value={busca} onChange={e => setBusca(e.target.value)} /></div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[650px] text-left text-xs">
        <thead className="bg-zinc-50 text-[11px] uppercase tracking-wide text-zinc-500"><tr>
          {['Arquivo', 'Informação', 'Registros', 'Data da posição', 'Ocorrências'].map((label) => <th key={label} scope="col" className="px-5 py-3 font-medium">{label}</th>)}
        </tr></thead>
        <tbody>
          {[...grupos].filter(([, { fonte }]) => correspondeBuscaEstoque(busca, fonte.name, fonte.kind, fonte.referenceDate, formatDate(fonte.referenceDate))).map(([key, { fonte, importacoes }]) => <tr className="border-t border-zinc-100" key={key}>
            <td className="px-5 py-4 font-medium">{fonte.name}</td>
            <td className="px-5 py-4 text-zinc-600">{fonte.kind}</td>
            <td className="px-5 py-4 text-zinc-600">{formatQty(fonte.rows)}</td>
            <td className="px-5 py-4 text-zinc-600">{formatDate(fonte.referenceDate)}</td>
            <td className="px-5 py-4 text-zinc-600">{formatQty(importacoes)}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
  </section>;
}

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) { return <div className="relative min-w-48 flex-1"><Search size={15} className="pointer-events-none absolute left-3 top-3 text-zinc-500" /><input aria-label="Buscar código, ERP ou descrição" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Buscar código ou descrição…" className={`${inputClass} pl-9`} /></div>; }
