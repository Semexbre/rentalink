'use client'
import 'leaflet/dist/leaflet.css'
import { useEffect } from 'react'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import { pin, ADDIS, TILES, ATTRIBUTION } from './pin'

export type MapPoint = { id: string; lat: number; lng: number; title: string; price?: string; href?: string }

function Fit({ points }: { points: MapPoint[] }) {
  const map = useMap()
  useEffect(() => {
    if (points.length > 1) {
      map.fitBounds(points.map((p) => [p.lat, p.lng] as [number, number]), { padding: [40, 40], maxZoom: 15 })
    } else {
      map.setView(points[0] ? [points[0].lat, points[0].lng] : ADDIS, points.length ? 15 : 12)
    }
  }, [map, points])
  return null
}

export default function MapViewInner({ points, height = 480 }: { points: MapPoint[]; height?: number }) {
  const center: [number, number] = points[0] ? [points[0].lat, points[0].lng] : ADDIS
  return (
    <MapContainer center={center} zoom={points.length > 1 ? 11 : 15} scrollWheelZoom={false}
      style={{ height, width: '100%' }} className="z-0 rounded-xl">
      <TileLayer attribution={ATTRIBUTION} url={TILES} />
      <Fit points={points} />
      {points.map((p) => (
        <Marker key={p.id} position={[p.lat, p.lng]} icon={pin}>
          {p.href && (
            <Popup>
              <a href={p.href} className="font-semibold underline">{p.title}</a>
              {p.price && <div>{p.price}</div>}
            </Popup>
          )}
        </Marker>
      ))}
    </MapContainer>
  )
}
