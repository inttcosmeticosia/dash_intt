'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AlertTriangle, Bot, Boxes, ChevronRight, ExternalLink, Globe, LayoutDashboard, LogOut, Menu, MessageSquare, Package, PanelLeftClose, PanelLeftOpen, UserCheck, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PeriodFilter } from '@/components/PeriodFilter';
import { AssistenteFlutuante } from '@/components/AssistenteFlutuante';
import { FilterProvider } from '@/contexts/FilterContext';
import { KitDraftProvider } from '@/contexts/KitDraftContext';
import { signOut } from '@/services/analytics';

const navGroups = [
  { titulo: 'Atendimento', itens: [
    { href: '/dashboard', label: 'Visão geral', icon: LayoutDashboard, descricao: 'Acompanhe as conversas, os encaminhamentos e os caminhos dos seus clientes.' },
    { href: '/dashboard/reclamacoes', label: 'Reclamações e suporte', icon: AlertTriangle, descricao: 'Encontre os atendimentos que precisam de atenção e acompanhe as solicitações de suporte.' },
    { href: '/dashboard/handoffs', label: 'Representantes', icon: UserCheck, descricao: 'Entenda como os clientes chegam à equipe comercial e aos representantes.' },
    { href: '/dashboard/site', label: 'Enviados ao site', icon: ExternalLink, descricao: 'Acompanhe os clientes que receberam o link da loja durante o atendimento.' },
  ] },
  { titulo: 'Clientes', itens: [
    { href: '/dashboard/produtos', label: 'Mais solicitados', icon: Package, descricao: 'Veja os produtos e termos mais citados nas conversas dos clientes.' },
    { href: '/dashboard/internacional', label: 'Internacional', icon: Globe, descricao: 'Conheça a distribuição dos atendimentos realizados fora do Brasil.' },
  ] },
  { titulo: 'Operações', itens: [
    { href: '/dashboard/estoque', label: 'Estoque e reposição', icon: Boxes, descricao: 'Planejamento de estoque e produção.' },
  ] },
  { titulo: 'Inteligência artificial', itens: [
    { href: '/dashboard/agente', label: 'Agente', icon: MessageSquare, descricao: 'Seu assistente para consultar e entender a operação.' },
    { href: '/dashboard/prompt-cris', label: 'Prompt da Cris', icon: Bot, descricao: 'Gerencie as instruções da Cris, revise propostas e acompanhe cada versão publicada.' },
  ] },
];
const nav = navGroups.flatMap((g) => g.itens);

function SidebarNav({ pathname, onNavigate, onLogout }: { pathname: string; onNavigate: () => void; onLogout: () => void }) {
  return <>
    <Link href="/dashboard" onClick={onNavigate} className="app-brand" aria-label="INTT Analytics — início">
      <Image src="/logo-intt-letra-amarela.webp" alt="INTT Cosméticos" width={110} height={80} priority />
      <span className="app-brand-caption"><strong>Analytics</strong><br />Uma visão da operação</span>
    </Link>
    <nav aria-label="Menu principal" className="app-nav scroll-escuro">
      {navGroups.map((g) => <div key={g.titulo} className="app-nav-group"><p className="app-nav-group-label">{g.titulo}</p>{g.itens.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={onNavigate} className="app-nav-link" aria-current={pathname === href ? 'page' : undefined} title={label}><Icon size={17} strokeWidth={1.7} className="shrink-0" /><span className="app-nav-label">{label}</span></Link>)}</div>)}
    </nav>
    <div className="app-sidebar-footer"><p><strong className="font-medium text-zinc-200">INTT Analytics</strong><br />Atendimento e operações</p><button type="button" onClick={onLogout} title="Sair da plataforma"><LogOut size={15} /><span>Sair da plataforma</span></button></div>
  </>;
}

