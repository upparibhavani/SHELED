import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Clock,
  Compass,
  FileWarning,
  Navigation,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { apiRequest } from '../api/client';

export default function DashboardPage({ activeJourney, setActiveJourney, onOpenSos }) {
  const { session, checkInDefaults, health } = useAuth();
  const navigate = useNavigate();
  const [recentJourneys, setRecentJourneys] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [quickStarting, setQuickStarting] = useState(false);
  const [quickError, setQuickError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([
      apiRequest('/journeys?limit=5'),
      apiRequest('/incidents?limit=5'),
      apiRequest('/notifications?limit=5'),
    ])
      .then(([jRes, iRes, nRes]) => {
        if (jRes.status === 'fulfilled') setRecentJourneys(jRes.value.journeys || []);
        if (iRes.status === 'fulfilled') setIncidents(iRes.value.incidents || []);
        if (nRes.status === 'fulfilled') setNotifications(nRes.value.notifications || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleQuickStartCheckIn = async () => {
    if (quickStarting) return;
    setQuickStarting(true);
    setQuickError('');

    const startWithCoords = async (coords) => {
      try {
        const res = await apiRequest('/journeys', {
          method: 'POST',
          body: {
            originLabel: coords ? 'Current GPS Location' : 'Active Safety Session',
            destinationLabel: 'Open Check-in Monitoring',
            ...(coords ? { lat: coords.lat, lng: coords.lng, originLat: coords.lat, originLng: coords.lng } : {}),
          },
        });
        if (setActiveJourney) setActiveJourney(res.journey);
        navigate('/journey');
      } catch (err) {
        setQuickError(err.message || 'Could not start safety monitoring.');
      } finally {
        setQuickStarting(false);
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => void startWithCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => void startWithCoords(null),
        { enableHighAccuracy: true, timeout: 4000 }
      );
    } else {
      await startWithCoords(null);
    }
  };

  const statusBadge = activeJourney
    ? activeJourney.status === 'ALERT_TRIGGERED'
      ? { label: 'ALERT TRIGGERED', cls: 'bg-red-100 text-red-800 border-red-300' }
      : activeJourney.status === 'CHECK_IN_PENDING'
        ? { label: 'CHECK-IN PENDING', cls: 'bg-amber-100 text-amber-900 border-amber-300' }
        : { label: 'ACTIVE JOURNEY', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' }
    : { label: 'STANDBY — NO ACTIVE JOURNEY', cls: 'bg-slate-100 text-slate-700 border-slate-200' };

  const intervalSec = checkInDefaults?.intervalSeconds || 10;
  const intervalLabel = intervalSec < 60 ? `${intervalSec} seconds` : `${Math.round(intervalSec / 60)} minutes`;
  const intervalShort = intervalSec < 60 ? `${intervalSec}s` : `${Math.round(intervalSec / 60)}m`;
  const buttonIntervalLabel = intervalSec < 60 ? `${intervalSec}-Second` : `${Math.round(intervalSec / 60)}-Minute`;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-slate-950 p-6 text-white shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Signed in as <strong>{session?.username || 'User'}</strong> • Session:{' '}
              <span className="font-mono">{session?.id?.slice(0, 12)}…</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              SHEILD Safety Confirmation ({intervalShort})
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl">
              Confirm you are safe every {intervalLabel}. If a check-in is missed and the{' '}
              {checkInDefaults?.gracePeriodSeconds || 60}-second grace period expires, the backend automatically alerts the configured emergency recipient.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            {activeJourney ? (
              <Link
                to="/journey"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400"
              >
                <Navigation className="h-4 w-4" />
                Open Live Check-in
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleQuickStartCheckIn}
                  disabled={quickStarting}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Clock className="h-4 w-4" />
                  {quickStarting ? 'Starting...' : `Start ${buttonIntervalLabel} Safety Check-in`}
                </button>
                <Link
                  to="/plan"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-950 hover:bg-slate-100"
                >
                  <Compass className="h-4 w-4" />
                  Plan Safe Route
                </Link>
              </>
            )}
            <button
              type="button"
              onClick={onOpenSos}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white hover:bg-red-700"
            >
              <ShieldAlert className="h-4 w-4" />
              Emergency SOS
            </button>
          </div>
        </div>

        {quickError && (
          <div className="mt-4 rounded-xl bg-red-950/60 border border-red-400/40 px-4 py-2.5 text-xs text-red-100">
            {quickError}
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Current Safety Status</div>
          <div className={`mt-2 inline-block rounded-full border px-3 py-1 text-xs font-bold ${statusBadge.cls}`}>
            {statusBadge.label}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Check-in Interval</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            {intervalSec}s ({intervalShort})
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Grace Period</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            {checkInDefaults?.gracePeriodSeconds || 60}s
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Alert Email Transport</div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-sm font-bold text-slate-900">
              {!health?.integrations?.safetyAlertEmailConfigured
                ? 'Recipient Unset'
                : health?.integrations?.smtpConfigured
                  ? 'SMTP Ready'
                  : health?.integrations?.emailTestMode
                    ? 'Test Capture Mode'
                    : 'SMTP Unconfigured'}
            </span>
            <Link to="/notifications" className="text-xs font-semibold text-slate-600 hover:underline">
              Verify
            </Link>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Recent Journeys</h2>
            <Link to="/history" className="text-xs font-semibold text-slate-600 hover:underline">
              View All
            </Link>
          </div>
          {loading ? (
            <p className="text-sm text-slate-500">Loading journeys...</p>
          ) : recentJourneys.length === 0 ? (
            <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
              No journeys recorded in this session yet.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {recentJourneys.map((j) => (
                <li
                  key={j.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 text-sm"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900">
                      {j.originLabel} → {j.destinationLabel}
                    </div>
                    <div className="text-xs text-slate-500">
                      {new Date(j.createdAt).toLocaleString()} • {j.travelMode}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                    {j.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Bell className="h-4 w-4 text-slate-600" />
              Recent Alert Emails
            </h2>
            <Link to="/notifications" className="text-xs font-semibold text-slate-600 hover:underline">
              Alert Status
            </Link>
          </div>
          {notifications.length === 0 ? (
            <p className="text-sm text-slate-500">No emergency or test emails triggered in this session yet.</p>
          ) : (
            <ul className="space-y-2">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900">{n.subject}</div>
                    <div className="text-slate-500">To: {n.recipientEmail}</div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 font-bold ${
                      n.status === 'SENT'
                        ? 'bg-emerald-100 text-emerald-800'
                        : n.status === 'RETRYING'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {n.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <FileWarning className="h-4 w-4 text-amber-600" />
              Recent Community Safety Reports
            </h2>
            <Link to="/reports" className="text-xs font-semibold text-slate-600 hover:underline">
              Open Safety Map
            </Link>
          </div>
          {incidents.length === 0 ? (
            <p className="text-sm text-slate-500">No community safety reports submitted yet.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {incidents.map((inc) => (
                <div
                  key={inc.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{inc.category.replace(/_/g, ' ')}</span>
                    <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold">
                      {inc.verificationStatus}
                    </span>
                  </div>
                  <div className="text-slate-600">{inc.locationLabel}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
