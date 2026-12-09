import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendTelegram } from '@/lib/notifications/telegram'

export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET
  if (!secret || req.headers.get('x-telegram-bot-api-secret-token') !== secret) {
    return new NextResponse('forbidden', { status: 403 })
  }
  let update
  try { update = await req.json() } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }) }
  const msg = update?.message
  const match = typeof msg?.text === 'string' ? msg.text.match(/^\/start\s+([A-Z0-9]{8})$/i) : null
  if (match) {
    if (msg.chat?.type !== 'private' || !Number.isSafeInteger(msg.chat?.id) || msg.from?.id !== msg.chat.id) {
      return NextResponse.json({ ok: true })
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ error: 'Linking unavailable' }, { status: 503 })
    const admin = createAdminClient()
    const { data, error } = await admin.from('profile_private')
      .update({ telegram_id: String(msg.chat.id), telegram_link_code: null, telegram_link_expires_at: null })
      .eq('telegram_link_code', match[1].toUpperCase()).gt('telegram_link_expires_at', new Date().toISOString())
      .select('id').maybeSingle()
    if (error) return NextResponse.json({ error: 'Could not link account' }, { status: 503 })
    if (data) {
      await sendTelegram(msg.chat.id, '✅ Linked! You will now get alerts here.')
    } else {
      await sendTelegram(msg.chat.id, 'That code is invalid or already used. Generate a new one on the Account page.')
    }
  }
  return NextResponse.json({ ok: true })
}
