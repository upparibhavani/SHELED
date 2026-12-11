import { useCallback, useEffect, useState } from 'react';
import { Filter, Flame, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api/client';
import MapView from '../components/MapView';
import ReportForm from '../components/ReportForm';

export default function ReportsPage() {
  const [incidents, setIncidents] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [includeDemo, setIncludeDemo] = useState(false);
  const [pickOnMap, setPickOnMap] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadIncidents = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (categoryFilter) params.set('category', categoryFilter);
      if (includeDemo) params.set('includeDemo', 'true');
      const res = await apiRequest(`/incidents?${params.toString()}`);
      setIncidents(res.incidents || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, includeDemo]);

  useEffect(() => {
    void (async () => {
      await loadIncidents();
    })();
  }, [loadIncidents]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Community Safety Reports &amp; Heatmap</h1>
          <p className="text-sm text-slate-600">
            Submit anonymous safety observations and inspect verified incident clusters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHeatmap((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold border ${
              showHeatmap
                ? 'bg-slate-950 text-white border-slate-950'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            {showHeatmap ? 'Heatmap Visible' : 'Heatmap Hidden'}
          </button>

          {import.meta.env.DEV && (
            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={includeDemo}
                onChange={(e) => setIncludeDemo(e.target.checked)}
              />
              Show Demo Seed Data
            </label>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            {pickOnMap && (
              <div className="mb-3 rounded-xl bg-blue-50 border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-900">
                Click anywhere on the map to set the incident report coordinates.
              </div>
            )}
            <MapView
              incidents={incidents}
              origin={selectedLocation ? { ...selectedLocation, label: 'Selected Report Location' } : null}
              showHeatmap={showHeatmap}
              onMapClick={(coords) => {
                if (pickOnMap) {
                  setSelectedLocation(coords);
                  setPickOnMap(false);
                }
              }}
              heightClass="h-[460px]"
            />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Submitted Reports ({incidents.length})
              </h2>
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-slate-400" />
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">All Categories</option>
                  <option value="HARASSMENT">Harassment</option>
                  <option value="STALKING">Stalking</option>
                  <option value="SUSPICIOUS_ACTIVITY">Suspicious Activity</option>
                  <option value="POOR_STREET_LIGHTING">Poor Street Lighting</option>
                  <option value="UNSAFE_ISOLATED_ROAD">Unsafe / Isolated Road</option>
                  <option value="ASSAULT">Assault</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
            </div>

            {loading ? (
              <p className="text-sm text-slate-500">Loading reports...</p>
            ) : incidents.length === 0 ? (
              <p className="text-sm text-slate-500">No reports match the current filter.</p>
            ) : (
              <ul className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {incidents.map((inc) => (
                  <li
                    key={inc.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {inc.category.replace(/_/g, ' ')}
                        {inc.isDemo && (
                          <span className="ml-2 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] text-amber-950">
                            DEMO
                          </span>
                        )}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          inc.verificationStatus === 'VERIFIED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : inc.verificationStatus === 'REJECTED'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {inc.verificationStatus}
                      </span>
                    </div>
                    <div className="text-slate-700 font-medium">{inc.locationLabel}</div>
                    <p className="text-slate-600">{inc.description}</p>
                    <div className="text-[11px] text-slate-500">
                      Reported: {new Date(inc.createdAt).toLocaleString()}
                      {inc.duplicateOfId && ' • Linked to existing nearby cluster'}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="xl:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs h-fit space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <ShieldCheck className="h-5 w-5 text-slate-800" />
            <h2 className="text-base font-bold text-slate-900">Report a Safety Issue</h2>
          </div>
          <ReportForm
            selectedLocation={selectedLocation}
            onRequestMapPick={() => setPickOnMap(true)}
            onSubmitted={() => {
              setSelectedLocation(null);
              void loadIncidents();
            }}
          />
        </div>
      </div>
    </div>
  );
}
