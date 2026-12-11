import { useEffect, useState } from 'react';
import { Crosshair, MapPin, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api/client';

const CATEGORIES = [
  { value: 'HARASSMENT', label: 'Harassment' },
  { value: 'STALKING', label: 'Stalking' },
  { value: 'SUSPICIOUS_ACTIVITY', label: 'Suspicious activity' },
  { value: 'POOR_STREET_LIGHTING', label: 'Poor street lighting' },
  { value: 'UNSAFE_ISOLATED_ROAD', label: 'Unsafe or isolated road' },
  { value: 'ASSAULT', label: 'Assault' },
  { value: 'OTHER', label: 'Other' },
];

export default function ReportForm({ selectedLocation, onSubmitted, onRequestMapPick }) {
  const [category, setCategory] = useState('HARASSMENT');
  const [locationLabel, setLocationLabel] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [approximateTime, setApproximateTime] = useState(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  );
  const [description, setDescription] = useState('');
  const [anonymous, setAnonymous] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (!selectedLocation) return undefined;
    let cancelled = false;
    const coordStr = `${selectedLocation.lat.toFixed(5)}, ${selectedLocation.lng.toFixed(5)}`;
    apiRequest(`/routes/geocode/reverse?lat=${selectedLocation.lat}&lng=${selectedLocation.lng}`)
      .then((res) => {
        if (cancelled) return;
        setLat(String(selectedLocation.lat.toFixed(6)));
        setLng(String(selectedLocation.lng.toFixed(6)));
        setLocationLabel(res?.result?.label || coordStr);
      })
      .catch(() => {
        if (cancelled) return;
        setLat(String(selectedLocation.lat.toFixed(6)));
        setLng(String(selectedLocation.lng.toFixed(6)));
        setLocationLabel(coordStr);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedLocation]);

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setFeedback({ type: 'error', text: 'Geolocation is not supported by your browser.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;
        setLat(String(nextLat.toFixed(6)));
        setLng(String(nextLng.toFixed(6)));
        try {
          const res = await apiRequest(`/routes/geocode/reverse?lat=${nextLat}&lng=${nextLng}`);
          setLocationLabel(res?.result?.label || `${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}`);
        } catch {
          setLocationLabel(`${nextLat.toFixed(5)}, ${nextLng.toFixed(5)}`);
        }
      },
      (err) => {
        setFeedback({ type: 'error', text: `Location error: ${err.message}` });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFeedback(null);

    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      setFeedback({ type: 'error', text: 'Please select a location on the map or use your current location.' });
      return;
    }
    if (description.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Please provide at least a short description (5+ characters).' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/incidents', {
        method: 'POST',
        body: {
          category,
          locationLabel: locationLabel.trim() || `${parsedLat.toFixed(5)}, ${parsedLng.toFixed(5)}`,
          lat: parsedLat,
          lng: parsedLng,
          approximateTime: new Date(approximateTime).toISOString(),
          description: description.trim(),
          reportPrivacyAnonymous: anonymous,
        },
      });

      setDescription('');
      setFeedback({
        type: 'success',
        text: res.duplicateDetected
          ? 'Report submitted as PENDING moderation. Note: a similar nearby report already exists and was linked to prevent score inflation.'
          : 'Report submitted successfully with PENDING verification status.',
      });
      if (onSubmitted) onSubmitted(res.incident);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Incident Category</label>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Location Description</label>
        <input
          type="text"
          value={locationLabel}
          onChange={(e) => setLocationLabel(e.target.value)}
          placeholder="Select on map or enter street/landmark"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
        />
        <div className="mt-2 grid grid-cols-2 gap-2">
          <input
            type="text"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            placeholder="Latitude"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            placeholder="Longitude"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {onRequestMapPick && (
            <button
              type="button"
              onClick={onRequestMapPick}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <MapPin className="h-3.5 w-3.5" />
              Pick on Map
            </button>
          )}
          <button
            type="button"
            onClick={useCurrentLocation}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Crosshair className="h-3.5 w-3.5" />
            Use My Location
          </button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Approximate Incident Time</label>
        <input
          type="datetime-local"
          value={approximateTime}
          onChange={(e) => setApproximateTime(e.target.value)}
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe what made this area unsafe (avoid sharing personal identifying details)."
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
        />
      </div>

      <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
        <input
          type="checkbox"
          checked={anonymous}
          onChange={(e) => setAnonymous(e.target.checked)}
          className="mt-0.5"
        />
        <span>
          <strong className="flex items-center gap-1 text-slate-900">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Privacy Protection Enabled
          </strong>
          Your identity is never exposed publicly on safety maps or report lists. Reports enter as Pending until reviewed by a moderator.
        </span>
      </label>

      {feedback && (
        <div
          className={`rounded-xl p-3 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border border-red-200 bg-red-50 text-red-800'
              : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
      >
        {submitting ? 'Submitting Report...' : 'Submit Safety Report'}
      </button>
    </form>
  );
}
