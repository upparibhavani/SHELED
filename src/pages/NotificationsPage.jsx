import { useCallback, useEffect, useState } from 'react';
import { Bell, MailCheck, RefreshCw, Send } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [serviceStatus, setServiceStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiRequest('/notifications?limit=30');
      setNotifications(res.notifications || []);
      setServiceStatus(res.emailServiceStatus || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await loadNotifications();
    })();
  }, [loadNotifications]);

  const handleTestEmail = async () => {
    setSendingTest(true);
    setTestResult(null);
    try {
      const res = await apiRequest('/notifications/test-email', { method: 'POST' });
      setTestResult({
        ok: res.ok,
        text: `Test email SENT (${res.serviceStatus?.mode}) to ${res.notification?.recipientEmail}.`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        text: err.message || 'Test email delivery failed.',
      });
    } finally {
      setSendingTest(false);
      await loadNotifications();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <Bell className="h-6 w-6 text-slate-700" />
            Alert Email Status &amp; Delivery Log
          </h1>
          <p className="text-sm text-slate-600">
            Audit trail of emergency emails sent to the configured SAFETY_ALERT_EMAIL recipient.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadNotifications}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleTestEmail}
            disabled={sendingTest}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {sendingTest ? 'Sending...' : 'Send Test Email'}
          </button>
        </div>
      </div>

      {serviceStatus && (
        <div
          className={`rounded-2xl border p-4 text-xs space-y-1 ${
            serviceStatus.mode === 'smtp'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            <MailCheck className="h-4 w-4" />
            Transport Mode: {serviceStatus.mode.toUpperCase()} • Target Recipient:{' '}
            {serviceStatus.recipientEmail || 'NOT SET (SAFETY_ALERT_EMAIL)'}
          </div>
          {serviceStatus.warning && <p>{serviceStatus.warning}</p>}
        </div>
      )}

      {testResult && (
        <div
          className={`rounded-xl border p-3 text-xs font-semibold ${
            testResult.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {testResult.text}
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        {loading ? (
          <p className="text-sm text-slate-500">Loading notification log...</p>
        ) : notifications.length === 0 ? (
          <p className="text-sm text-slate-500">No notification records found for this session.</p>
        ) : (
          <ul className="space-y-3">
            {notifications.map((n) => (
              <li
                key={n.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900 text-sm">{n.subject}</span>
                    <div className="text-slate-600 mt-0.5">
                      Recipient: <strong>{n.recipientEmail}</strong>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 font-bold ${
                      n.status === 'SENT'
                        ? 'bg-emerald-100 text-emerald-800'
                        : n.status === 'RETRYING'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {n.status}
                  </span>
                </div>

                {n.lastError && (
                  <div className="rounded-lg bg-red-50 border border-red-200 p-2 text-red-800">
                    Last Error: {n.lastError}
                  </div>
                )}

                <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                  <span>Attempts: {n.attempts?.length || n.retryCount}</span>
                  <span>Created: {new Date(n.createdAt).toLocaleString()}</span>
                  {n.sentAt && <span>Sent: {new Date(n.sentAt).toLocaleString()}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
