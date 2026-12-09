'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function submitVerification(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const file = formData.get('id_doc')
  if (!(file instanceof File) || file.size === 0 || file.size > 5 * 1024 * 1024
    || !['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) redirect('/account?error=file')
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) redirect('/account?error=configuration')
  const admin = createAdminClient()
  const { data: profile, error: profileError } = await supabase.from('profiles').select('verification_status').eq('id', user.id).single()
  if (profileError || !profile) redirect('/account?error=save')
  if (!['none', 'rejected'].includes(profile.verification_status)) redirect('/account?error=status')

  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[file.type]
  const path = `${user.id}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('id-documents').upload(path, file, { contentType: file.type })
  if (error) {
    console.error('ID upload failed:', error.message)
    redirect('/account?error=upload')
  }

  const { error: privateError } = await admin.from('profile_private').upsert({ id: user.id, id_document_path: path })
  if (privateError) {
    await supabase.storage.from('id-documents').remove([path])
    redirect('/account?error=save')
  }
  const { data: saved, error: saveError } = await supabase.from('profiles').update({ verification_status: 'pending' })
    .eq('id', user.id).in('verification_status', ['none', 'rejected']).select('id').single()
  if (saveError || !saved) redirect('/account?error=save')
  redirect('/account?ok=submitted')
}

export async function generateTelegramCode() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.TELEGRAM_BOT_TOKEN
    || !process.env.TELEGRAM_BOT_USERNAME || !process.env.TELEGRAM_WEBHOOK_SECRET) redirect('/account?error=configuration')
  const code = crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()
  const { error } = await createAdminClient().from('profile_private').upsert({
    id: user.id, telegram_link_code: code, telegram_link_expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  })
  if (error) redirect('/account?error=save')
  revalidatePath('/account')
}
