import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Compass,
  Info,
  Mail,
  MapPin,
  ShieldAlert,
  SquareCheck,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import MapView from '../components/MapView';

const STALE_LOCATION_MS = 2 * 60 * 1000;

function playWarningBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // ignore browser audio restriction
  }
}

function formatCountdown(ms) {
  if (ms === null || ms === undefined) return '--:--';
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function LiveJourneyPage({
  activeJourney,
  setActiveJourney,
  onLocationUpdate,
  onOpenSos,
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [gpsState, setGpsState] = useState(() =>
    typeof navigator !== 'undefined' && navigator.geolocation
      ? { status: 'initializing', error: null }
      : { status: 'unavailable', error: 'Browser geolocation not supported.' }
  );
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const lastUploadedAtRef = useRef(0);
  const warnedPendingRef = useRef(false);

  const syncServerTime = useCallback((serverTime) => {
    if (!serverTime) return;
    const parsed = new Date(serverTime).getTime();
    if (Number.isFinite(parsed)) {
      setServerOffsetMs(parsed - Date.now());
    }
  }, []);

  const fetchActive = useCallback(async () => {
    try {
      const res = await apiRequest('/journeys/active');
      syncServerTime(res.serverTime);
      setActiveJourney(res.journey || null);
    } catch {
      // network error handled via offline banner
    }
  }, [setActiveJourney, syncServerTime]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    void (async () => {
      await fetchActive();
    })();
    const poll = setInterval(() => {
      void fetchActive();
    }, 4000);
    const clock = setInterval(() => setNowMs(Date.now()), 1000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [fetchActive]);

  useEffect(() => {
    if (activeJourney?.status === 'CHECK_IN_PENDING') {
      if (!warnedPendingRef.current) {
        playWarningBeep();
      }
      warnedPendingRef.current = true;
    } else {
      warnedPendingRef.current = false;
    }
  }, [activeJourney?.status]);

  const activeJourneyId = activeJourney?.id;
  const activeJourneyStatus = activeJourney?.status;
  useEffect(() => {
    if (!activeJourneyId || ['COMPLETED', 'CANCELLED'].includes(activeJourneyStatus)) {
      return undefined;
    }
    if (!navigator.geolocation) {
      return undefined;
    }

    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          recordedAt: new Date(pos.timestamp).toISOString(),
        };
        setGpsState({ status: 'active', error: null });
        if (onLocationUpdate) onLocationUpdate(coords);

        if (Date.now() - lastUploadedAtRef.current >= 15000) {
          lastUploadedAtRef.current = Date.now();
          try {
            await apiRequest(`/journeys/${activeJourneyId}/location`, {
              method: 'POST',
              body: {
                lat: coords.lat,
                lng: coords.lng,
                accuracyMeters: coords.accuracyMeters,
                source: 'GPS',
              },
            });
          } catch {
            // handled via stale detection
          }
        }
      },
      (err) => {
        setGpsState({
          status: err.code === 1 ? 'denied' : 'error',
          error: err.message,
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [activeJourneyId, activeJourneyStatus, onLocationUpdate]);

  const syncedNowMs = nowMs + serverOffsetMs;
  const lastKnownLoc = activeJourney?.locations?.[0] || null;
  const locationAgeMs = lastKnownLoc ? syncedNowMs - new Date(lastKnownLoc.recordedAt).getTime() : null;
  const locationStatus = !lastKnownLoc
    ? 'UNAVAILABLE'
    : locationAgeMs !== null && locationAgeMs > STALE_LOCATION_MS
      ? 'STALE'
      : 'CURRENT';

  const selectedRoute = useMemo(() => {
    if (!activeJourney?.routes?.length) return null;
    return (
      activeJourney.routes.find((r) => r.id === activeJourney.selectedRouteId) ||
      activeJourney.routes[0]
    );
  }, [activeJourney]);

  const checkInCountdownMs = activeJourney?.nextCheckInDueAt
    ? new Date(activeJourney.nextCheckInDueAt).getTime() - syncedNowMs
    : null;

  const graceCountdownMs = activeJourney?.graceExpiresAt
    ? new Date(activeJourney.graceExpiresAt).getTime() - syncedNowMs
    : null;

  const handleConfirmSafe = async () => {
    if (!activeJourney || submitting) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setFeedback({
        type: 'error',
        text: 'No internet connection: your confirmation cannot reach the SHEILD server. Reconnect immediately so the server can reset your check-in timer.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest(`/journeys/${activeJourney.id}/check-in`, {
        method: 'POST',
        body: {
          ...(lastKnownLoc ? { lat: lastKnownLoc.lat, lng: lastKnownLoc.lng } : {}),
          note: 'Confirmed I AM SAFE',
        },
      });
      syncServerTime(res.serverTime);
      setActiveJourney(res.journey);
      setFeedback({
        type: 'success',
        text: `Server confirmed safety check-in. Countdown reset (${activeJourney.checkInIntervalSeconds || 10}s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: `Confirmation NOT confirmed by server: ${err.message}. Keep trying or check your connection.`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleComplete = async () => {
    if (!activeJourney || submitting) return;
    setSubmitting(true);
    try {
      await apiRequest(`/journeys/${activeJourney.id}/complete`, { method: 'POST' });
      setActiveJourney(null);
      if (onLocationUpdate) onLocationUpdate(null);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!activeJourney || submitting) return;
    setSubmitting(true);
    try {
      await apiRequest(`/journeys/${activeJourney.id}/cancel`, { method: 'POST' });
      setActiveJourney(null);
      if (onLocationUpdate) onLocationUpdate(null);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSimulateMissed = async () => {
    if (!activeJourney) return;
    try {
      const res = await apiRequest(`/journeys/${activeJourney.id}/simulate-missed`, {
        method: 'POST',
      });
      syncServerTime(res.serverTime);
      setActiveJourney(res.journey);
      setFeedback({
        type: 'info',
        text: 'Simulated missed deadline: backend scheduler will enter grace period and escalate if not confirmed.',
      });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  if (!activeJourney) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-4">
        <Compass className="h-12 w-12 mx-auto text-slate-400" />
        <h1 className="text-xl font-bold text-slate-900">No Active Safety Session Journey</h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Start a 5-minute check-in from the Dashboard or plan a route to activate server-monitored safety confirmations.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700"
          >
            Go to Safety Dashboard
          </Link>
          <Link
            to="/plan"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white hover:bg-slate-800"
          >
            Plan Route
          </Link>
        </div>
      </div>
    );
  }

  const latestAlert = activeJourney.emergencyAlerts?.[0] || null;
  const originPoint =
    Number.isFinite(activeJourney.originLat) && Number.isFinite(activeJourney.originLng)
      ? { label: activeJourney.originLabel, lat: activeJourney.originLat, lng: activeJourney.originLng }
      : null;
  const destPoint =
    Number.isFinite(activeJourney.destinationLat) && Number.isFinite(activeJourney.destinationLng)
      ? { label: activeJourney.destinationLabel, lat: activeJourney.destinationLat, lng: activeJourney.destinationLng }
      : null;

  return (
    <div className="space-y-5">
      {!isOnline && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-red-600 bg-red-50 p-4 text-sm text-red-900 flex items-center gap-3"
        >
          <WifiOff className="h-6 w-6 text-red-600 shrink-0" />
          <div>
            <strong>Offline Warning:</strong> No internet connection detected. Confirmations cannot reach the backend server while offline—your backend check-in timer is still running.
          </div>
        </div>
      )}

      {activeJourney.status === 'CHECK_IN_PENDING' && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-amber-500 bg-amber-50 p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-7 w-7 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-lg font-extrabold text-amber-950">
                CONFIRMATION OVERDUE — Grace Period Remaining: {formatCountdown(graceCountdownMs)}
              </h2>
              <p className="text-sm text-amber-900">
                Press <strong>I AM SAFE</strong> before the grace countdown reaches 00:00 or the server will automatically dispatch an emergency alert email.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleConfirmSafe}
            disabled={submitting}
            className="shrink-0 rounded-xl bg-emerald-600 px-8 py-4 text-base font-extrabold text-white shadow-md hover:bg-emerald-700"
          >
            I AM SAFE
          </button>
        </div>
      )}

      {activeJourney.status === 'ALERT_TRIGGERED' && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-red-600 bg-red-50 p-5 shadow-md space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertOctagon className="h-7 w-7 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-lg font-extrabold text-red-950">
                  EMERGENCY ALERT TRIGGERED
                </h2>
                <p className="text-sm text-red-900">
                  {latestAlert?.reason || 'Missed safety confirmation or manual SOS triggered.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleConfirmSafe}
              disabled={submitting}
              className="shrink-0 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800"
            >
              I AM SAFE — Resolve Alert
            </button>
          </div>

          {latestAlert?.notifications?.length > 0 && (
            <div className="space-y-2">
              {latestAlert.notifications.map((n) => (
                <div
                  key={n.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-red-200 px-3 py-2 text-xs"
                >
                  <span className="flex items-center gap-2 font-medium text-slate-800">
                    <Mail className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    Alert Recipient: <strong>{n.recipientEmail}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    {n.lastError && (
                      <span className="text-red-700">({n.lastError})</span>
                    )}
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        n.status === 'SENT'
                          ? 'bg-emerald-100 text-emerald-800'
                          : n.status === 'RETRYING'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {n.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <MapView
            origin={originPoint}
            destination={destPoint}
            currentLocation={lastKnownLoc}
            routes={activeJourney.routes || []}
            selectedRouteId={activeJourney.selectedRouteId}
            showHeatmap={false}
            heightClass="h-[430px]"
          />
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Journey Status
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  activeJourney.status === 'ALERT_TRIGGERED'
                    ? 'bg-red-100 text-red-800'
                    : activeJourney.status === 'CHECK_IN_PENDING'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {activeJourney.status.replace(/_/g, ' ')}
              </span>
            </div>

            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 text-xs space-y-1">
              <div>
                <span className="text-slate-500">From:</span>{' '}
                <strong className="text-slate-900">{activeJourney.originLabel}</strong>
              </div>
              <div>
                <span className="text-slate-500">To:</span>{' '}
                <strong className="text-slate-900">{activeJourney.destinationLabel}</strong>
              </div>
              {selectedRoute && (
                <div>
                  <span className="text-slate-500">Route Risk:</span>{' '}
                  <strong className="text-slate-900">{selectedRoute.riskLevel}</strong>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-950 text-white p-3.5">
                <div className="text-slate-300 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {activeJourney.status === 'CHECK_IN_PENDING' ? 'Grace Countdown' : 'Next Check-in'}
                </div>
                <div data-testid="countdown-timer" className="mt-1 text-2xl font-extrabold tracking-tight">
                  {activeJourney.status === 'CHECK_IN_PENDING'
                    ? formatCountdown(graceCountdownMs)
                    : formatCountdown(checkInCountdownMs)}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-100">
                <div className="text-slate-500">Last Confirmed</div>
                <div className="mt-1 text-sm font-bold text-slate-900">
                  {activeJourney.lastCheckInAt
                    ? new Date(activeJourney.lastCheckInAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })
                    : 'Not yet confirmed'}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleConfirmSafe}
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-5 text-lg font-extrabold text-white shadow-md hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-6 w-6" />
                I AM SAFE
              </button>

              <button
                type="button"
                onClick={onOpenSos}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-red-700"
              >
                <ShieldAlert className="h-5 w-5" />
                EMERGENCY SOS
              </button>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleComplete}
                  disabled={submitting}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <SquareCheck className="h-4 w-4 text-emerald-600" />
                  End Journey
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={submitting}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  <XCircle className="h-4 w-4 text-slate-500" />
                  Cancel
                </button>
              </div>
            </div>

            {feedback && (
              <div
                className={`rounded-xl p-3 text-xs font-medium ${
                  feedback.type === 'error'
                    ? 'bg-red-50 text-red-800 border border-red-200'
                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                }`}
              >
                {feedback.text}
              </div>
            )}

            {import.meta.env.DEV && (
              <div className="border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={handleSimulateMissed}
                  className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  [Dev Mode] Simulate Missed Check-in
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 space-y-2">
            <div className="flex items-center justify-between font-bold text-slate-900">
              <span className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-blue-600" />
                Location Status: {locationStatus}
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                GPS: {gpsState.status.toUpperCase()}
              </span>
            </div>
            {lastKnownLoc ? (
              <p>
                Last received: {lastKnownLoc.lat.toFixed(5)}, {lastKnownLoc.lng.toFixed(5)} at{' '}
                {new Date(lastKnownLoc.recordedAt).toLocaleTimeString()}
                {locationStatus === 'STALE' && (
                  <span className="ml-1 font-bold text-amber-700"> (Stale — over 2 min old)</span>
                )}
              </p>
            ) : (
              <p className="text-amber-700">
                Location unavailable: no coordinates received yet. {gpsState.error || ''}
              </p>
            )}
            <p className="flex items-start gap-1.5 text-[11px] text-slate-500">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              Continuous background GPS is not guaranteed in a web browser if the tab is backgrounded or device locked. Backend check-in monitoring runs independently.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
