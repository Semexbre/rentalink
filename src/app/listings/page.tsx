import { createClient } from '@/lib/supabase/server'
import ListingCard, { ListingRow } from '@/components/listings/ListingCard'

type SP = { q?: string; min?: string; max?: string; beds?: string; type?: string; area?: string }

export default async function Listings({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const supabase = await createClient()

  let query = supabase
    .from('listings')
    .select('id,title,price_monthly,currency,bedrooms,sub_city,neighborhood,listing_photos(url,position)')
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .limit(48)

  if (sp.q) {
    const term = String(sp.q).replace(/[\\%_]/g, '\\$&')
    const pattern = JSON.stringify(`%${term}%`)
    query = query.or(`title.ilike.${pattern},neighborhood.ilike.${pattern},description.ilike.${pattern}`)
  }
  if (sp.area) query = query.ilike('sub_city', `%${sp.area}%`)
  if (sp.min && Number.isFinite(Number(sp.min))) query = query.gte('price_monthly', Number(sp.min))
  if (sp.max && Number.isFinite(Number(sp.max))) query = query.lte('price_monthly', Number(sp.max))
  if (sp.beds && Number.isInteger(Number(sp.beds))) query = query.gte('bedrooms', Number(sp.beds))
  if (sp.type && ['apartment', 'house', 'condominium', 'villa', 'studio', 'room', 'commercial'].includes(sp.type)) query = query.eq('property_type', sp.type)

  const { data, error } = await query
  if (error) throw new Error('Could not load listings.')
  const f = 'rounded border p-2'
  return (
    <main className="mx-auto max-w-6xl p-6">
      <form className="mb-6 grid gap-2 md:grid-cols-7">
        <input name="q" defaultValue={sp.q} placeholder="Search…" className={`${f} md:col-span-2`} />
        <input name="area" defaultValue={sp.area} placeholder="Sub-city" className={f} />
        <input name="min" type="number" defaultValue={sp.min} placeholder="Min price" className={f} />
        <input name="max" type="number" defaultValue={sp.max} placeholder="Max price" className={f} />
        <select name="beds" defaultValue={sp.beds ?? ''} className={f}>
          <option value="">Beds</option>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}+</option>)}
        </select>
        <button className="rounded bg-black p-2 text-white">Search</button>
      </form>
      {!data?.length && <p className="text-gray-500">No listings match your search.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(data as unknown as ListingRow[] | null)?.map((l) => <ListingCard key={l.id} l={l} />)}
      </div>
    </main>
  )
}
