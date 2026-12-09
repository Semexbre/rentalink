'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export async function toggleFavorite(listingId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: existing, error: readError } = await supabase.from('favorites').select('listing_id')
    .eq('user_id', user.id).eq('listing_id', listingId).maybeSingle()
  if (readError) throw new Error('Could not load saved listing status.')

  if (existing) {
    const { error } = await supabase.from('favorites').delete().eq('user_id', user.id).eq('listing_id', listingId)
    if (error) throw new Error('Could not remove the saved listing.')
  } else {
    const { error } = await supabase.from('favorites').insert({ user_id: user.id, listing_id: listingId })
    if (error) throw new Error('Could not save the listing.')
  }
  revalidatePath('/', 'layout')
}
