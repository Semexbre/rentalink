import { toggleFavorite } from '@/actions/favorites'

export default function FavoriteButton({ listingId, saved, className = '' }: { listingId: string; saved: boolean; className?: string }) {
  return (
    <form action={toggleFavorite.bind(null, listingId)} className={className}>
      <button
        aria-label={saved ? 'Remove from saved' : 'Save listing'}
        className={`rounded-full bg-white/90 px-2.5 py-1 text-lg shadow ${saved ? 'text-red-600' : 'text-gray-700'}`}
      >
        {saved ? '♥' : '♡'}
      </button>
    </form>
  )
}