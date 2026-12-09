export async function sendTelegram(chatId: string | number, text: string) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text }),
  })
  if (!res.ok) throw new Error(`Telegram delivery failed (${res.status}).`)
}
