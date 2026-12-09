import Link from 'next/link'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { getSavedIds } from '@/lib/favorites'
import ListingCard, { ListingRow } from '@/components/listings/ListingCard'
import MapView from '@/components/map/MapView'

export const metadata: Metadata = {
  title: 'Browse rentals',
  description: 'Search apartments and houses for rent by area, price and bedrooms.',
}

type SP = Partial<Record<'q' | 'min' | 'max' | 'beds' | 'type' | 'area' | 'sort' | 'view', string | string[]>>
const TYPES = ['apartment', 'house', 'condominium', 'villa', 'studio', 'room', 'commercial']

export default async function Listings({ searchParams }: { searchParams: Promise<SP> }) {
  const raw = await searchParams
  const sp = Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value])) as Partial<Record<keyof SP, string>>
  const isMap = sp.view === 'map'
  const supabase = await createClient()

  let query = supabase
    .from('listings')
    .select('id,title,price_monthly,currency,bedrooms,sub_city,neighborhood,lat,lng,listing_photos(url,position)')
    .eq('status', 'published')
    .limit(isMap ? 200 : 48)

  if (isMap) query = query.not('lat', 'is', null).not('lng', 'is', null)

  const q = sp.q?.trim()
  if (q) {
    const pattern = JSON.stringify('%' + q.replace(/[\\%_]/g, '\\$&') + '%')
    query = query.or(`title.ilike.${pattern},neighborhood.ilike.${pattern},description.ilike.${pattern}`)
  }
  if (sp.area) query = query.ilike('sub_city', `%${sp.area.replace(/[,()%*]/g, ' ')}%`)
  if (sp.min && Number.isFinite(Number(sp.min)) && Number(sp.min) >= 0) query = query.gte('price_monthly', Number(sp.min))
  if (sp.max && Number.isFinite(Number(sp.max)) && Number(sp.max) >= 0) query = query.lte('price_monthly', Number(sp.max))
  if (sp.beds && Number.isInteger(Number(sp.beds)) && Number(sp.beds) >= 0 && Number(sp.beds) <= 20) query = query.gte('bedrooms', Number(sp.beds))
  if (sp.type && TYPES.includes(sp.type)) query = query.eq('property_type', sp.type)

  if (sp.sort === 'price_asc') query = query.order('price_monthly', { ascending: true })
  else if (sp.sort === 'price_desc') query = query.order('price_monthly', { ascending: false })
  else query = query.order('created_at', { ascending: false })

  const { data, error } = await query
  if (error) throw new Error('Could not load listings.')
  const rows = (data ?? []) as unknown as ListingRow[]
  const saved = await getSavedIds(supabase)

  const base = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][])
  const viewHref = (v: string) => { const p = new URLSearchParams(base); p.set('view', v); return `/listings?${p}` }

  const points = rows
    .filter((l) => l.lat != null && l.lng != null)
    .map((l) => ({
      id: l.id, lat: l.lat!, lng: l.lng!, title: l.title,
      price: `${Number(l.price_monthly).toLocaleString()} ${l.currency}/mo`,
      href: `/listings/${l.id}`,
    }))

  const f = 'rounded border p-2'
  const tab = (active: boolean) => `rounded px-3 py-1 ${active ? 'bg-black text-white' : 'border'}`

  return (
    <main className="mx-auto max-w-6xl p-6">
      <form className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        <input name="q" defaultValue={sp.q} placeholder="Search…" className={`${f} col-span-2`} />
        <input name="area" defaultValue={sp.area} placeholder="Sub-city" className={f} />
        <select name="type" defaultValue={sp.type ?? ''} className={f}>
          <option value="">Any type</option>
          {TYPES.map((t) => <option key={t}>{t}</option>)}
        </select>
        <input name="min" type="number" defaultValue={sp.min} placeholder="Min price" className={f} />
        <input name="max" type="number" defaultValue={sp.max} placeholder="Max price" className={f} />
        <select name="beds" defaultValue={sp.beds ?? ''} className={f}>
          <option value="">Beds</option>
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}+</option>)}
        </select>
        <select name="sort" defaultValue={sp.sort ?? ''} className={f}>
          <option value="">Newest</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
        <input type="hidden" name="view" value={isMap ? 'map' : 'list'} />
        <button className="col-span-2 rounded bg-black p-2 text-white md:col-span-4">Search</button>
      </form>

      <div className="mb-4 flex items-center gap-2">
        <Link href={viewHref('list')} className={tab(!isMap)}>List</Link>
        <Link href={viewHref('map')} className={tab(isMap)}>Map</Link>
        <span className="ml-auto text-sm text-gray-500">{rows.length} result{rows.length === 1 ? '' : 's'}</span>
      </div>

      {!rows.length && <p className="text-gray-500">{isMap ? 'No listings with a map location match your search.' : 'No listings match your search.'}</p>}

      {isMap
        ? !!points.length && <MapView points={points} height={560} />
        : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((l) => <ListingCard key={l.id} l={l} saved={saved ? saved.has(l.id) : null} />)}
          </div>
        )}
    </main>
  )
}
