'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { ArrowRight, Boxes, ChartNoAxesCombined, Eye, EyeOff, Loader2, MessageSquare, ShieldCheck } from 'lucide-react';
import { signIn } from '@/services/analytics';

function safeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/dashboard') || raw.startsWith('//') || raw.includes('\\') || raw.includes('://')) return '/dashboard';
  return raw;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setError(''); setLoading(true);
    try { await signIn(email, password); router.push(safeNextPath(searchParams.get('next'))); router.refresh(); }
    catch { setError('Não foi possível entrar. Confira seu e-mail e sua senha.'); }
    finally { setLoading(false); }
  }

  return <main className="grid min-h-dvh lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
    <section className="relative hidden min-h-dvh flex-col justify-between overflow-hidden bg-[#201e20] p-12 text-white lg:flex xl:p-16">
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-52 -right-72 h-[680px] w-[680px] rounded-full border border-white/[0.05]"><div className="absolute inset-16 rounded-full border border-white/[0.05]" /><div className="absolute inset-32 rounded-full border border-white/[0.05]" /><div className="absolute inset-48 rounded-full border border-white/[0.05]" /></div>
      <div className="relative flex items-center gap-6"><Image src="/logo-intt-letra-amarela.webp" alt="INTT Cosméticos" width={116} height={85} className="h-auto w-[100px]" priority /><span className="border-l border-white/20 py-2 pl-6 text-xs tracking-wide text-zinc-300">Analytics<br /><span className="mt-1 block text-white/45">Atendimento e operações</span></span></div>
      <div className="relative my-16 max-w-lg"><p className="mb-6 text-[10px] font-medium uppercase tracking-[0.24em] text-[#c4a687]">Inteligência para a sua operação</p><p className="text-[clamp(36px,4vw,58px)] font-medium leading-[1.08] tracking-[-0.045em]">Clareza para<br />cada decisão.</p><p className="mt-7 max-w-sm text-sm leading-7 text-white/55">Atendimento, clientes e estoque conectados em uma visão que ajuda sua equipe a agir.</p>
        <div className="mt-10 space-y-4">{[{icon:MessageSquare,text:'Entenda cada atendimento'},{icon:ChartNoAxesCombined,text:'Acompanhe o que importa'},{icon:Boxes,text:'Planeje sua reposição'}].map(({icon:Icon,text})=><div key={text} className="flex items-center gap-3 text-xs text-white/65"><span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-[#c4a687]"><Icon size={15} strokeWidth={1.5}/></span>{text}</div>)}</div>
      </div><p className="relative text-[11px] text-white/35">INTT Cosméticos · Tecnologia a serviço da sua equipe</p>
    </section>
    <section className="flex min-h-dvh flex-col items-center justify-center px-6 py-12 sm:px-12">
      <div className="mb-8 rounded-xl bg-[#201e20] px-6 py-3 lg:hidden"><Image src="/logo-intt-letra-amarela.webp" alt="INTT Cosméticos" width={90} height={66} className="h-auto w-[80px]" priority /></div>
      <div className="w-full max-w-[410px]"><p className="app-eyebrow">Bem-vindo à INTT Analytics</p><h1 className="mt-3 text-[30px] font-semibold tracking-[-0.04em] text-zinc-900 sm:text-[34px]">Acesse sua plataforma</h1><p className="mt-3 text-sm leading-6 text-zinc-500">Entre com sua conta para acompanhar a operação.</p>
        <form onSubmit={handleSubmit} className="mt-9 space-y-5">
          <div><label htmlFor="login-email" className="mb-2 block text-xs font-medium text-zinc-700">E-mail</label><input id="login-email" type="email" value={email} onChange={(e)=>setEmail(e.target.value)} required autoComplete="email" className="field-control w-full px-4 py-3 text-sm outline-none" placeholder="seu@email.com" disabled={loading} /></div>
          <div><label htmlFor="login-password" className="mb-2 block text-xs font-medium text-zinc-700">Senha</label><div className="relative"><input id="login-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e)=>setPassword(e.target.value)} required autoComplete="current-password" className="field-control w-full py-3 pl-4 pr-12 text-sm outline-none" placeholder="Sua senha" disabled={loading} /><button type="button" aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword} onClick={()=>setShowPassword(!showPassword)} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-zinc-500 hover:text-brand-700">{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></div>
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700">{error}</p>}
          <button type="submit" disabled={loading} className="action-primary mt-2 w-full !py-3.5 !text-sm">{loading ? <><Loader2 size={16} className="animate-spin"/>Entrando…</> : <>Entrar na plataforma<ArrowRight size={16}/></>}</button>
        </form><p className="mt-7 flex items-center gap-2 text-[11px] leading-5 text-zinc-500"><ShieldCheck size={14} className="shrink-0"/>Acesso restrito à equipe autorizada.</p><div className="mt-12 border-t border-zinc-200 pt-5 text-[11px] text-zinc-500">INTT Analytics · Atendimento, clientes e operações</div>
      </div>
    </section>
  </main>;
}

export default function LoginPage() { return <Suspense fallback={<div className="min-h-dvh bg-background"/>}><LoginForm/></Suspense>; }
