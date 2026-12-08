'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

// Keep the existing RLS participant rules as the database authorization boundary.
export async function setViewingStatus(id: string, status: 'confirmed' | 'cancelled' | 'completed') {
  if (!['confirmed', 'cancelled', 'completed'].includes(status)) throw new Error('Invalid viewing status.')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data, error } = await supabase.from('viewings').update({ status }).eq('id', id).select('id').single()
  if (error || !data) throw new Error('Could not update the viewing.')
  revalidatePath('/dashboard/landlord')
  revalidatePath('/dashboard/tenant')
}
