import { cache } from 'react'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { sendInquiry, requestViewing } from '@/actions/inquiries'
import FavoriteButton from '@/components/listings/FavoriteButton'
import MapView from '@/components/map/MapView'

const getListing = cache(async (id: string) => {
  const supabase = await createClient()
  const { data } = await supabase
    .from('listings')
    .select('*, listing_photos(url,position), profiles:landlord_id(full_name,verified)')
    .eq('id', id)
    .single()
  return data
})

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const l = await getListing(id)
  if (!l) return { title: 'Listing not found' }
  const photo = [...l.listing_photos].sort((a: any, b: any) => a.position - b.position)[0]?.url
  const place = [l.neighborhood, l.sub_city, l.city].filter(Boolean).join(', ')
  const description = `${Number(l.price_monthly).toLocaleString()} ${l.currency}/month · ${place}. ${(l.description ?? '').slice(0, 120)}`
  return {
    title: l.title,
    description,
    alternates: { canonical: `/listings/${id}` },
    robots: l.status === 'published' ? undefined : { index: false },
    openGraph: { title: l.title, description, images: photo ? [photo] : [] },
  }
}

export default async function ListingDetail({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { id } = await params
  const { sent } = await searchParams
  const l = await getListing(id)
  if (!l) notFound()

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  let saved = false
  if (user) {
    const { data } = await supabase.from('favorites').select('listing_id')
      .eq('user_id', user.id).eq('listing_id', id).maybeSingle()
    saved = !!data
  }

  const photos = [...l.listing_photos].sort((a: any, b: any) => a.position - b.position)
  const f = 'w-full rounded border p-2'

  return (
    <main className="mx-auto grid max-w-6xl gap-8 p-6 lg:grid-cols-3">
      <section className="lg:col-span-2">
        <div className="grid grid-cols-2 gap-2">
          {photos.map((p: any) => <img key={p.url} src={p.url} alt="" className="h-56 w-full rounded object-cover" />)}
        </div>
        <div className="mt-4 flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold">{l.title}</h1>
          {user && <FavoriteButton listingId={id} saved={saved} className="shrink-0 [&>button]:border" />}
        </div>
        <p className="text-xl">{Number(l.price_monthly).toLocaleString()} {l.currency}/month</p>
        <p className="text-gray-600">
          {[l.neighborhood, l.sub_city, l.city].filter(Boolean).join(', ')} · {l.bedrooms ?? '–'} bd · {l.bathrooms ?? '–'} ba
          {l.area_sqm && ` · ${l.area_sqm} m²`}
        </p>
        <p className="mt-4 whitespace-pre-line">{l.description}</p>
        <p className="mt-4 text-sm text-gray-500">
          Listed by {l.profiles?.full_name ?? 'landlord'}{l.profiles?.verified && ' ✓ verified'}
        </p>

        {l.lat != null && l.lng != null && (
          <div className="mt-6">
            <h2 className="mb-2 text-lg font-semibold">Location</h2>
            <MapView points={[{ id, lat: l.lat, lng: l.lng, title: l.title }]} height={300} />
          </div>
        )}
      </section>

      <aside className="space-y-6">
        {sent && <p className="rounded bg-green-100 p-3 text-green-800">
          {sent === 'viewing' ? 'Viewing requested. We will confirm shortly.' : 'Message sent.'}
        </p>}
        {!user && <p>Please <a href="/login" className="underline">log in</a> to contact the landlord.</p>}
        {user && <>
          <form action={sendInquiry.bind(null, id)} className="space-y-2 rounded-xl border p-4">
            <h3 className="font-semibold">Send a message</h3>
            <textarea name="message" required rows={4} placeholder="Is it still available?" className={f} />
            <button className="w-full rounded bg-black p-2 text-white">Send</button>
          </form>
          <form action={requestViewing.bind(null, id)} className="space-y-2 rounded-xl border p-4">
            <h3 className="font-semibold">Request a viewing</h3>
            <input name="when" type="datetime-local" required className={f} />
            <input name="notes" placeholder="Notes (optional)" className={f} />
            <button className="w-full rounded border border-black p-2">Request viewing</button>
          </form>
        </>}
      </aside>
    </main>
  )
}