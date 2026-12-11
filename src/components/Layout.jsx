import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bell,
  Compass,
  FileWarning,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Navigation,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Safety Dashboard', icon: LayoutDashboard },
  { to: '/plan', label: 'Plan Route', icon: Compass },
  { to: '/journey', label: 'Live Monitor', icon: Navigation },
  { to: '/reports', label: 'Safety Reports', icon: FileWarning },
  { to: '/history', label: 'Journey History', icon: History },
  { to: '/notifications', label: 'Alert Status', icon: Bell },
];

export default function Layout({ children, activeJourney, onOpenSos }) {
  const { session, checkInDefaults, health, terminateSession } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const emailWarning = health?.integrations?.emailWarning;
  const intervalLabel =
    (checkInDefaults?.intervalSeconds || 10) < 60
      ? `${checkInDefaults?.intervalSeconds || 10}s Safety Check-in`
      : `${Math.round((checkInDefaults?.intervalSeconds || 300) / 60)}-Minute Check-in`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-950 text-slate-100 border-r border-slate-800">
        <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <div className="text-lg font-extrabold tracking-wide text-white">SHEILD</div>
            <div className="text-[11px] text-slate-400">{intervalLabel}</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.to === '/journey' && activeJourney && (
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <button
            type="button"
            onClick={onOpenSos}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-red-700"
          >
            <ShieldAlert className="h-4 w-4" />
            Emergency SOS
          </button>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900 p-2.5">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">
                {session?.username || 'Signed-in User'}
              </div>
              <div className="truncate text-[11px] font-mono text-slate-400">
                {session?.id?.slice(0, 12)}…
              </div>
            </div>
            <button
              type="button"
              onClick={terminateSession}
              title="Terminate safety session"
              aria-label="Terminate safety session"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between bg-slate-950 px-4 py-3 text-white shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-600">
            <Shield className="h-4 w-4" />
          </div>
          <span className="font-extrabold tracking-wide">SHEILD</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSos}
            className="flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            SOS
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle menu"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-x-0 top-14 z-30 bg-slate-950 text-white border-b border-slate-800 px-4 py-3 space-y-1 shadow-xl">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                  active ? 'bg-slate-800 text-white' : 'text-slate-300'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              void terminateSession();
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-red-300"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      )}

      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {emailWarning && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-3">
            <span>
              <strong>Alert Email Notice:</strong> {emailWarning}
            </span>
            <Link to="/notifications" className="font-semibold underline whitespace-nowrap">
              Alert Status
            </Link>
          </div>
        )}

        {activeJourney && location.pathname !== '/journey' && (
          <div
            className={`px-4 py-2.5 text-xs font-medium flex flex-wrap items-center justify-between gap-2 border-b ${
              activeJourney.status === 'ALERT_TRIGGERED'
                ? 'bg-red-600 text-white border-red-700'
                : activeJourney.status === 'CHECK_IN_PENDING'
                  ? 'bg-amber-500 text-slate-950 border-amber-600'
                  : 'bg-slate-900 text-slate-100 border-slate-800'
            }`}
          >
            <span>
              Active Journey: <strong>{activeJourney.originLabel}</strong> →{' '}
              <strong>{activeJourney.destinationLabel}</strong> ({activeJourney.status.replace(/_/g, ' ')})
            </span>
            <Link
              to="/journey"
              className="rounded-lg bg-white/20 px-3 py-1 font-bold hover:bg-white/30"
            >
              Open Live Monitor
            </Link>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
