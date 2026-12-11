import { useEffect } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  CircleMarker,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import HeatLayer from './HeatLayer';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

const RISK_COLORS = {
  RED: '#dc2626',
  YELLOW: '#d97706',
  GREEN: '#16a34a',
  UNKNOWN: '#64748b',
};

const INCIDENT_INTENSITY = {
  ASSAULT: 1.0,
  STALKING: 0.95,
  HARASSMENT: 0.9,
  SUSPICIOUS_ACTIVITY: 0.75,
  UNSAFE_ISOLATED_ROAD: 0.7,
  POOR_STREET_LIGHTING: 0.65,
  OTHER: 0.5,
};

function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click(e) {
      if (onMapClick) {
        onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    },
  });
  return null;
}

function MapViewportController({ centerLat, centerLng, boundsPoints }) {
  const map = useMap();
  const boundsKey = boundsPoints.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join('|');

  useEffect(() => {
    if (boundsPoints.length >= 2) {
      const bounds = L.latLngBounds(boundsPoints.map((p) => [p[0], p[1]]));
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
        return;
      }
    }
    if (Number.isFinite(centerLat) && Number.isFinite(centerLng)) {
      map.setView([centerLat, centerLng], map.getZoom());
    }
  }, [map, centerLat, centerLng, boundsKey, boundsPoints]);

  return null;
}

