'use client'

import { useState, type ReactNode } from 'react'
import { useFormStatus } from 'react-dom'

function SubmitButton() {
  const { pending } = useFormStatus()
  return (
    <>
      <button type="submit" disabled={pending} className="w-full rounded bg-black p-2 text-white disabled:cursor-wait disabled:opacity-60">
        {pending ? 'Submitting your property…' : 'Submit for review'}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-gray-600">
        {pending ? 'Please wait while your property and photos are saved. Do not close this page.' : ''}
      </p>
    </>
  )
}

export default function ListingSubmissionForm({ action, children }: {
  action: (data: FormData) => Promise<void>
  children: ReactNode
}) {
  const [validationError, setValidationError] = useState('')
  return (
    <form action={action} className="space-y-3"
      onSubmit={() => setValidationError('')}
      onInvalidCapture={(event) => {
        const field = event.target as HTMLInputElement
        setValidationError('Please check ' + (field.name || 'the highlighted field').replaceAll('_', ' ') + ': ' + field.validationMessage)
      }}>
      {children}
      {validationError && <p role="alert" className="rounded bg-red-100 p-3 text-red-700">{validationError}</p>}
      <SubmitButton />
    </form>
  )
}
