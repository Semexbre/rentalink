'use server'
import { after } from 'next/server'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { notifyUser } from '@/lib/notifications/notify'

export async function sendInquiry(listingId: string, formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const body = String(formData.get('message') ?? '').trim()
  if (!body || body.length > 2000) throw new Error('Enter a message of 1–2000 characters.')
  const { error: createError } = await supabase
    .from('inquiries')
    .upsert({ listing_id: listingId, tenant_id: user.id }, { onConflict: 'listing_id,tenant_id', ignoreDuplicates: true })
  if (createError) throw new Error('Could not create the inquiry.')
  const { data: inquiry, error: inquiryError } = await supabase.from('inquiries')
    .select('id').eq('listing_id', listingId).eq('tenant_id', user.id)
    .single()
  if (inquiryError || !inquiry) throw new Error('Could not open the inquiry.')
  const { error: messageError } = await supabase.from('messages').insert({ inquiry_id: inquiry.id, sender_id: user.id, body })
  if (messageError) throw new Error('Could not send the message.')
  after(async () => {
    const { data: l } = await supabase.from('listings').select('title, landlord_id').eq('id', listingId).single()
    if (l) await notifyUser(l.landlord_id, 'New enquiry', `About "${l.title}": ${body.slice(0, 100)}`, `/inbox/${inquiry.id}`)
  })
  redirect(`/inbox/${inquiry.id}`)
}

export async function requestViewing(listingId: string, formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const when = new Date(String(formData.get('when')))
  if (!Number.isFinite(when.getTime()) || when.getTime() <= Date.now()) throw new Error('Choose a valid future viewing time.')
  const { error } = await supabase.from('viewings').insert({
    listing_id: listingId,
    tenant_id: user.id,
    scheduled_at: when.toISOString(),
    notes: String(formData.get('notes') ?? ''),
  })
  if (error) throw new Error('Could not request the viewing.')
  after(async () => {
    const { data: l } = await supabase.from('listings').select('title, landlord_id').eq('id', listingId).single()
    if (l) await notifyUser(l.landlord_id, 'New viewing request',
      `"${l.title}" on ${when.toLocaleString()}`, '/dashboard/landlord')
  })
  redirect(`/listings/${listingId}?sent=viewing`)
}
