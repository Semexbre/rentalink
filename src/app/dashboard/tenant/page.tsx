import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { setViewingStatus } from '@/actions/viewings'

export default async function TenantHome() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: viewings } = await supabase
    .from('viewings')
    .select('id, scheduled_at, status, listings(id, title, neighborhood, sub_city)')
    .eq('tenant_id', user.id)
    .order('scheduled_at', { ascending: false })

  const { data: chats } = await supabase
    .from('inquiries')
    .select('id, listings(title), messages(body, created_at)')
    .eq('tenant_id', user.id)
    .order('created_at', { ascending: false })

  return (
    <main className="mx-auto max-w-4xl space-y-10 p-6">
      <section>
        <h1 className="mb-4 text-2xl font-bold">My viewings</h1>
        {!viewings?.length && (
          <p className="text-gray-500">No viewings yet. <Link href="/listings" className="underline">Browse listings</Link></p>
        )}
        {viewings?.map((v: any) => (
          <div key={v.id} className="flex flex-wrap items-center gap-3 border-b py-3">
            <div className="mr-auto">
              <Link href={`/listings/${v.listings?.id}`} className="font-medium">{v.listings?.title}</Link>
              <p className="text-sm text-gray-600">
                {[v.listings?.neighborhood, v.listings?.sub_city].filter(Boolean).join(', ')} · {new Date(v.scheduled_at).toLocaleString()}
              </p>
            </div>
            <span className="rounded bg-gray-100 px-2 py-0.5 text-xs">{v.status}</span>
            {['requested', 'confirmed'].includes(v.status) && (
              <form action={setViewingStatus.bind(null, v.id, 'cancelled')}>
                <button className="rounded border px-3 py-1 text-sm">Cancel</button>
              </form>
            )}
          </div>
        ))}
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">My conversations</h2>
        {!chats?.length && <p className="text-gray-500">No conversations yet.</p>}
        {chats?.map((c: any) => {
          const last = [...(c.messages ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
          return (
            <Link key={c.id} href={`/inbox/${c.id}`} className="block border-b py-3 hover:bg-gray-50">
              <p className="font-medium">{c.listings?.title}</p>
              <p className="truncate text-sm text-gray-600">{last?.body ?? 'No messages'}</p>
            </Link>
          )
        })}
      </section>
    </main>
  )
}