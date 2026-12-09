import { createClient } from '@/lib/supabase/server'
import ListingCard, { ListingRow } from '@/components/listings/ListingCard'
import { getSavedIds } from '@/lib/favorites'
export default async function Home() {
  const supabase = await createClient()
  const saved = await getSavedIds(supabase)
  const { data, error } = await supabase
    .from('listings')
    .select('id,title,price_monthly,currency,bedrooms,sub_city,neighborhood,listing_photos(url,position)')
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .limit(6)

  return (
    <main>
      <section className="bg-gray-50 px-6 py-16 text-center">
        <h1 className="text-4xl font-bold">Find your next home</h1>
        <p className="mt-2 text-gray-600">Browse listings from landlords we review before they go live.</p>
        <form action="/listings" className="mx-auto mt-6 flex max-w-xl gap-2">
          <input name="q" placeholder="Neighborhood, area or keyword…" className="flex-1 rounded border p-3" />
          <button className="rounded bg-black px-5 text-white">Search</button>
        </form>
      </section>

      <section className="mx-auto max-w-6xl p-6">
        <h2 className="mb-4 text-2xl font-semibold">Latest listings</h2>
        {error ? <p role="alert" className="text-red-700">Listings could not be loaded. Please try again shortly.</p>
          : !data?.length && <p className="text-gray-500">No listings yet.</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(data as unknown as ListingRow[] | null)?.map((l) => <ListingCard key={l.id} l={l} saved={saved ? saved.has(l.id) : null} />)}
        </div>
      </section>
    </main>
  )
}
