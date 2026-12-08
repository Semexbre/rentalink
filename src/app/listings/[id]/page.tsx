import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { sendInquiry, requestViewing } from '@/actions/inquiries'

export default async function ListingDetail({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { id } = await params
  const { sent } = await searchParams
  const supabase = await createClient()
  const { data: l } = await supabase
    .from('listings')
    .select('*, listing_photos(url,position), profiles:landlord_id(full_name,verified)')
    .eq('id', id)
    .single()
  if (!l) notFound()

  const { data: { user } } = await supabase.auth.getUser()
  const photos = [...l.listing_photos].sort((a: any, b: any) => a.position - b.position)
  const f = 'w-full rounded border p-2'

  return (
    <main className="mx-auto grid max-w-6xl gap-8 p-6 lg:grid-cols-3">
      <section className="lg:col-span-2">
        <div className="grid grid-cols-2 gap-2">
          {photos.map((p: any) => <img key={p.url} src={p.url} alt="" className="h-56 w-full rounded object-cover" />)}
        </div>
        <h1 className="mt-4 text-2xl font-bold">{l.title}</h1>
        <p className="text-xl">{Number(l.price_monthly).toLocaleString()} {l.currency}/month</p>
        <p className="text-gray-600">
          {[l.neighborhood, l.sub_city, l.city].filter(Boolean).join(', ')} · {l.bedrooms ?? '–'} bd · {l.bathrooms ?? '–'} ba
          {l.area_sqm && ` · ${l.area_sqm} m²`}
        </p>
        <p className="mt-4 whitespace-pre-line">{l.description}</p>
        <p className="mt-4 text-sm text-gray-500">
          Listed by {l.profiles?.full_name ?? 'landlord'}{l.profiles?.verified && ' ✓ verified'}
        </p>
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