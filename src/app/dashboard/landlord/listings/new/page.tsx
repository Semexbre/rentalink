import { createListing } from '@/actions/listings'
import LocationPicker from '@/components/map/LocationPicker'
import ListingSubmissionForm from '@/components/listings/ListingSubmissionForm'
export default async function NewListing({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  const f = 'w-full rounded border p-2'
  return (
    <main className="mx-auto max-w-2xl space-y-3 p-6">
      <h1 className="text-2xl font-bold">Post a property</h1>
      {error && <p role="alert" className="rounded bg-red-100 p-3 text-red-700">{error === 'photos' ? 'Use up to 10 JPEG, PNG or WebP photos, at most 5 MB each and 10 MB total.' : error === 'save' ? 'Your property could not be saved. Please try again. If this continues, contact support.' : 'Check the title (5–120 characters), price, room counts and map location, then try again.'}</p>}
      <ListingSubmissionForm action={createListing}>
        <input name="title" placeholder="Title (at least 5 characters)" required minLength={5} maxLength={120} className={f} />
        <textarea name="description" rows={5} maxLength={4000} placeholder="Description" className={f} />
        <select name="property_type" className={f}>
          {['apartment', 'house', 'condominium', 'villa', 'studio', 'room', 'commercial'].map((t) => <option key={t}>{t}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-3">
          <input name="price_monthly" type="number" min="0.01" step="0.01" placeholder="Monthly rent (ETB)" required className={f} />
          <input name="deposit" type="number" min="0" step="0.01" placeholder="Deposit" className={f} />
          <input name="bedrooms" type="number" min="0" max="20" step="1" placeholder="Bedrooms" className={f} />
          <input name="bathrooms" type="number" min="0" max="20" step="1" placeholder="Bathrooms" className={f} />
          <input name="sub_city" placeholder="Sub-city (e.g. Bole)" className={f} />
          <input name="neighborhood" placeholder="Neighborhood" className={f} />
        </div>
        <input name="address" placeholder="Address" className={f} />
        <LocationPicker />
        <input name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple className={f} />
        <p className="text-sm text-gray-500">Up to 10 photos. JPEG, PNG or WebP; 5 MB each, 10 MB total.</p>
      </ListingSubmissionForm>
    </main>
  )
}
