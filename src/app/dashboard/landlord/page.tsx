import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { setListingStatus } from '@/actions/listings'
import { setViewingStatus } from '@/actions/viewings'

const badge: Record<string, string> = {
  published: 'bg-green-100 text-green-800',
  pending: 'bg-yellow-100 text-yellow-800',
  rented: 'bg-blue-100 text-blue-800',
  draft: 'bg-red-100 text-red-800',
  archived: 'bg-gray-200 text-gray-700',
}

export default async function LandlordHome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: listings } = await supabase
    .from('listings').select('id,title,status,price_monthly')
    .eq('landlord_id', user.id).order('created_at', { ascending: false })

  const { data: viewings } = await supabase
    .from('viewings')
    .select('id, scheduled_at, status, notes, listings!inner(title, landlord_id), tenant:tenant_id(full_name, phone)')
    .eq('listings.landlord_id', user.id)
    .in('status', ['requested', 'confirmed'])
    .order('scheduled_at')

  const { count: chats } = await supabase.from('inquiries')
    .select('id, listings!inner(landlord_id)', { count: 'exact', head: true })
    .eq('listings.landlord_id', user.id)

  return (
    <main className="mx-auto max-w-4xl space-y-10 p-6">
      {error === 'photos' && <p role="alert" className="rounded bg-red-100 p-3 text-red-700">Your listing was saved, but some photos could not be added. Please check the photo limits and try again.</p>}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h1 className="text-2xl font-bold">My listings</h1>
          <Link href="/dashboard/landlord/listings/new" className="rounded bg-black px-3 py-2 text-white">+ New</Link>
        </div>
        {!listings?.length && <p className="text-gray-500">You haven&apos;t posted anything yet.</p>}
        {listings?.map((l) => (
          <div key={l.id} className="flex flex-wrap items-center gap-3 border-b py-3">
            <Link href={`/listings/${l.id}`} className="mr-auto font-medium">{l.title}</Link>
            <span className="text-sm text-gray-500">{Number(l.price_monthly).toLocaleString()} ETB</span>
            <span className={`rounded px-2 py-0.5 text-xs ${badge[l.status]}`}>{l.status}</span>
            <Link href={`/dashboard/landlord/listings/${l.id}/edit`} className="text-sm underline">Edit</Link>
            {l.status === 'published' && (
              <form action={setListingStatus.bind(null, l.id, 'rented')}>
                <button className="text-sm underline">Mark rented</button>
              </form>
            )}
            {l.status !== 'archived' && (
              <form action={setListingStatus.bind(null, l.id, 'archived')}>
                <button className="text-sm text-red-600 underline">Archive</button>
              </form>
            )}
          </div>
        ))}
        <p className="mt-2 text-xs text-gray-500">New and edited listings are reviewed before they appear publicly.</p>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold">Viewing requests</h2>
          <Link href="/inbox" className="text-sm underline">{chats ?? 0} conversations →</Link>
        </div>
        {!viewings?.length && <p className="text-gray-500">No upcoming viewings.</p>}
        {viewings?.map((v: any) => (
          <div key={v.id} className="flex flex-wrap items-center gap-3 border-b py-3">
            <div className="mr-auto">
              <p className="font-medium">{v.listings.title}</p>
              <p className="text-sm text-gray-600">
                {v.tenant?.full_name} · {new Date(v.scheduled_at).toLocaleString()}
              </p>
              {v.notes && <p className="text-sm text-gray-500">&quot;{v.notes}&quot;</p>}
            </div>
            <span className="rounded bg-gray-100 px-2 py-0.5 text-xs">{v.status}</span>
            {v.status === 'requested' && (
              <form action={setViewingStatus.bind(null, v.id, 'confirmed')}>
                <button className="rounded bg-green-600 px-3 py-1 text-sm text-white">Confirm</button>
              </form>
            )}
            <form action={setViewingStatus.bind(null, v.id, 'cancelled')}>
              <button className="rounded border px-3 py-1 text-sm">Cancel</button>
            </form>
          </div>
        ))}
      </section>
    </main>
  )
}
