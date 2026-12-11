import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Mail, PhoneCall, ShieldAlert, X } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function SosModal({ isOpen, onClose, activeJourney, currentLocation, onAlertTriggered }) {
  if (!isOpen) return null;
  return (
    <SosModalContent
      onClose={onClose}
      activeJourney={activeJourney}
      currentLocation={currentLocation}
      onAlertTriggered={onAlertTriggered}
    />
  );
}

function SosModalContent({ onClose, activeJourney, currentLocation, onAlertTriggered }) {
  const [holdProgress, setHoldProgress] = useState(0);
  const [triggering, setTriggering] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const triggerSosNow = async () => {
    if (triggering) return;
    setTriggering(true);
    setError('');
    try {
      if (activeJourney) {
        const res = await apiRequest(`/journeys/${activeJourney.id}/sos`, {
          method: 'POST',
          body: {
            ...(currentLocation ? { lat: currentLocation.lat, lng: currentLocation.lng } : {}),
            ...(note.trim() ? { note: note.trim() } : {}),
          },
        });
        setResult(res);
        if (onAlertTriggered) onAlertTriggered(res.journey);
      } else {
        setError(
          'No active journey is running. Use the direct 112 call button below or start a safety check-in journey to dispatch SOS email alerts.'
        );
      }
    } catch (err) {
      setError(err.message || 'Failed to dispatch SOS alert.');
    } finally {
      setTriggering(false);
      setHoldProgress(0);
    }
  };

  const startHold = () => {
    if (triggering || result) return;
    setHoldProgress(10);
    const start = Date.now();
    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, Math.round((elapsed / 1000) * 100));
      setHoldProgress(pct);
      if (pct >= 100) {
        clearInterval(timerRef.current);
        timerRef.current = null;
        void triggerSosNow();
      }
    }, 50);
  };

  const cancelHold = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (!triggering) setHoldProgress(0);
  };

  const notifStatus = result?.notification?.status || 'UNKNOWN';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-600 text-white">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div>
              <h2 id="sos-modal-title" className="text-lg font-bold text-slate-900">
                Emergency SOS Response
              </h2>
              <p className="text-xs text-slate-500">
                Immediate alert escalation &amp; emergency helpline access
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close SOS modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {error}
            </div>
          )}

          {result ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex items-center gap-2 font-semibold text-red-700">
                <AlertTriangle className="h-5 w-5" />
                <span>SOS Emergency Alert Recorded ({result.alert?.status})</span>
              </div>

              <div className="space-y-2 text-xs text-slate-700">
                <div className="flex items-center justify-between rounded-lg bg-white p-2.5 border border-slate-200">
                  <span className="flex items-center gap-2 font-medium">
                    <Mail className="h-4 w-4 text-slate-500" />
                    Alert Recipient ({result.notification?.recipientEmail})
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-bold ${
                      notifStatus === 'SENT'
                        ? 'bg-emerald-100 text-emerald-800'
                        : notifStatus === 'RETRYING'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {notifStatus}
                  </span>
                </div>

                {result.notification?.lastError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-800">
                    Delivery Error: {result.notification.lastError}
                  </div>
                )}

                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                  <strong>Official Emergency Services:</strong> No automated police dispatch API is connected.
                  Use <strong>Call 112</strong> below to place a call directly from your device.
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 border border-slate-200">
                {currentLocation ? (
                  <p>
                    <strong className="text-slate-900">Last Known Coordinates:</strong>{' '}
                    {currentLocation.lat.toFixed(5)}, {currentLocation.lng.toFixed(5)}
                  </p>
                ) : (
                  <p className="text-amber-700">
                    GPS coordinates are unavailable; the alert email will state that location could not be obtained.
                  </p>
                )}
              </div>

              {activeJourney && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Optional Emergency Note
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g., Feeling unsafe near transit stop"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-red-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  onMouseDown={startHold}
                  onMouseUp={cancelHold}
                  onMouseLeave={cancelHold}
                  onTouchStart={startHold}
                  onTouchEnd={cancelHold}
                  disabled={triggering || !activeJourney}
                  className="relative w-full overflow-hidden rounded-xl bg-red-600 px-4 py-3.5 text-center font-bold text-white shadow-sm hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span
                    className="absolute inset-y-0 left-0 bg-red-800/60 transition-all"
                    style={{ width: `${holdProgress}%` }}
                  />
                  <span className="relative z-10">
                    {triggering
                      ? 'Dispatching SOS Email Alert...'
                      : activeJourney
                        ? 'Press & Hold 1s to Send SOS Email Alert'
                        : 'Start a Journey to Enable Automated SOS Email'}
                  </span>
                </button>

                {activeJourney && (
                  <button
                    type="button"
                    onClick={triggerSosNow}
                    disabled={triggering}
                    className="w-full rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-100"
                  >
                    Trigger SOS Immediately (Single Tap)
                  </button>
                )}
              </div>
            </>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-2 border-t border-slate-100">
            <a
              href="tel:112"
              className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800"
            >
              <PhoneCall className="h-4 w-4" />
              Call 112 (India Emergency)
            </a>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