export default function MapView({
  center = [20.5937, 78.9629],
  zoom = 5,
  origin = null,
  destination = null,
  currentLocation = null,
  routes = [],
  selectedRouteId = null,
  onSelectRoute = null,
  incidents = [],
  showHeatmap = true,
  onMapClick = null,
  heightClass = 'h-[420px]',
  showLegend = true,
}) {
  const boundsPoints = [];
  if (origin && Number.isFinite(origin.lat)) boundsPoints.push([origin.lat, origin.lng]);
  if (destination && Number.isFinite(destination.lat)) boundsPoints.push([destination.lat, destination.lng]);
  if (currentLocation && Number.isFinite(currentLocation.lat)) boundsPoints.push([currentLocation.lat, currentLocation.lng]);

  const effectiveCenter =
    currentLocation && Number.isFinite(currentLocation.lat)
      ? [currentLocation.lat, currentLocation.lng]
      : origin && Number.isFinite(origin.lat)
        ? [origin.lat, origin.lng]
        : center;

  const effectiveZoom = boundsPoints.length >= 1 ? 13 : zoom;

  const heatPoints = incidents.map((inc) => [
    inc.lat,
    inc.lng,
    (INCIDENT_INTENSITY[inc.category] || 0.6) * (inc.verificationStatus === 'VERIFIED' ? 1.0 : 0.55),
  ]);

  return (
    <div className="space-y-2">
      <div className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 ${heightClass}`}>
        <MapContainer
          center={effectiveCenter}
          zoom={effectiveZoom}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapClickHandler onMapClick={onMapClick} />
          <MapViewportController
            centerLat={effectiveCenter[0]}
            centerLng={effectiveCenter[1]}
            boundsPoints={boundsPoints}
          />

          {showHeatmap && heatPoints.length > 0 && <HeatLayer points={heatPoints} radius={26} />}

          {/* Unselected alternative routes rendered beneath the selected route */}
          {routes
            .filter((r) => r.id !== selectedRouteId)
            .map((route) => {
              const coords = (route.geometryGeoJson?.coordinates || []).map(([lng, lat]) => [lat, lng]);
              if (coords.length < 2) return null;
              return (
                <Polyline
                  key={route.id}
                  positions={coords}
                  pathOptions={{ color: '#94a3b8', weight: 5, opacity: 0.65, dashArray: '8 8' }}
                  eventHandlers={{
                    click: () => onSelectRoute && onSelectRoute(route.id),
                  }}
                >
                  <Popup>
                    <div className="text-xs space-y-1">
                      <div className="font-bold">{route.summary} (Alternative)</div>
                      <div>Risk: {route.riskLevel} ({route.safetyScore ?? 'Unknown'})</div>
                    </div>
                  </Popup>
                </Polyline>
              );
            })}

          {/* Selected route rendered segment-by-segment with RED/YELLOW/GREEN/UNKNOWN colors */}
          {routes
            .filter((r) => r.id === selectedRouteId || (!selectedRouteId && r.isRecommended))
            .map((route) =>
              (route.segments || []).map((seg) => {
                const color = RISK_COLORS[seg.riskLevel] || RISK_COLORS.UNKNOWN;
                const explanations = Array.isArray(seg.explanationsJson)
                  ? seg.explanationsJson
                  : seg.explanations || [];
                return (
                  <Polyline
                    key={seg.id || `${route.id}-${seg.segmentIndex}`}
                    positions={[
                      [seg.startLat, seg.startLng],
                      [seg.endLat, seg.endLng],
                    ]}
                    pathOptions={{ color, weight: 7, opacity: 0.92 }}
                  >
                    <Popup>
                      <div className="text-xs space-y-1 max-w-[230px]">
                        <div className="font-bold">
                          Segment #{seg.segmentIndex + 1} — {seg.riskLevel}
                        </div>
                        <div>
                          Score:{' '}
                          {seg.safetyScore !== null && seg.safetyScore !== undefined
                            ? `${seg.safetyScore}/100`
                            : 'Insufficient Data'}
                        </div>
                        <div>Confidence: {seg.confidence}</div>
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600">
                          {explanations.map((ex, idx) => (
                            <li key={idx}>{ex}</li>
                          ))}
                        </ul>
                      </div>
                    </Popup>
                  </Polyline>
                );
              })
            )}

          {/* Community Safety Incident Markers */}
          {incidents.map((inc) => (
            <CircleMarker
              key={inc.id}
              center={[inc.lat, inc.lng]}
              radius={7}
              pathOptions={{
                color: inc.verificationStatus === 'VERIFIED' ? '#991b1b' : '#b45309',
                fillColor: inc.verificationStatus === 'VERIFIED' ? '#ef4444' : '#f59e0b',
                fillOpacity: 0.85,
                weight: 2,
              }}
            >
              <Popup>
                <div className="text-xs space-y-1 max-w-[220px]">
                  <div className="font-bold">
                    {inc.category.replace(/_/g, ' ')} ({inc.verificationStatus})
                  </div>
                  <div className="text-slate-700">{inc.locationLabel}</div>
                  <div>{inc.description}</div>
                  {inc.isDemo && (
                    <div className="text-[10px] font-semibold text-amber-700">
                      DEMO SEED DATA
                    </div>
                  )}
                </div>
              </Popup>
            </CircleMarker>
          ))}

          {/* Origin Marker */}
          {origin && Number.isFinite(origin.lat) && (
            <Marker position={[origin.lat, origin.lng]}>
              <Popup>
                <div className="text-xs">
                  <strong>Start:</strong> {origin.label || `${origin.lat.toFixed(4)}, ${origin.lng.toFixed(4)}`}
                </div>
              </Popup>
            </Marker>
          )}

          {/* Destination Marker */}
          {destination && Number.isFinite(destination.lat) && (
            <Marker position={[destination.lat, destination.lng]}>
              <Popup>
                <div className="text-xs">
                  <strong>Destination:</strong> {destination.label || `${destination.lat.toFixed(4)}, ${destination.lng.toFixed(4)}`}
                </div>
              </Popup>
            </Marker>
          )}

          {/* Live User Location Marker */}
          {currentLocation && Number.isFinite(currentLocation.lat) && (
            <CircleMarker
              center={[currentLocation.lat, currentLocation.lng]}
              radius={10}
              pathOptions={{
                color: '#1d4ed8',
                fillColor: '#3b82f6',
                fillOpacity: 0.9,
                weight: 3,
              }}
            >
              <Popup>
                <div className="text-xs">
                  <strong>Your Current Position</strong>
                  <div>
                    {currentLocation.lat.toFixed(5)}, {currentLocation.lng.toFixed(5)}
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          )}
        </MapContainer>
      </div>

      {showLegend && (
        <div
          aria-label="Safety Map Legend"
          className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-700"
        >
          <span className="font-semibold text-slate-900">Map Legend:</span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-full bg-emerald-600" />
            Lower Indicated Risk (0–34)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-full bg-amber-600" />
            Moderate Risk (35–69)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-full bg-red-600" />
            High Risk (70–100)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-5 rounded-full bg-slate-500" />
            Insufficient Data (UNKNOWN)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-blue-500 border-2 border-blue-800" />
            Current Location
          </span>
        </div>
      )}
    </div>
  );
}
