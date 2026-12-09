'use server'
import { after } from 'next/server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { notifyUser } from '@/lib/notifications/notify'

export async function reviewVerification(userId: string, approve: boolean) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin') throw new Error('Only admins can review verification.')

  const { data, error } = await supabase.from('profiles')
    .update({ verified: approve, verification_status: approve ? 'approved' : 'rejected' })
    .eq('id', userId).eq('verification_status', 'pending').select('id').single()
  if (error || !data) throw new Error('Could not review verification.')

  after(() => notifyUser(
    userId,
    approve ? 'Your account is verified ✓' : 'Verification was not approved',
    approve ? 'Your ID was approved. A verified badge now shows on your listings.'
            : 'We could not verify your ID. Please upload a clearer photo.',
    '/account'
  ))
  revalidatePath('/admin/users')
  revalidatePath('/account')
  revalidatePath('/listings', 'layout')
}
