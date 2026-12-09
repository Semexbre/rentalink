export async function sendEmail(to: string, subject: string, text: string) {
  if (!process.env.RESEND_API_KEY) return
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM ?? 'onboarding@resend.dev', to, subject, text }),
  })
  if (!res.ok) throw new Error(`Email delivery failed (${res.status}).`)
}
