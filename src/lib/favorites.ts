import type { SupabaseClient } from '@supabase/supabase-js'

// Returns null when logged out, so cards can hide the heart button
export async function getSavedIds(supabase: SupabaseClient) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data, error } = await supabase.from('favorites').select('listing_id').eq('user_id', user.id)
  if (error) return null // Avoid presenting unknown state as "not saved".
  return new Set((data ?? []).map((r: any) => r.listing_id as string))
}
