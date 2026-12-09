'use client'
import dynamic from 'next/dynamic'
import type { ComponentProps } from 'react'

const Inner = dynamic(() => import('./MapViewInner'), {
  ssr: false,
  loading: () => <div className="h-[300px] animate-pulse rounded-xl bg-gray-100" />,
})

export type { MapPoint } from './MapViewInner'

export default function MapView(props: ComponentProps<typeof Inner>) {
  return <Inner {...props} />
}