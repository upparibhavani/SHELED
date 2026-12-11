import { useState } from 'react';
import { BellRing, Clock, Lock, Shield, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/useAuth';

export default function SessionStartPage() {
  const { startSession, health } = useAuth();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  const handleStart = async () => {
    setStarting(true);
    setError('');
    try {
      await startSession();
    } catch (err) {
      setError(err.message || 'Could not start an anonymous safety session.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl border border-slate-200 space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-950 text-white shadow-md">
            <Shield className="h-7 w-7 text-red-500" />
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-600">
            Women&apos;s Travel Safety &amp; Check-in Response
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">SHEILD</h1>
          <p className="text-sm text-slate-600">
            Start an anonymous safety session immediately—no registration, passwords, or Google login required.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-xs text-slate-700">
          <div className="flex items-start gap-2.5">
            <Clock className="h-4 w-4 text-slate-700 shrink-0 mt-0.5" />
            <span>
              <strong>5-Minute Safety Check-ins:</strong> Confirm you are safe every 5 minutes using the prominent <strong>I AM SAFE</strong> button.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <BellRing className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              <strong>60-Second Grace Period &amp; Alert Escalation:</strong> Missed confirmations trigger a server-tracked grace period before emailing the configured safety recipient.
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <Lock className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              <strong>Anonymous JWT Session:</strong> Uses a signed HttpOnly session token for isolation only—anonymous sessions do not verify personal identity.
            </span>
          </div>
        </div>

        {health?.integrations?.emailWarning && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            {health.integrations.emailWarning}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleStart}
          disabled={starting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-3.5 text-sm font-extrabold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
        >
          <ShieldCheck className="h-5 w-5" />
          {starting ? 'Starting Anonymous Session...' : 'Start Safety Session Now'}
        </button>
      </div>
    </div>
  );
}
