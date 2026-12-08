import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { reviewListing } from '@/actions/listings'

export default async function AdminListings() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin') notFound()

  const { data } = await supabase
    .from('listings')
    .select('id,title,price_monthly,sub_city,profiles:landlord_id(full_name)')
    .eq('status', 'pending')
    .order('created_at')

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="mb-4 text-2xl font-bold">Pending listings ({data?.length ?? 0})</h1>
      {data?.map((l: any) => (
        <div key={l.id} className="flex items-center justify-between border-b py-3">
          <div>
            <Link href={`/listings/${l.id}`} className="font-medium underline">{l.title}</Link>
            <p className="text-sm text-gray-500">{l.profiles?.full_name} · {l.sub_city} · {l.price_monthly} ETB</p>
          </div>
          <div className="flex gap-2">
            <form action={reviewListing.bind(null, l.id, true)}><button className="rounded bg-green-600 px-3 py-1 text-white">Approve</button></form>
            <form action={reviewListing.bind(null, l.id, false)}><button className="rounded bg-red-600 px-3 py-1 text-white">Reject</button></form>
          </div>
        </div>
      ))}
    </main>
  )
}
