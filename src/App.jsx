import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/useAuth';
import { apiRequest } from './api/client';
import Layout from './components/Layout';
import SosModal from './components/SosModal';
import SessionStartPage from './pages/SessionStartPage';
import DashboardPage from './pages/DashboardPage';
import PlanJourneyPage from './pages/PlanJourneyPage';
import LiveJourneyPage from './pages/LiveJourneyPage';
import ReportsPage from './pages/ReportsPage';
import HistoryPage from './pages/HistoryPage';
import NotificationsPage from './pages/NotificationsPage';

function AppRoutes() {
  const { session, loading } = useAuth();
  const [activeJourney, setActiveJourney] = useState(null);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [sosOpen, setSosOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function syncActive() {
      if (!session) {
        if (active) setActiveJourney(null);
        return;
      }
      try {
        const res = await apiRequest('/journeys/active');
        if (active) setActiveJourney(res.journey || null);
      } catch {
        // ignore if offline or unauthenticated
      }
    }
    void syncActive();
    return () => {
      active = false;
    };
  }, [session]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center text-sm font-semibold">
        Initializing SHEILD Safety Platform...
      </div>
    );
  }

  if (!session) {
    return (
      <Routes>
        <Route path="/" element={<SessionStartPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  return (
    <>
      <Layout activeJourney={activeJourney} onOpenSos={() => setSosOpen(true)}>
        <Routes>
          <Route
            path="/dashboard"
            element={
              <DashboardPage
                activeJourney={activeJourney}
                setActiveJourney={setActiveJourney}
                onOpenSos={() => setSosOpen(true)}
              />
            }
          />
          <Route
            path="/plan"
            element={<PlanJourneyPage onJourneyStarted={(j) => setActiveJourney(j)} />}
          />
          <Route
            path="/journey"
            element={
              <LiveJourneyPage
                activeJourney={activeJourney}
                setActiveJourney={setActiveJourney}
                onLocationUpdate={setCurrentLocation}
                onOpenSos={() => setSosOpen(true)}
              />
            }
          />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Layout>

      <SosModal
        isOpen={sosOpen}
        onClose={() => setSosOpen(false)}
        activeJourney={activeJourney}
        currentLocation={currentLocation || activeJourney?.locations?.[0] || null}
        onAlertTriggered={(updatedJourney) => setActiveJourney(updatedJourney)}
      />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