export function DashboardShell({ children, userId }: { children: React.ReactNode; userId: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const isAgente = pathname === '/dashboard/agente';
  const isStock = pathname === '/dashboard/estoque';
  const semPeriodo = isAgente || isStock || pathname === '/dashboard/prompt-cris';
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
  const current = nav.find((n) => n.href === pathname);
  const group = navGroups.find((g) => g.itens.some((i) => i.href === pathname));
  const title = current?.label ?? 'Dashboard';
  const PageIcon = current?.icon;

  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const drawer = drawerRef.current;
    const previousFocus = document.activeElement as HTMLElement | null;
    drawer?.querySelector<HTMLElement>('button, a')?.focus();
    function keyboard(e: KeyboardEvent) {
      if (e.key === 'Escape') { setMenuOpen(false); return; }
      if (e.key !== 'Tab' || !drawer) return;
      const elements = [...drawer.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)')];
      const first = elements[0], last = elements[elements.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
    document.addEventListener('keydown', keyboard);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', keyboard); previousFocus?.focus(); };
  }, [menuOpen]);

  async function handleLogout() { setMenuOpen(false); await signOut(); router.push('/login'); router.refresh(); }
  const closeMenu = () => setMenuOpen(false);

  return <FilterProvider><KitDraftProvider key={userId}>
    <a href="#conteudo-principal" className="app-skip-link">Pular para o conteúdo</a>
    <div className={cn('app-frame', isAgente && 'app-frame--chat')}>
      <aside className={cn('app-sidebar app-sidebar-desktop scroll-escuro', collapsed && 'app-sidebar--collapsed')}><SidebarNav pathname={pathname} onNavigate={closeMenu} onLogout={handleLogout} /></aside>
      {menuOpen && <div className="fixed inset-0 z-50 md:hidden"><div aria-hidden="true" onClick={closeMenu} className="absolute inset-0 bg-zinc-950/50 backdrop-blur-[2px]" /><aside id="menu-mobile" ref={drawerRef} role="dialog" aria-modal="true" aria-label="Navegação da plataforma" className="app-sidebar absolute inset-y-0 left-0 !w-[min(280px,88vw)] shadow-2xl"><button type="button" aria-label="Fechar menu" onClick={closeMenu} className="absolute right-3 top-3 rounded-lg p-1.5 text-zinc-300 hover:bg-white/10"><X size={18} /></button><SidebarNav pathname={pathname} onNavigate={closeMenu} onLogout={handleLogout} /></aside></div>}
      <div className="app-main">
        <header className="app-topbar">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" className="app-mobile-menu-button" aria-label="Abrir menu" aria-expanded={menuOpen} aria-controls="menu-mobile" onClick={() => setMenuOpen(true)}><Menu size={18} /></button>
            <button type="button" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'} aria-expanded={!collapsed} className="hidden rounded-lg p-2 text-zinc-500 transition hover:bg-zinc-100 md:block">{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button>
            <nav aria-label="Localização" className="app-breadcrumb"><span className="app-breadcrumb-root">INTT Analytics</span><ChevronRight size={12} className="app-breadcrumb-root shrink-0 text-zinc-300" /><span className="hidden lg:inline">{group?.titulo ?? 'Plataforma'}</span><ChevronRight size={12} className="hidden shrink-0 text-zinc-300 lg:block" /><strong>{title}</strong></nav>
          </div>
          {!semPeriodo && <div className="w-full sm:ml-auto sm:w-auto"><PeriodFilter /></div>}
          {semPeriodo && <span className="hidden text-[11px] text-zinc-500 sm:block">{isStock ? 'Planejamento de operações' : 'Inteligência para sua equipe'}</span>}
        </header>
        <main id="conteudo-principal" tabIndex={-1} className={isAgente ? 'app-chat-content' : cn('app-content', !isStock && 'app-report-content')}>
          {!isAgente && !isStock && <header className="app-page-heading report-heading">
            <div className="min-w-0">
              <p className="app-eyebrow">{group?.titulo ?? 'Plataforma'}</p>
              <h1>{title}</h1>
              {current?.descricao && <p className="report-heading-description">{current.descricao}</p>}
            </div>
            {PageIcon && <span className="report-heading-icon" aria-hidden="true"><PageIcon size={24} strokeWidth={1.6} /></span>}
          </header>}
          {children}
        </main>
      </div>
    </div>
    <AssistenteFlutuante key={userId} userId={userId} pathname={pathname} hidden={isAgente || menuOpen} />
  </KitDraftProvider></FilterProvider>;
}
