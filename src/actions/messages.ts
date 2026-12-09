'use server'
import { after } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { notifyUser } from '@/lib/notifications/notify'

export async function sendMessage(inquiryId: string, formData: FormData) {
  const body = String(formData.get('body') ?? '').trim()
  if (!body || body.length > 2000) throw new Error('Enter a message of 1–2000 characters.')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Please log in again.')

  const { data: message, error } = await supabase.from('messages')
    .insert({ inquiry_id: inquiryId, sender_id: user.id, body })
    .select('id,sender_id,body,created_at').single()
  if (error || !message) throw new Error('Could not send the message.')

  after(async () => {
    const { data: inq } = await supabase.from('inquiries')
    .select('tenant_id, listings(title, landlord_id)').eq('id', inquiryId).single()
  const l: any = inq?.listings
  const recipients = [inq?.tenant_id, l?.landlord_id].filter((r) => r && r !== user.id)
    await Promise.all(recipients.map((r) =>
      notifyUser(r, 'New message', `About "${l?.title}": ${body.slice(0, 100)}`, `/inbox/${inquiryId}`)))
  })
  return message
}
