'use server'
import { after } from 'next/server'
import { notifyUser } from '@/lib/notifications/notify'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { listingSchema } from '@/lib/validators'

function readPhotos(formData: FormData, errorPath: string) {
  const files = formData.getAll('photos').filter((f): f is File => f instanceof File && f.size > 0)
  if (files.length > 10 || files.some((f) => !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 5 * 1024 * 1024)
    || files.reduce((total, f) => total + f.size, 0) > 10 * 1024 * 1024) redirect(errorPath)
  return files
}

async function uploadPhotos(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, listingId: string, files: File[], startAt = 0) {
  let failed = false
  for (const [i, file] of files.entries()) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type]
    const path = `${userId}/${listingId}/${crypto.randomUUID()}.${ext}`
    const { error } = await supabase.storage
      .from('listing-photos')
      .upload(path, file, { contentType: file.type })
    if (error) {
      failed = true
      console.error('Photo upload failed:', file.name, error.message)
      continue
    }
    const { data } = supabase.storage.from('listing-photos').getPublicUrl(path)
    const { error: photoError } = await supabase.from('listing_photos').insert({ listing_id: listingId, url: data.publicUrl, position: startAt + i })
    if (photoError) {
      failed = true
      await supabase.storage.from('listing-photos').remove([path])
    }
  }
  return failed
}

export async function createListing(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const raw = Object.fromEntries([...formData.entries()].filter(([k]) => k !== 'photos'))
  const parsed = listingSchema.safeParse(raw)
  if (!parsed.success) redirect('/dashboard/landlord/listings/new?error=invalid')
  const files = readPhotos(formData, '/dashboard/landlord/listings/new?error=photos')

  const { data: listing, error } = await supabase
    .from('listings')
    .insert({ ...parsed.data, landlord_id: user.id, status: 'pending' })
    .select('id')
    .single()
  if (error || !listing) {
    console.error('Listing insert failed', { code: error?.code, message: error?.message })
    redirect('/dashboard/landlord/listings/new?error=save')
  }

  if (await uploadPhotos(supabase, user.id, listing.id, files)) redirect('/dashboard/landlord?error=photos')
  redirect('/dashboard/landlord')
}

// Editing sends the listing back to review, so approved content can't be swapped afterwards.
export async function updateListing(id: string, formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const raw = Object.fromEntries([...formData.entries()].filter(([k]) => k !== 'photos'))
  const parsed = listingSchema.safeParse(raw)
  if (!parsed.success) redirect(`/dashboard/landlord/listings/${id}/edit?error=invalid`)
  const files = readPhotos(formData, `/dashboard/landlord/listings/${id}/edit?error=photos`)
  let photoCount = 0
  if (files.length) {
    const { count, error: countError } = await supabase.from('listing_photos')
      .select('*', { count: 'exact', head: true }).eq('listing_id', id)
    if (countError || count === null || files.length > Math.max(0, 10 - count)) {
      redirect(`/dashboard/landlord/listings/${id}/edit?error=photos`)
    }
    photoCount = count
  }

  const { data: updated, error } = await supabase
    .from('listings')
    .update({ ...parsed.data, status: 'pending' })
    .eq('id', id)
    .eq('landlord_id', user.id)
    .select('id').single()
  if (error || !updated) redirect(`/dashboard/landlord/listings/${id}/edit?error=save`)
  revalidatePath('/')
  revalidatePath('/listings')
  revalidatePath(`/listings/${id}`)
  revalidatePath('/dashboard/landlord')
  revalidatePath('/admin/listings')

  if (files.length) {
    if (await uploadPhotos(supabase, user.id, id, files, photoCount)) redirect('/dashboard/landlord?error=photos')
  }
  redirect('/dashboard/landlord')
}

// Landlords can only archive or mark as rented. Publishing is admin-only.
export async function setListingStatus(id: string, status: 'rented' | 'archived') {
  if (status !== 'rented' && status !== 'archived') throw new Error('Invalid listing status.')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data, error } = await supabase.from('listings').update({ status }).eq('id', id).eq('landlord_id', user.id).select('id').single()
  if (error || !data) throw new Error('Could not update listing status.')
  revalidatePath('/dashboard/landlord')
  revalidatePath('/')
  revalidatePath('/listings')
  revalidatePath(`/listings/${id}`)
}

export async function reviewListing(id: string, approve: boolean) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') throw new Error('Only admins can review listings.')
  const { data: l, error } = await supabase.from('listings')
    .update({ status: approve ? 'published' : 'draft' }).eq('id', id).select('id,title,landlord_id').single()
  if (error || !l) throw new Error('Could not review the listing.')
  after(() => notifyUser(
    l.landlord_id,
    approve ? 'Your listing is live 🎉' : 'Your listing needs changes',
    approve ? `"${l.title}" was approved and is now public.` : `"${l.title}" was not approved. Please edit it and resubmit.`,
    '/dashboard/landlord'
  ))
  revalidatePath('/admin/listings')
  revalidatePath('/dashboard/landlord')
  revalidatePath('/')
  revalidatePath('/listings')
  revalidatePath(`/listings/${id}`)
}
