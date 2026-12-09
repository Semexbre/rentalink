import Link from 'next/link'
import FavoriteButton from './FavoriteButton'

export type ListingRow = {
  id: string; title: string; price_monthly: number; currency: string
  bedrooms: number | null; sub_city: string | null; neighborhood: string | null
  lat?: number | null; lng?: number | null
  listing_photos: { url: string; position: number }[]
}

// saved = null/undefined hides the heart (logged-out visitors)
export default function ListingCard({ l, saved }: { l: ListingRow; saved?: boolean | null }) {
  const photo = [...l.listing_photos].sort((a, b) => a.position - b.position)[0]?.url
  return (
    <div className="relative overflow-hidden rounded-xl border hover:shadow-md">
      <Link href={`/listings/${l.id}`} className="block">
        {photo
          ? <img src={photo} alt={l.title} className="h-48 w-full object-cover" />
          : <div className="h-48 bg-gray-200" />}
        <div className="p-4">
          <p className="text-lg font-semibold">{Number(l.price_monthly).toLocaleString()} {l.currency}/mo</p>
          <p className="truncate">{l.title}</p>
          <p className="text-sm text-gray-500">
            {[l.neighborhood, l.sub_city].filter(Boolean).join(', ')}{l.bedrooms != null && ` · ${l.bedrooms} bd`}
          </p>
        </div>
      </Link>
      {saved != null && <FavoriteButton listingId={l.id} saved={saved} className="absolute right-2 top-2" />}
    </div>
  )
}