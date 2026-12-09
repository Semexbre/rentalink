import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { reviewVerification } from '@/actions/admin'

export default async function AdminUsers() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin') notFound()

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return <main className="p-6">ID verification is temporarily unavailable.</main>
  const { data: pending, error } = await supabase
    .from('profiles').select('id, full_name, role, phone')
    .eq('verification_status', 'pending')
  if (error) throw new Error('Could not load the verification queue.')

  const admin = createAdminClient()
  const rows = await Promise.all((pending ?? []).map(async (p) => {
    const { data: priv } = await admin.from('profile_private').select('id_document_path').eq('id', p.id).maybeSingle()
    const { data: signed } = priv?.id_document_path
      ? await admin.storage.from('id-documents').createSignedUrl(priv.id_document_path, 600)
      : { data: null }
    return { ...p, docUrl: signed?.signedUrl }
  }))

  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="mb-4 text-2xl font-bold">ID verification queue ({rows.length})</h1>
      {!rows.length && <p className="text-gray-500">Nothing waiting for review.</p>}
      {rows.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-3 border-b py-3">
          <div className="mr-auto">
            <p className="font-medium">{r.full_name} <span className="text-sm text-gray-500">({r.role})</span></p>
            <p className="text-sm text-gray-500">{r.phone}</p>
          </div>
          {r.docUrl && <a href={r.docUrl} target="_blank" className="text-sm underline">View ID</a>}
          <form action={reviewVerification.bind(null, r.id, true)}>
            <button className="rounded bg-green-600 px-3 py-1 text-white">Approve</button>
          </form>
          <form action={reviewVerification.bind(null, r.id, false)}>
            <button className="rounded bg-red-600 px-3 py-1 text-white">Reject</button>
          </form>
        </div>
      ))}
    </main>
  )
}
