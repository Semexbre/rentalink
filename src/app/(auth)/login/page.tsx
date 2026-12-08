import { signIn, signUp } from '@/actions/auth'

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const { error, message } = await searchParams
  const input = 'w-full rounded border p-2'
  return (
    <main className="mx-auto grid max-w-3xl gap-8 p-6 md:grid-cols-2">
      {error && <p className="col-span-full rounded bg-red-100 p-3 text-red-700">{error}</p>}
      {message && <p className="col-span-full rounded bg-green-100 p-3 text-green-800">{message}</p>}
      <form action={signIn} className="space-y-3">
        <h2 className="text-xl font-semibold">Log in</h2>
        <input name="email" type="email" placeholder="Email" required className={input} />
        <input name="password" type="password" placeholder="Password" required className={input} />
        <button className="w-full rounded bg-black p-2 text-white">Log in</button>
      </form>
      <form action={signUp} className="space-y-3">
        <h2 className="text-xl font-semibold">Create account</h2>
        <input name="full_name" placeholder="Full name" required className={input} />
        <input name="email" type="email" placeholder="Email" required className={input} />
        <input name="password" type="password" placeholder="Password (min 6)" minLength={6} required className={input} />
        <select name="role" className={input}>
          <option value="tenant">I&apos;m looking for a home</option>
          <option value="landlord">I&apos;m a landlord</option>
        </select>
        <button className="w-full rounded bg-black p-2 text-white">Sign up</button>
      </form>
    </main>
  )
}
