'use client'
import dynamic from 'next/dynamic'

const Inner = dynamic(() => import('./LocationPickerInner'), {
  ssr: false,
  loading: () => <div className="h-[320px] animate-pulse rounded-xl bg-gray-100" />,
})

export default function LocationPicker(props: { initialLat?: number | null; initialLng?: number | null }) {
  return <Inner {...props} />
}
