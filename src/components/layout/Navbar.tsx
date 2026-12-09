
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { signOut } from '@/actions/auth'

export default async function Navbar() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  let role: string | null = null

  if (user) {
    const { data, error } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()

    if (!error) {
      role = data?.role ?? null
    }
  }

  const link = 'hover:underline'

  return (
    <header className="border-b">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 p-4">
        <Link href="/" className="mr-auto text-xl font-bold">
          RentLink
        </Link>

        <Link href="/listings" className={link}>
          Browse
        </Link>
      {user && <Link href="/favorites" className={link}>Saved</Link>}
        {user && (
          <Link href="/inbox" className={link}>
            Messages
          </Link>
        )}

        {role === 'landlord' && (
          <>
            <Link href="/dashboard/landlord" className={link}>
              My listings
            </Link>

            <Link
              href="/dashboard/landlord/listings/new"
              className="rounded bg-black px-3 py-1 text-white"
            >
              Post a property
            </Link>
          </>
        )}

        {role === 'tenant' && (
          <Link href="/dashboard/tenant" className={link}>
            My activity
          </Link>
        )}

        {role === 'admin' && (
          <>
            <Link href="/admin/listings" className={link}>
              Admin
            </Link>

            <Link href="/admin/users" className={link}>
              Verifications
            </Link>
          </>
        )}

        {user && (
          <Link href="/account" className={link}>
            Account
          </Link>
        )}

        {user ? (
          <form action={signOut}>
            <button type="submit" className={link}>
              Log out
            </button>
          </form>
        ) : (
          <Link
            href="/login"
            className="rounded border border-black px-3 py-1"
          >
            Log in
          </Link>
        )}
      </nav>
    </header>
  )
}
