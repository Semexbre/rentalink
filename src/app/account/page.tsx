import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { submitVerification, generateTelegramCode } from '@/actions/account'

const label: Record<string, string> = {
  none: 'Not verified', pending: 'Under review', approved: 'Verified ✓', rejected: 'Rejected, please upload again',
}

export default async function Account({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  const { error, ok } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: p, error: profileError } = await supabase.from('profiles').select('full_name, verification_status').eq('id', user.id).single()
  const { data: priv, error: privateError } = await supabase.from('profile_private').select('telegram_id, telegram_link_code, telegram_link_expires_at').eq('id', user.id).maybeSingle()
  const status = p?.verification_status ?? 'none'
  const available = !!process.env.SUPABASE_SERVICE_ROLE_KEY && !profileError && !privateError && !!p
  const telegramAvailable = available && !!process.env.TELEGRAM_BOT_TOKEN && !!process.env.TELEGRAM_BOT_USERNAME && !!process.env.TELEGRAM_WEBHOOK_SECRET
  // This async Server Component has read request-scoped auth; evaluate expiry for that request.
  // eslint-disable-next-line react-hooks/purity
  const activeCode = priv?.telegram_link_code && Date.parse(priv.telegram_link_expires_at ?? '') > Date.now()

  return (
    <main className="mx-auto max-w-2xl space-y-10 p-6">
      <h1 className="text-2xl font-bold">Account</h1>
      {ok === 'submitted' && <p className="rounded bg-green-100 p-3 text-green-800">Submitted. We will review your ID soon.</p>}
      {error && <p role="alert" className="rounded bg-red-100 p-3 text-red-700">Your request could not be saved. For ID uploads, use JPEG, PNG, WebP or PDF up to 5 MB. Please try again.</p>}
      {!available && <p role="alert" className="rounded bg-yellow-50 p-3">Account verification is temporarily unavailable.</p>}

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Identity verification</h2>
        <p>Status: <span className="font-medium">{label[status]}</span></p>
        {available && (status === 'none' || status === 'rejected') && (
          <form action={submitVerification} className="space-y-3">
            <p className="text-sm text-gray-600">Upload a photo of your national ID, passport or driver&apos;s licence. Only you and our team can access it. Maximum 5 MB.</p>
            <input name="id_doc" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required className="w-full rounded border p-2" />
            <button className="rounded bg-black px-4 py-2 text-white">Submit for review</button>
          </form>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Telegram alerts</h2>
        {priv?.telegram_id ? (
          <p className="text-green-700">Telegram is linked ✓</p>
        ) : !telegramAvailable ? <p>Telegram linking is temporarily unavailable.</p> : activeCode ? (
          <p>
            Open Telegram and send this message to <b>@{process.env.TELEGRAM_BOT_USERNAME}</b>:{' '}
            <code className="rounded bg-gray-100 px-2 py-1">/start {priv.telegram_link_code}</code>
          </p>
        ) : (
          <form action={generateTelegramCode}>
            <button className="rounded border border-black px-4 py-2">Link Telegram</button>
          </form>
        )}
        <p className="text-sm text-gray-500">{process.env.RESEND_API_KEY ? 'Email alerts use your login email.' : 'Email alerts are currently unavailable.'} Telegram link codes expire after 15 minutes.</p>
      </section>
    </main>
  )
}
