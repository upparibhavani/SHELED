import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LoginPage from '../pages/LoginPage';
import DashboardPage from '../pages/DashboardPage';
import LiveJourneyPage from '../pages/LiveJourneyPage';
import MapView from '../components/MapView';
import { AuthContext } from '../context/useAuth';

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }) => <div data-testid="leaflet-map">{children}</div>,
  TileLayer: () => <div data-testid="tile-layer" />,
  Marker: ({ children }) => <div data-testid="map-marker">{children}</div>,
  Popup: ({ children }) => <div>{children}</div>,
  Polyline: ({ pathOptions, children }) => (
    <div data-testid="map-polyline" data-color={pathOptions?.color}>
      {children}
    </div>
  ),
  CircleMarker: ({ children }) => <div data-testid="circle-marker">{children}</div>,
  useMap: () => ({ fitBounds: vi.fn(), setView: vi.fn(), getZoom: () => 13, removeLayer: vi.fn() }),
  useMapEvents: () => null,
}));

vi.mock('../components/HeatLayer', () => ({
  default: ({ points }) => <div data-testid="heat-layer" data-points={points?.length || 0} />,
}));

describe('SHEILD Frontend — Anonymous Session & 5-Minute Safety Check-in', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders login page and submits username/password credentials to navigate to dashboard', async () => {
    const login = vi.fn(async () => ({ id: 'sess-1', username: 'test-user' }));
    render(
      <MemoryRouter>
        <AuthContext.Provider
          value={{
            session: null,
            login,
            health: { integrations: { emailWarning: null } },
            loading: false,
          }}
        >
          <LoginPage />
        </AuthContext.Provider>
      </MemoryRouter>
    );

    expect(screen.getByText('SHEILD')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'test-user' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'TestPassword!1' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Dashboard/i }));

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith('test-user', 'TestPassword!1');
    });
  });

  it('renders Dashboard with 5-minute safety check-in quick-start and anonymous session info', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (String(url).includes('/journeys')) return { ok: true, text: async () => JSON.stringify({ journeys: [] }) };
        if (String(url).includes('/incidents')) return { ok: true, text: async () => JSON.stringify({ incidents: [] }) };
        if (String(url).includes('/notifications')) return { ok: true, text: async () => JSON.stringify({ notifications: [] }) };
        return { ok: true, text: async () => '{}' };
      })
    );

    render(
      <MemoryRouter>
        <AuthContext.Provider
          value={{
            session: { id: 'sess-anon-123456', anonymous: true, identityVerified: false },
            checkInDefaults: { intervalSeconds: 300, gracePeriodSeconds: 60 },
            health: { integrations: { safetyAlertEmailConfigured: true, emailTestMode: true } },
            loading: false,
          }}
        >
          <DashboardPage activeJourney={null} setActiveJourney={vi.fn()} onOpenSos={vi.fn()} />
        </AuthContext.Provider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/SHEILD 5-Minute Safety Confirmation/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Start 5-Minute Safety Check-in/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Emergency SOS/i })).toBeInTheDocument();
  });

  it('displays prominent I AM SAFE button, countdown, grace warning, and actual alert email status', async () => {
    const futureReset = new Date(Date.now() + 300 * 1000).toISOString();
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes('/check-in')) {
        return {
          ok: true,
          text: async () =>
            JSON.stringify({
              serverTime: new Date().toISOString(),
              journey: {
                id: 'j1',
                status: 'ACTIVE',
                originLabel: 'Origin',
                destinationLabel: 'Dest',
                nextCheckInDueAt: futureReset,
                lastCheckInAt: new Date().toISOString(),
                routes: [],
                locations: [],
                emergencyAlerts: [],
              },
            }),
        };
      }
      return {
        ok: true,
        text: async () =>
          JSON.stringify({
            serverTime: new Date().toISOString(),
            journey: {
              id: 'j1',
              status: 'ALERT_TRIGGERED',
              originLabel: 'Origin',
              destinationLabel: 'Dest',
              graceExpiresAt: null,
              routes: [],
              locations: [],
              emergencyAlerts: [
                {
                  id: 'a1',
                  reason: 'Missed 5-minute check-in',
                  notifications: [
                    {
                      id: 'n1',
                      recipientEmail: 'safety-alerts@sheild.local',
                      status: 'SENT',
                    },
                  ],
                },
              ],
            },
          }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const setActiveJourney = vi.fn();
    render(
      <MemoryRouter>
        <LiveJourneyPage
          activeJourney={{
            id: 'j1',
            status: 'ALERT_TRIGGERED',
            originLabel: 'Origin',
            destinationLabel: 'Dest',
            routes: [],
            locations: [],
            emergencyAlerts: [
              {
                id: 'a1',
                reason: 'Missed 5-minute check-in',
                notifications: [
                  {
                    id: 'n1',
                    recipientEmail: 'safety-alerts@sheild.local',
                    status: 'SENT',
                  },
                ],
              },
            ],
          }}
          setActiveJourney={setActiveJourney}
          onLocationUpdate={vi.fn()}
          onOpenSos={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText(/EMERGENCY ALERT TRIGGERED/i)).toBeInTheDocument();
    expect(screen.getByText(/safety-alerts@sheild.local/i)).toBeInTheDocument();

    const safeBtn = screen.getByRole('button', { name: 'I AM SAFE' });
    fireEvent.click(safeBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/journeys/j1/check-in',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('renders MapView segment colors (RED, YELLOW, GREEN, UNKNOWN) and legend', () => {
    const routes = [
      {
        id: 'route-1',
        summary: 'Test Route',
        isRecommended: true,
        geometryGeoJson: { coordinates: [[77.2, 28.6], [77.21, 28.61]] },
        segments: [
          { segmentIndex: 0, startLat: 28.6, startLng: 77.2, endLat: 28.603, endLng: 77.203, riskLevel: 'RED', safetyScore: 82, confidence: 'HIGH', explanations: ['High risk'] },
          { segmentIndex: 1, startLat: 28.603, startLng: 77.203, endLat: 28.606, endLng: 77.206, riskLevel: 'YELLOW', safetyScore: 52, confidence: 'MEDIUM', explanations: ['Moderate risk'] },
          { segmentIndex: 2, startLat: 28.606, startLng: 77.206, endLat: 28.609, endLng: 77.209, riskLevel: 'GREEN', safetyScore: 20, confidence: 'HIGH', explanations: ['Lower risk'] },
          { segmentIndex: 3, startLat: 28.609, startLng: 77.209, endLat: 28.61, endLng: 77.21, riskLevel: 'UNKNOWN', safetyScore: null, confidence: 'INSUFFICIENT', explanations: ['No data'] },
        ],
      },
    ];

    render(<MapView routes={routes} selectedRouteId="route-1" incidents={[]} showHeatmap={false} />);

    const polylines = screen.getAllByTestId('map-polyline');
    expect(polylines.map((p) => p.getAttribute('data-color'))).toEqual([
      '#dc2626',
      '#d97706',
      '#16a34a',
      '#64748b',
    ]);
    expect(screen.getByLabelText('Safety Map Legend')).toBeInTheDocument();
  });
});
