import Link from 'next/link'

export type ListingRow = {
  id: string; title: string; price_monthly: number; currency: string
  bedrooms: number | null; sub_city: string | null; neighborhood: string | null
  listing_photos: { url: string; position: number }[]
}

export default function ListingCard({ l }: { l: ListingRow }) {
  const photo = [...l.listing_photos].sort((a, b) => a.position - b.position)[0]?.url
  return (
    <Link href={`/listings/${l.id}`} className="block overflow-hidden rounded-xl border hover:shadow-md">
      {photo
        ? <img src={photo} alt={l.title} className="h-48 w-full object-cover" />
        : <div className="h-48 bg-gray-200" />}
      <div className="p-4">
        <p className="text-lg font-semibold">{l.price_monthly.toLocaleString()} {l.currency}/mo</p>
        <p className="truncate">{l.title}</p>
        <p className="text-sm text-gray-500">
          {[l.neighborhood, l.sub_city].filter(Boolean).join(', ')}{l.bedrooms != null && ` · ${l.bedrooms} bd`}
        </p>
      </div>
    </Link>
  )
}
