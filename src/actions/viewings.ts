'use server'
import { after } from 'next/server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { notifyUser } from '@/lib/notifications/notify'

export async function setViewingStatus(id: string, status: 'confirmed' | 'cancelled' | 'completed') {
  if (!['confirmed', 'cancelled', 'completed'].includes(status)) throw new Error('Invalid viewing status.')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: v, error } = await supabase.from('viewings').update({ status }).eq('id', id)
    .select('id,tenant_id,scheduled_at,listings(title,landlord_id)').single()
  if (error || !v) throw new Error('Could not update the viewing.')

  if (!error && v) {
    const l: any = v.listings
    const target = user.id === v.tenant_id ? l?.landlord_id : v.tenant_id
    if (target) after(() => notifyUser(target, `Viewing ${status}`,
      `"${l?.title}" on ${new Date(v.scheduled_at).toLocaleString()}`,
      target === v.tenant_id ? '/dashboard/tenant' : '/dashboard/landlord'))
  }
  revalidatePath('/dashboard/landlord')
  revalidatePath('/dashboard/tenant')
}
