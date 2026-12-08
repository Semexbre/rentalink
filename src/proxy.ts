import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req })
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => req.cookies.set(name, value))
          res = NextResponse.next({ request: req })
          list.forEach(({ name, value, options }) => res.cookies.set(name, value, options))
        },
      },
    }
  )
  const { data: { user } } = await supabase.auth.getUser()
  const p = req.nextUrl.pathname
  const protectedRoute = ['/dashboard', '/admin', '/inbox'].some((path) => p === path || p.startsWith(path + '/'))
  if (!user && protectedRoute) {
    const redirect = NextResponse.redirect(new URL('/login', req.url))
    res.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
    return redirect
  }
  return res
}

export const config = { matcher: ['/((?!_next|favicon.ico).*)'] }
