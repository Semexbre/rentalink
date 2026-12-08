'use server'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function signIn(formData: FormData) {
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get('email')),
    password: String(formData.get('password')),
  })
  if (error) redirect('/login?error=' + encodeURIComponent(error.message))
  redirect('/listings')
}

export async function signUp(formData: FormData) {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email: String(formData.get('email')),
    password: String(formData.get('password')),
    options: { data: { full_name: formData.get('full_name'), role: formData.get('role') } },
  })
  if (error) redirect('/login?error=' + encodeURIComponent(error.message))
  if (!data.session) redirect('/login?message=' + encodeURIComponent('Check your email to confirm your account before logging in.'))
  redirect('/listings')
}

export async function signOut() {
  const supabase = await createClient()
  const { error } = await supabase.auth.signOut()
  if (error) throw new Error('Could not sign out. Please try again.')
  redirect('/login')
}
