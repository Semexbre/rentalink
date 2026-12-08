'use client'
import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { sendMessage } from '@/actions/messages'

type Msg = { id: string; sender_id: string; body: string; created_at: string }

export default function MessageThread({
  inquiryId, userId, initial, names,
}: { inquiryId: string; userId: string; initial: Msg[]; names: Record<string, string> }) {
  const [msgs, setMsgs] = useState<Msg[]>(initial)
  const [error, setError] = useState('')
  const bottom = useRef<HTMLDivElement>(null)
  const form = useRef<HTMLFormElement>(null)

  useEffect(() => {
    const supabase = createClient()
    const channel = supabase
      .channel(`inquiry-${inquiryId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `inquiry_id=eq.${inquiryId}` },
        (payload) => {
          const m = payload.new as Msg
          setMsgs((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))
        }
      )
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [inquiryId])

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs])

  return (
    <div className="flex h-[70vh] flex-col rounded-xl border">
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {msgs.map((m) => {
          const mine = m.sender_id === userId
          return (
            <div key={m.id} className={mine ? 'text-right' : 'text-left'}>
              <p className="text-xs text-gray-500">{mine ? 'You' : names[m.sender_id] ?? 'Broker'}</p>
              <p className={`inline-block max-w-[80%] whitespace-pre-line rounded-2xl px-3 py-2 ${mine ? 'bg-black text-white' : 'bg-gray-100'}`}>
                {m.body}
              </p>
              <p className="text-[10px] text-gray-400">{new Date(m.created_at).toLocaleString()}</p>
            </div>
          )
        })}
        <div ref={bottom} />
      </div>
      <form
        ref={form}
        action={async (fd) => {
          setError('')
          try {
            const message = await sendMessage(inquiryId, fd)
            setMsgs((prev) => prev.some((m) => m.id === message.id) ? prev : [...prev, message])
            form.current?.reset()
          } catch {
            setError('Message not sent. Please try again.')
          }
        }}
        className="flex gap-2 border-t p-3"
      >
        <input name="body" required maxLength={2000} autoComplete="off" placeholder="Type a message…" className="flex-1 rounded border p-2" />
        <button className="rounded bg-black px-4 text-white">Send</button>
      </form>
      {error && <p role="alert" className="p-3 text-red-700">{error}</p>}
    </div>
  )
}
