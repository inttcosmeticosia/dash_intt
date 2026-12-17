import { redirect } from 'next/navigation';
import EstoqueDashboard from '@/components/estoque/EstoqueDashboard';
import { estoqueVazio, lerCargaInicial } from '@/lib/estoque/carga-servidor';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Estoque e reposição | INTT' };

export default async function EstoquePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const initialData = await lerCargaInicial() ?? estoqueVazio();
  return <EstoqueDashboard initialData={initialData} userId={user.id} />;
}
