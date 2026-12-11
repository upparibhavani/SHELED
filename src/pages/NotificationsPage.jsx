import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bell, MailCheck, RefreshCw, Send } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState([]);
  const [capturedEmails, setCapturedEmails] = useState([]);
  const [serviceStatus, setServiceStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const loadNotifications = useCallback(async () => {
    try {
      const [notifRes, capRes] = await Promise.allSettled([
        apiRequest('/notifications?limit=30'),
        apiRequest('/notifications/test-captured'),
      ]);
      if (notifRes.status === 'fulfilled') {
        setNotifications(notifRes.value.notifications || []);
        setServiceStatus(notifRes.value.emailServiceStatus || null);
      }
      if (capRes.status === 'fulfilled') {
        setCapturedEmails(capRes.value.emails || []);
      }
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
      if (res.deliveredExternally) {
        setTestResult({
          tone: 'success',
          text: `Real SMTP email accepted for delivery to ${res.notification?.recipientEmail}. Check your inbox (and spam folder).`,
        });
      } else {
        setTestResult({
          tone: 'warning',
          text: `Captured locally ONLY (EMAIL_TEST_MODE=true) — NO real email was sent to ${res.notification?.recipientEmail}'s inbox because SMTP credentials are not configured in .env.`,
        });
      }
    } catch (err) {
      setTestResult({
        tone: 'error',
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
          className={`rounded-2xl border p-4 text-xs space-y-2 ${
            serviceStatus.mode === 'smtp'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            {serviceStatus.mode === 'smtp' ? (
              <MailCheck className="h-4 w-4" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
            Transport Mode: {serviceStatus.mode.toUpperCase()} • Target Recipient:{' '}
            {serviceStatus.recipientEmail || 'NOT SET (SAFETY_ALERT_EMAIL)'}
          </div>
          {serviceStatus.warning && <p>{serviceStatus.warning}</p>}
          {serviceStatus.mode !== 'smtp' && (
            <div className="rounded-xl bg-white/80 border border-amber-200 p-3 text-[11px] font-mono text-slate-800">
              To send real Gmail alerts, set in .env and restart backend:<br />
              SMTP_HOST=smtp.gmail.com | SMTP_PORT=465 | SMTP_SECURE=true | SMTP_USER=&lt;sender-gmail&gt; | SMTP_PASS=&lt;16-char-app-password&gt; | EMAIL_TEST_MODE=false
            </div>
          )}
        </div>
      )}

      {testResult && (
        <div
          className={`rounded-xl border p-3 text-xs font-semibold ${
            testResult.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : testResult.tone === 'warning'
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {testResult.text}
        </div>
      )}

      {serviceStatus?.mode === 'test-capture' && capturedEmails.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            Local Test-Capture Preview ({capturedEmails.length})
          </h2>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {capturedEmails.slice().reverse().map((mail, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <div className="font-bold text-slate-900">{mail.subject}</div>
                <div className="text-slate-600">To: {mail.to} • Captured: {new Date(mail.capturedAt).toLocaleString()}</div>
                <pre className="whitespace-pre-wrap text-[11px] text-slate-700 bg-white p-2 rounded border border-slate-100 mt-1">
                  {mail.text}
                </pre>
              </div>
            ))}
          </div>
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
