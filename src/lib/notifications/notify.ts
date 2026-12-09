import { createAdminClient } from '@/lib/supabase/admin'
import { sendEmail } from './email'
import { sendTelegram } from './telegram'

const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '')

export async function notifyUser(userId: string, subject: string, text: string, path = '/') {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || (!process.env.TELEGRAM_BOT_TOKEN && !process.env.RESEND_API_KEY)) return
  try {
    const admin = createAdminClient()
    const [{ data: priv }, { data: u }] = await Promise.all([
      admin.from('profile_private').select('telegram_id').eq('id', userId).maybeSingle(),
      admin.auth.admin.getUserById(userId),
    ])
    const link = site ? `${site}${path}` : ''
    const jobs: Promise<unknown>[] = []
    if (priv?.telegram_id) jobs.push(sendTelegram(priv.telegram_id, `${subject}\n${text}\n${link}`))
    if (u.user?.email) jobs.push(sendEmail(u.user.email, subject, `${text}\n\n${link}`))
    const results = await Promise.allSettled(jobs)
    if (results.some((result) => result.status === 'rejected')) console.error('A notification could not be delivered.')
  } catch (e) {
    console.error('notify failed:', e)
  }
}
