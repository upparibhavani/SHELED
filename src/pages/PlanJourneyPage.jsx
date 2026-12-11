import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Crosshair,
  MapPin,
  Navigation,
  Search,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { apiRequest } from '../api/client';
import MapView from '../components/MapView';

const RISK_BADGE = {
  RED: 'bg-red-100 text-red-800 border-red-300',
  YELLOW: 'bg-amber-100 text-amber-900 border-amber-300',
  GREEN: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  UNKNOWN: 'bg-slate-200 text-slate-800 border-slate-300',
};

export default function PlanJourneyPage({ onJourneyStarted }) {
  const { checkInDefaults } = useAuth();
  const navigate = useNavigate();

  const [originQuery, setOriginQuery] = useState('');
  const [originResults, setOriginResults] = useState([]);
  const [origin, setOrigin] = useState(null);

  const [destQuery, setDestQuery] = useState('');
  const [destResults, setDestResults] = useState([]);
  const [destination, setDestination] = useState(null);
  const [destConfirmed, setDestConfirmed] = useState(false);

  const [mapPickMode, setMapPickMode] = useState(null);
  const [travelMode, setTravelMode] = useState('WALKING');
  const [includeDemoIncidents, setIncludeDemoIncidents] = useState(false);

  const [calculating, setCalculating] = useState(false);
  const [starting, setStarting] = useState(false);
  const [routes, setRoutes] = useState([]);
  const [selectedRouteId, setSelectedRouteId] = useState(null);
  const [disclaimer, setDisclaimer] = useState('');
  const [error, setError] = useState('');

  const searchPlaces = async (query, target) => {
    if (query.trim().length < 2) return;
    setError('');
    try {
      const res = await apiRequest(`/routes/geocode/search?q=${encodeURIComponent(query.trim())}`);
      if (target === 'origin') setOriginResults(res.results || []);
      else setDestResults(res.results || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const useCurrentLocationAsOrigin = () => {
    setError('');
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let label = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        try {
          const res = await apiRequest(`/routes/geocode/reverse?lat=${lat}&lng=${lng}`);
          if (res?.result?.label) label = res.result.label;
        } catch {
          // keep coordinate fallback
        }
        setOrigin({ label, lat, lng });
        setOriginQuery(label);
        setOriginResults([]);
      },
      (err) => {
        setError(`Could not obtain current location: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleMapClick = async ({ lat, lng }) => {
    if (!mapPickMode) return;
    let label = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    try {
      const res = await apiRequest(`/routes/geocode/reverse?lat=${lat}&lng=${lng}`);
      if (res?.result?.label) label = res.result.label;
    } catch {
      // keep coordinate fallback
    }

    if (mapPickMode === 'origin') {
      setOrigin({ label, lat, lng });
      setOriginQuery(label);
      setOriginResults([]);
    } else {
      setDestination({ label, lat, lng });
      setDestQuery(label);
      setDestResults([]);
      setDestConfirmed(true);
    }
    setMapPickMode(null);
  };

  const handleCalculateRoutes = async (e) => {
    e.preventDefault();
    setError('');
    if (!origin) {
      setError('Please select a starting location.');
      return;
    }
    if (!destination || !destConfirmed) {
      setError('Please select and confirm your destination.');
      return;
    }

    setCalculating(true);
    setRoutes([]);
    setSelectedRouteId(null);
    try {
      const res = await apiRequest('/routes/calculate', {
        method: 'POST',
        body: {
          originLat: origin.lat,
          originLng: origin.lng,
          destinationLat: destination.lat,
          destinationLng: destination.lng,
          travelMode,
          includeDemoIncidents,
        },
      });

      const list = res.routes || [];
      setRoutes(list);
      const rec = list.find((r) => r.isRecommended) || list[0];
      if (rec) setSelectedRouteId(rec.id);
      setDisclaimer(res.disclaimer || '');
    } catch (err) {
      setError(err.message || 'Route calculation failed.');
    } finally {
      setCalculating(false);
    }
  };

  const handleStartJourney = async () => {
    setError('');
    if (!origin || !destination || !selectedRouteId) {
      setError('Calculate and select a route before starting your journey.');
      return;
    }

    setStarting(true);
    try {
      const created = await apiRequest('/journeys', {
        method: 'POST',
        body: {
          originLabel: origin.label,
          originLat: origin.lat,
          originLng: origin.lng,
          destinationLabel: destination.label,
          destinationLat: destination.lat,
          destinationLng: destination.lng,
          travelMode,
          selectedRouteId,
          routeIds: routes.map((r) => r.id),
        },
      });

      if (onJourneyStarted) onJourneyStarted(created.journey);
      navigate('/journey');
    } catch (err) {
      setError(err.message || 'Failed to start journey.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Plan Journey &amp; Compare Routes</h1>
        <p className="text-sm text-slate-600">
          Analyze alternative routes and start a {Math.round((checkInDefaults?.intervalSeconds || 300) / 60)}-minute monitored journey.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <form
          onSubmit={handleCalculateRoutes}
          className="xl:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-5"
        >
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              A. Starting Location
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={originQuery}
                onChange={(e) => setOriginQuery(e.target.value)}
                placeholder="Search starting address or landmark"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => searchPlaces(originQuery, 'origin')}
                aria-label="Search starting location"
                className="rounded-xl bg-slate-900 px-3 py-2 text-white hover:bg-slate-800"
              >
                <Search className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={useCurrentLocationAsOrigin}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Crosshair className="h-3.5 w-3.5" />
                Current Location
              </button>
              <button
                type="button"
                onClick={() => setMapPickMode(mapPickMode === 'origin' ? null : 'origin')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  mapPickMode === 'origin'
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-300 bg-slate-50 text-slate-700'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                {mapPickMode === 'origin' ? 'Click Map Now...' : 'Pick Start on Map'}
              </button>
            </div>
            {originResults.length > 0 && (
              <ul className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                {originResults.map((item, idx) => (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => {
                        setOrigin(item);
                        setOriginQuery(item.label);
                        setOriginResults([]);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {origin && (
              <p className="text-xs text-emerald-700 font-medium">
                Start set: {origin.lat.toFixed(5)}, {origin.lng.toFixed(5)}
              </p>
            )}
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-4">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
              B. Destination
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={destQuery}
                onChange={(e) => {
                  setDestQuery(e.target.value);
                  setDestConfirmed(false);
                }}
                placeholder="Search destination address or landmark"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => searchPlaces(destQuery, 'destination')}
                aria-label="Search destination"
                className="rounded-xl bg-slate-900 px-3 py-2 text-white hover:bg-slate-800"
              >
                <Search className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setMapPickMode(mapPickMode === 'destination' ? null : 'destination')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  mapPickMode === 'destination'
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-300 bg-slate-50 text-slate-700'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                {mapPickMode === 'destination' ? 'Click Map Now...' : 'Pick Destination on Map'}
              </button>
            </div>
            {destResults.length > 0 && (
              <ul className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                {destResults.map((item, idx) => (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => {
                        setDestination(item);
                        setDestQuery(item.label);
                        setDestResults([]);
                        setDestConfirmed(true);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {destination && (
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={destConfirmed}
                  onChange={(e) => setDestConfirmed(e.target.checked)}
                />
                Confirm destination ({destination.lat.toFixed(5)}, {destination.lng.toFixed(5)})
              </label>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Travel Mode</label>
              <select
                value={travelMode}
                onChange={(e) => setTravelMode(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="WALKING">Walking</option>
                <option value="DRIVING">Driving</option>
                <option value="TWO_WHEELER">Two-wheeler</option>
              </select>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
              Check-in confirmation runs every{' '}
              <strong>{checkInDefaults?.intervalSeconds || 300}s</strong> with a{' '}
              <strong>{checkInDefaults?.gracePeriodSeconds || 60}s</strong> grace period.
            </div>
          </div>

          {import.meta.env.DEV && (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={includeDemoIncidents}
                onChange={(e) => setIncludeDemoIncidents(e.target.checked)}
              />
              Include clearly-labelled demo seed incidents (Dev Mode)
            </label>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={calculating}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Compass className="h-4 w-4" />
            {calculating ? 'Calculating & Analyzing Routes...' : 'Analyze Safe Routes'}
          </button>
        </form>

        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <MapView
              origin={origin}
              destination={destination}
              routes={routes}
              selectedRouteId={selectedRouteId}
              onSelectRoute={setSelectedRouteId}
              onMapClick={handleMapClick}
              showHeatmap={false}
              heightClass="h-[460px]"
            />
          </div>
        </div>
      </div>

      {routes.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Route Alternatives &amp; Safety Comparison ({routes.length})
              </h2>
              {disclaimer && <p className="text-xs text-slate-600">{disclaimer}</p>}
            </div>

            <button
              type="button"
              onClick={handleStartJourney}
              disabled={starting || !selectedRouteId}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
            >
              <Navigation className="h-4 w-4" />
              {starting ? 'Starting Monitored Journey...' : 'Start Journey on Selected Route'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {routes.map((route) => {
              const selected = route.id === selectedRouteId;
              const reasons = Array.isArray(route.reasonsJson) ? route.reasonsJson : [];
              return (
                <div
                  key={route.id}
                  onClick={() => setSelectedRouteId(route.id)}
                  className={`cursor-pointer rounded-2xl border-2 bg-white p-5 shadow-xs transition-all ${
                    selected ? 'border-slate-950 ring-2 ring-slate-950/10' : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-slate-900">{route.summary}</h3>
                        {route.isRecommended && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-950 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            <Sparkles className="h-3 w-3 text-amber-400" />
                            Recommended
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {(route.distanceMeters / 1000).toFixed(2)} km •{' '}
                        {Math.max(1, Math.round(route.durationSeconds / 60))} min • Confidence:{' '}
                        <strong>{route.confidence}</strong>
                      </p>
                    </div>

                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-bold ${
                        RISK_BADGE[route.riskLevel] || RISK_BADGE.UNKNOWN
                      }`}
                    >
                      {route.riskLevel}{' '}
                      {route.safetyScore !== null && route.safetyScore !== undefined
                        ? `(${route.safetyScore}/100)`
                        : '(Insufficient Data)'}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-4 gap-2 text-center text-xs">
                    <div className="rounded-lg bg-red-50 p-2 text-red-800">
                      <div className="font-extrabold text-sm">{route.highRiskSegments}</div>
                      <div>High</div>
                    </div>
                    <div className="rounded-lg bg-amber-50 p-2 text-amber-800">
                      <div className="font-extrabold text-sm">{route.moderateRiskSegments}</div>
                      <div>Moderate</div>
                    </div>
                    <div className="rounded-lg bg-emerald-50 p-2 text-emerald-800">
                      <div className="font-extrabold text-sm">{route.lowRiskSegments}</div>
                      <div>Lower</div>
                    </div>
                    <div className="rounded-lg bg-slate-100 p-2 text-slate-700">
                      <div className="font-extrabold text-sm">{route.unknownRiskSegments}</div>
                      <div>Unknown</div>
                    </div>
                  </div>

                  <ul className="mt-3 space-y-1 text-xs text-slate-600">
                    {reasons.map((r, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        {route.riskLevel === 'RED' || route.riskLevel === 'UNKNOWN' ? (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600" />
                        )}
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
