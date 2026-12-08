import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function DashboardRedirect() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (data?.role === 'admin') redirect('/admin/listings')
  redirect(data?.role === 'landlord' ? '/dashboard/landlord' : '/dashboard/tenant')
}