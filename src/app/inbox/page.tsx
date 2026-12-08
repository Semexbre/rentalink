import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

// RLS decides what each person sees: tenants their own, landlords theirs, admin everything.
export default async function Inbox() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data } = await supabase
    .from('inquiries')
    .select('id, created_at, listings(title), tenant:tenant_id(full_name), messages(body, created_at)')
    .order('created_at', { ascending: false })

  const rows = (data ?? []).map((i: any) => {
    const last = [...(i.messages ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
    return { ...i, last }
  }).sort((a, b) => (b.last?.created_at ?? b.created_at).localeCompare(a.last?.created_at ?? a.created_at))

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="mb-4 text-2xl font-bold">Messages</h1>
      {!rows.length && <p className="text-gray-500">No conversations yet.</p>}
      {rows.map((i: any) => (
        <Link key={i.id} href={`/inbox/${i.id}`} className="block border-b py-3 hover:bg-gray-50">
          <p className="font-medium">{i.listings?.title ?? 'Listing'} <span className="font-normal text-gray-500">· {i.tenant?.full_name}</span></p>
          <p className="truncate text-sm text-gray-600">{i.last?.body ?? 'No messages'}</p>
        </Link>
      ))}
    </main>
  )
}