'use server'
import { createClient } from '@/lib/supabase/server'

// RLS guarantees only the tenant, the listing's landlord, or an admin can insert.
export async function sendMessage(inquiryId: string, formData: FormData) {
  const body = String(formData.get('body') ?? '').trim()
  if (!body || body.length > 2000) throw new Error('Enter a message of 1–2000 characters.')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Please log in again.')
  const { data, error } = await supabase.from('messages')
    .insert({ inquiry_id: inquiryId, sender_id: user.id, body })
    .select('id,sender_id,body,created_at').single()
  if (error || !data) throw new Error('Could not send the message.')
  return data
}
