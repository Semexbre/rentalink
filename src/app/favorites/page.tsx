import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import ListingCard, { ListingRow } from '@/components/listings/ListingCard'

export const metadata: Metadata = { title: 'Saved listings', robots: { index: false } }

export default async function Favorites() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data, error } = await supabase
    .from('favorites')
    .select('created_at, listings!inner(id,title,price_monthly,currency,bedrooms,sub_city,neighborhood,listing_photos(url,position))')
    .eq('user_id', user.id)
    .eq('listings.status', 'published')
    .order('created_at', { ascending: false })
  if (error) throw new Error('Could not load saved listings.')

  const rows = (data ?? []).map((r: any) => r.listings as ListingRow)
  return (
    <main className="mx-auto max-w-6xl p-6">
      <h1 className="mb-4 text-2xl font-bold">Saved listings</h1>
      {!rows.length && <p className="text-gray-500">Nothing saved yet. Tap the ♡ on a listing to keep it here.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((l) => <ListingCard key={l.id} l={l} saved />)}
      </div>
    </main>
  )
}
