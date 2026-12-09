import { createListing } from '@/actions/listings'
import LocationPicker from '@/components/map/LocationPicker'
export default async function NewListing({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  const f = 'w-full rounded border p-2'
  return (
    <main className="mx-auto max-w-2xl space-y-3 p-6">
      <h1 className="text-2xl font-bold">Post a property</h1>
      {error && <p className="rounded bg-red-100 p-3 text-red-700">{error === 'photos' ? 'Use up to 10 JPEG, PNG or WebP photos, at most 5 MB each and 10 MB total.' : 'Please check the form and try again.'}</p>}
      <form action={createListing} className="space-y-3">
        <input name="title" placeholder="Title" required className={f} />
        <textarea name="description" rows={5} placeholder="Description" className={f} />
        <select name="property_type" className={f}>
          {['apartment', 'house', 'condominium', 'villa', 'studio', 'room', 'commercial'].map((t) => <option key={t}>{t}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-3">
          <input name="price_monthly" type="number" placeholder="Monthly rent (ETB)" required className={f} />
          <input name="deposit" type="number" placeholder="Deposit" className={f} />
          <input name="bedrooms" type="number" placeholder="Bedrooms" className={f} />
          <input name="bathrooms" type="number" placeholder="Bathrooms" className={f} />
          <input name="sub_city" placeholder="Sub-city (e.g. Bole)" className={f} />
          <input name="neighborhood" placeholder="Neighborhood" className={f} />
        </div>
        <input name="address" placeholder="Address" className={f} />
        <LocationPicker />
        <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple className={f} />
        <p className="text-sm text-gray-500">Up to 10 photos. JPEG, PNG or WebP; 5 MB each, 10 MB total.</p>
        <button className="w-full rounded bg-black p-2 text-white">Submit for review</button>
      </form>
    </main>
  )
}
