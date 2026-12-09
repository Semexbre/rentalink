'use client'
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { useState } from 'react'
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet'
import { pin, ADDIS, TILES, ATTRIBUTION } from './pin'

function Clicker({ onPick }: { onPick: (p: [number, number]) => void }) {
  useMapEvents({ click: (e) => { const point = e.latlng.wrap(); onPick([point.lat, point.lng]) } })
  return null
}

export default function LocationPickerInner({ initialLat, initialLng }: { initialLat?: number | null; initialLng?: number | null }) {
  const [pos, setPos] = useState<[number, number] | null>(
    initialLat != null && initialLng != null ? [initialLat, initialLng] : null
  )
  return (
    <div className="space-y-1">
      <MapContainer center={pos ?? ADDIS} zoom={pos ? 15 : 12} style={{ height: 320 }} className="z-0 rounded-xl">
        <TileLayer attribution={ATTRIBUTION} url={TILES} />
        <Clicker onPick={setPos} />
        {pos && (
          <Marker position={pos} icon={pin} draggable
            eventHandlers={{ dragend: (e) => { const ll = (e.target as L.Marker).getLatLng().wrap(); setPos([ll.lat, ll.lng]) } }} />
        )}
      </MapContainer>
      <input type="hidden" name="lat" value={pos?.[0] ?? ''} />
      <input type="hidden" name="lng" value={pos?.[1] ?? ''} />
      <p className="text-xs text-gray-500">
        {pos ? `Pin set (${pos[0].toFixed(5)}, ${pos[1].toFixed(5)}). Drag it to adjust.` : 'Click the map to drop a pin where the property is.'}
      </p>
    </div>
  )
}
