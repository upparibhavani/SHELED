import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, CircleMarker, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import HeatLayer from './HeatLayer';

function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click(e) {
      if (onMapClick) {
        onMapClick(e.latlng);
      }
    },
  });
  return null;
}

// Fix default icon issue when using Leaflet with bundlers
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

export default function MapView({ center = [17.385044, 78.486671], zoom = 13, reports = [], onMapClick, selectedLocation, selectedStartLocation, selectedEndLocation, showHeatmap = true }) {
  useEffect(() => {
    // no-op; ensures component mounts cleanly
  }, []);

  return (
    <MapContainer center={center} zoom={zoom} style={{ height: '100%', width: '100%', borderRadius: 8 }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <MapClickHandler onMapClick={onMapClick} />
      {/* Heatmap layer */}
      {showHeatmap && <HeatLayer points={reports.map((r) => [r.lat, r.lng, r.intensity || 0.6])} radius={25} />}

      {reports.map((r, i) => (
        <React.Fragment key={r.id || i}>
          <Marker position={[r.lat, r.lng]}>
            <Popup>{`${r.type}: ${r.description || ''}`}</Popup>
          </Marker>

          {r.startLat != null && r.startLng != null && (
            <CircleMarker center={[r.startLat, r.startLng]} radius={6} pathOptions={{ color: '#2563eb' }} />
          )}
          {r.endLat != null && r.endLng != null && (
            <CircleMarker center={[r.endLat, r.endLng]} radius={6} pathOptions={{ color: '#16a34a' }} />
          )}

          {r.startLat != null && r.startLng != null && r.endLat != null && r.endLng != null && (
            <Polyline positions={[[r.startLat, r.startLng], [r.endLat, r.endLng]]} pathOptions={{ color: '#f59e0b' }} />
          )}
        </React.Fragment>
      ))}

      {selectedLocation && (
        <Marker position={[selectedLocation.lat, selectedLocation.lng]}>
          <Popup>Selected report location</Popup>
        </Marker>
      )}
      {selectedStartLocation && (
        <CircleMarker center={[selectedStartLocation.lat, selectedStartLocation.lng]} radius={8} pathOptions={{ color: '#3b82f6' }} />
      )}
      {selectedEndLocation && (
        <CircleMarker center={[selectedEndLocation.lat, selectedEndLocation.lng]} radius={8} pathOptions={{ color: '#22c55e' }} />
      )}
    </MapContainer>
  );
}
