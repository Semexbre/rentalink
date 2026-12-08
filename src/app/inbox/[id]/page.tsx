import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import MessageThread from '@/components/chat/MessageThread'

export default async function Thread({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // RLS returns nothing if the user isn't a participant or admin.
  const { data: inquiry } = await supabase
    .from('inquiries')
    .select('id, tenant_id, listings(id, title, landlord_id)')
    .eq('id', id)
    .single()
  if (!inquiry) notFound()
  const listing: any = inquiry.listings

  const { data: messages } = await supabase
    .from('messages').select('id, sender_id, body, created_at')
    .eq('inquiry_id', id).order('created_at')

  const ids = [...new Set([inquiry.tenant_id, listing?.landlord_id, ...(messages ?? []).map((m) => m.sender_id)])].filter(Boolean)
  const { data: profiles } = await supabase.from('profiles').select('id, full_name, role').in('id', ids)
  const names: Record<string, string> = {}
  profiles?.forEach((p) => { names[p.id] = p.role === 'admin' ? 'Broker' : p.full_name ?? 'User' })

  return (
    <main className="mx-auto max-w-3xl space-y-3 p-6">
      <Link href="/inbox" className="text-sm underline">← All messages</Link>
      <h1 className="text-xl font-bold">
        <Link href={`/listings/${listing?.id}`}>{listing?.title}</Link>
      </h1>
      <p className="text-sm text-gray-500">
        {names[inquiry.tenant_id]} ↔ {names[listing?.landlord_id]}. The broker can see and join this conversation.
      </p>
      <MessageThread inquiryId={id} userId={user.id} initial={messages ?? []} names={names} />
    </main>
  )
}
