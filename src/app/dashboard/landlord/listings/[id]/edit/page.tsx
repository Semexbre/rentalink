import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { updateListing } from '@/actions/listings'
import LocationPicker from '@/components/map/LocationPicker'

export default async function EditListing({
  params, searchParams,
}: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params
  const { error } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: l } = await supabase
    .from('listings').select('*, listing_photos(url,position)')
    .eq('id', id).eq('landlord_id', user.id).single()
  if (!l) notFound()

  const f = 'w-full rounded border p-2'
  const types = ['apartment', 'house', 'condominium', 'villa', 'studio', 'room', 'commercial']

  return (
    <main className="mx-auto max-w-2xl space-y-3 p-6">
      <h1 className="text-2xl font-bold">Edit listing</h1>
      <p className="rounded bg-yellow-50 p-3 text-sm text-yellow-800">
        After you save, the listing is reviewed again before it shows publicly.
      </p>
      {error && <p className="rounded bg-red-100 p-3 text-red-700">{error === 'photos' ? 'Use JPEG, PNG or WebP photos, at most 5 MB each and 10 MB per upload. A listing can have up to 10 photos.' : 'Please check the form and try again.'}</p>}

      <div className="flex gap-2 overflow-x-auto">
        {[...l.listing_photos].sort((a: any, b: any) => a.position - b.position)
          .map((p: any) => <img key={p.url} src={p.url} alt="" className="h-20 w-28 rounded object-cover" />)}
      </div>

      <form action={updateListing.bind(null, id)} className="space-y-3">
        <input name="title" defaultValue={l.title} required className={f} />
        <textarea name="description" defaultValue={l.description ?? ''} rows={5} className={f} />
        <select name="property_type" defaultValue={l.property_type} className={f}>
          {types.map((t) => <option key={t}>{t}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-3">
          <input name="price_monthly" type="number" defaultValue={l.price_monthly} required className={f} />
          <input name="deposit" type="number" defaultValue={l.deposit ?? ''} placeholder="Deposit" className={f} />
          <input name="bedrooms" type="number" defaultValue={l.bedrooms ?? ''} placeholder="Bedrooms" className={f} />
          <input name="bathrooms" type="number" defaultValue={l.bathrooms ?? ''} placeholder="Bathrooms" className={f} />
          <input name="sub_city" defaultValue={l.sub_city ?? ''} placeholder="Sub-city" className={f} />
          <input name="neighborhood" defaultValue={l.neighborhood ?? ''} placeholder="Neighborhood" className={f} />
        </div>
        <input name="address" defaultValue={l.address ?? ''} placeholder="Address" className={f} />
        <label className="block text-sm text-gray-600">Add more photos (max 10 in total)</label>
        <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple className={f} />
        <LocationPicker initialLat={l.lat} initialLng={l.lng} />
        <p className="text-sm text-gray-500">JPEG, PNG or WebP; 5 MB each, 10 MB per upload.</p>
        <button className="w-full rounded bg-black p-2 text-white">Save and resubmit</button>
      </form>
    </main>
  )
}
