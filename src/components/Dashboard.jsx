import React, { useEffect, useState } from 'react';
import MapView from './MapView';
import ReportForm from './ReportForm';

const STORAGE_KEY = 'sheield_reports_v1';

export default function Dashboard({ user, onLogout }) {
  const [reports, setReports] = useState([]);
  const [activeView, setActiveView] = useState('overview');
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [selectedStartLocation, setSelectedStartLocation] = useState(null);
  const [selectedEndLocation, setSelectedEndLocation] = useState(null);
  const [selectMode, setSelectMode] = useState(null);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [reportFilter, setReportFilter] = useState('All');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [selectedPatterns, setSelectedPatterns] = useState(['Walking alone', 'Late-night commute']);
  const [autoCheckEnabled, setAutoCheckEnabled] = useState(false);
  const [sensorStatus, setSensorStatus] = useState('Unknown');
  const [lastSafetyMessage, setLastSafetyMessage] = useState('No safety checks yet.');
  const [nextSafetyCheck, setNextSafetyCheck] = useState(null);
  const [showSosModal, setShowSosModal] = useState(false);
  const [sosLocationNote, setSosLocationNote] = useState('Fetching your location...');
  const [sosLocation, setSosLocation] = useState(null);
  const [sosInProgress, setSosInProgress] = useState(false);

  const reportTypes = ['All', 'Harassment', 'Stalking', 'Poor lighting', 'Suspicious activity', 'Other'];
  const sosPhone = '112';
  const sosEmail = 'help@sheield.app';
  const navigationItems = [
    { key: 'overview', label: 'Overview' },
    { key: 'map', label: 'Map View' },
    { key: 'reports', label: 'Reports' },
    { key: 'safety', label: 'Safety' },
  ];
  const filteredReports = reportFilter === 'All' ? reports : reports.filter((r) => r.type === reportFilter);

  const reportCounts = reports.reduce(
    (acc, r) => {
      acc.total += 1;
      if (r.intensity >= 0.8) acc.highRisk += 1;
      else if (r.intensity >= 0.6) acc.moderateRisk += 1;
      else acc.lowRisk += 1;
      acc.types[r.type] = (acc.types[r.type] || 0) + 1;
      return acc;
    },
    { total: 0, highRisk: 0, moderateRisk: 0, lowRisk: 0, types: {} }
  );

  const mostRecentReport = reports
    .slice()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null;

  const CHECK_INTERVAL_MS = 15 * 60 * 1000;
  const safetyPatterns = ['Walking alone', 'Late-night commute', 'Unknown route'];

  useEffect(() => {
    try {
      const raw = localStorage.getItem('sheield_safety_settings_v1');
      if (raw) {
        const saved = JSON.parse(raw);
        setGuardianPhone(saved.guardianPhone || '');
        setGuardianEmail(saved.guardianEmail || '');
        setSelectedPatterns(saved.selectedPatterns || ['Walking alone', 'Late-night commute']);
        setAutoCheckEnabled(saved.autoCheckEnabled || false);
      }
    } catch (e) {
      console.warn('Failed to load safety settings', e);
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        'sheield_safety_settings_v1',
        JSON.stringify({ guardianPhone, guardianEmail, selectedPatterns, autoCheckEnabled })
      );
    } catch (e) {
      console.warn('Failed to save safety settings', e);
    }
  }, [guardianPhone, guardianEmail, selectedPatterns, autoCheckEnabled]);

  const runSafetyCheck = (isAuto = false) => {
    const patternRisk = selectedPatterns.length * 0.1;
    const sensorTriggered = Math.random() < 0.2;
    const threshold = 0.3 + patternRisk;
    const safe = Math.random() > threshold && !sensorTriggered;
    const status = safe ? 'Safe' : sensorTriggered ? 'Alert' : 'Attention needed';
    const now = new Date();
    const message = safe
      ? `Status OK at ${now.toLocaleTimeString()}`
      : `Status ALERT at ${now.toLocaleTimeString()}. Please check in immediately.`;

    setSensorStatus(status);
    setLastSafetyMessage(`${isAuto ? 'Auto-check' : 'Manual check'}: ${message}`);
    setNextSafetyCheck(new Date(now.getTime() + CHECK_INTERVAL_MS).toLocaleTimeString());

    if (guardianPhone || guardianEmail) {
      // simulate notification preparation for the guardian
      console.log('Guardian notification prepared:', {
        status,
        phone: guardianPhone,
        email: guardianEmail,
        message,
      });
    }

    return { status, message };
  };

  useEffect(() => {
    if (!autoCheckEnabled) {
      setNextSafetyCheck(null);
      return undefined;
    }

    const initial = runSafetyCheck(true);
    setSosLocationNote(`Safety check scheduled every 15 min. Last status: ${initial.status}`);
    const timer = setInterval(() => {
      const result = runSafetyCheck(true);
      setSosLocationNote(`Auto safety check complete. Status: ${result.status}`);
    }, CHECK_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [autoCheckEnabled, selectedPatterns, guardianPhone, guardianEmail]);

  const reportTrend = (() => {
    const today = new Date();
    const counts = Array(7).fill(0);
    reports.forEach((r) => {
      const created = new Date(r.createdAt);
      const diffDays = Math.floor((today - created) / (1000 * 60 * 60 * 24));
      if (diffDays >= 0 && diffDays < 7) {
        counts[6 - diffDays] += 1;
      }
    });
    return counts.map((count, index) => ({
      label: index === 6 ? 'Today' : `${6 - index}d ago`,
      value: count,
    }));
  })();

  const maxTrend = Math.max(...reportTrend.map((item) => item.value), 1);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setReports(JSON.parse(raw));
    } catch (e) {
      console.warn('Failed to load reports', e);
    }
  }, []);

  // Seed demo reports so the heatmap is visible on first load
  useEffect(() => {
    if (reports.length === 0) {
      const seed = [
        { id: 1, type: 'Harassment', description: 'Demo', lat: 17.385, lng: 78.486, startLat: 17.3848, startLng: 78.4858, endLat: 17.3856, endLng: 78.4868, intensity: 1.0, createdAt: new Date().toISOString() },
        { id: 2, type: 'Suspicious activity', description: 'Demo', lat: 17.386, lng: 78.485, startLat: 17.3862, startLng: 78.4845, endLat: 17.3855, endLng: 78.4855, intensity: 0.85, createdAt: new Date().toISOString() },
        { id: 3, type: 'Poor lighting', description: 'Demo', lat: 17.3845, lng: 78.487, startLat: 17.384, startLng: 78.4865, endLat: 17.3849, endLng: 78.4875, intensity: 0.7, createdAt: new Date().toISOString() },
        { id: 4, type: 'Harassment', description: 'Demo', lat: 17.3852, lng: 78.4865, startLat: 17.3851, startLng: 78.486, endLat: 17.3857, endLng: 78.487, intensity: 1.0, createdAt: new Date().toISOString() },
      ];
      setReports(seed);
    }
  }, [reports.length]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
    } catch (e) {
      console.warn('Failed to save reports', e);
    }
  }, [reports]);

  const handleAdd = (report) => {
    setReports((s) => [report, ...s]);
    setSelectedLocation(null);
    setSelectedStartLocation(null);
    setSelectedEndLocation(null);
    setSelectMode(null);
  };

  const handleDelete = (id) => setReports((s) => s.filter((r) => r.id !== id));

  const handleMapClick = (latlng) => {
    if (selectMode === 'location') {
      setSelectedLocation(latlng);
      setSelectMode(null);
    } else if (selectMode === 'start') {
      setSelectedStartLocation(latlng);
      setSelectMode(null);
    } else if (selectMode === 'end') {
      setSelectedEndLocation(latlng);
      setSelectMode(null);
    }
  };

  const openSosModal = () => {
    setShowSosModal(true);
    setSosInProgress(true);
    setSosLocationNote('Fetching your location...');
    setSosLocation(null);
    if (!navigator.geolocation) {
      setSosInProgress(false);
      setSosLocationNote('Geolocation is not supported by this browser.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const location = `${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)}`;
        setSosLocation(location);
        setSosLocationNote(`Current location: ${location}`);
        setSosInProgress(false);
      },
      (error) => {
        setSosInProgress(false);
        setSosLocationNote(`Unable to fetch location: ${error.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const closeSosModal = () => setShowSosModal(false);

  const sendSosCall = () => {
    window.location.href = `tel:${sosPhone}`;
  };

  const sendSosEmail = () => {
    const subject = encodeURIComponent('Emergency SOS from SHEILD');
    const body = encodeURIComponent(`I need help. My location is: ${sosLocation || 'Unknown'}`);
    window.location.href = `mailto:${sosEmail}?subject=${subject}&body=${body}`;
  };

  return (
    <div className="dashboard-shell">
      <header className="dashboard-header">
        <div>
          <h2>Welcome, {user.email}</h2>
          <p className="dashboard-subtitle">SHEILD — AI-Powered Women's Safety Dashboard</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button onClick={onLogout} style={{ padding: '8px 12px', borderRadius: 8, cursor: 'pointer' }}>Logout</button>
        </div>
      </header>

      <div className="welcome-banner">
        <div>
          <h3>Live safety overview</h3>
          <p>Track reports, review trends, and respond quickly from one place.</p>
        </div>
        <div className="status-pill">Live • {sensorStatus}</div>
      </div>

      <nav className="dashboard-nav" aria-label="Dashboard navigation">
        {navigationItems.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`nav-pill ${activeView === item.key ? 'active' : ''}`}
            onClick={() => setActiveView(item.key)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {activeView === 'overview' ? (
        <>
          <section style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 16, marginBottom: 18 }}>
            <div style={{ borderRadius: 16, background: '#fff', padding: 18, boxShadow: '0 8px 30px rgba(2,6,23,0.06)' }}>
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>Total reports</div>
              <div style={{ fontSize: 28, fontWeight: 700, color: '#111827' }}>{reportCounts.total}</div>
            </div>
            <div style={{ borderRadius: 16, background: '#fff', padding: 18, boxShadow: '0 8px 30px rgba(2,6,23,0.06)' }}>
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>High-risk reports</div>
              <div style={{ fontSize: 28, fontWeight: 700, color: '#dc2626' }}>{reportCounts.highRisk}</div>
            </div>
            <div style={{ borderRadius: 16, background: '#fff', padding: 18, boxShadow: '0 8px 30px rgba(2,6,23,0.06)' }}>
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>Moderate-risk reports</div>
              <div style={{ fontSize: 28, fontWeight: 700, color: '#ca8a04' }}>{reportCounts.moderateRisk}</div>
            </div>
            <div style={{ borderRadius: 16, background: '#fff', padding: 18, boxShadow: '0 8px 30px rgba(2,6,23,0.06)' }}>
              <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>Low-risk reports</div>
              <div style={{ fontSize: 28, fontWeight: 700, color: '#15803d' }}>{reportCounts.lowRisk}</div>
            </div>
          </section>

          <main style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 18 }}>
            <section style={{ minHeight: 420, borderRadius: 12, background: '#fff', padding: 12, boxShadow: '0 8px 30px rgba(2,6,23,0.06)' }}>
              <div style={{ height: 320, borderRadius: 8, overflow: 'hidden' }}>
                <MapView
                  center={[17.385044, 78.486671]}
                  zoom={13}
                  reports={filteredReports}
                  selectedLocation={selectedLocation}
                  selectedStartLocation={selectedStartLocation}
                  selectedEndLocation={selectedEndLocation}
                  onMapClick={handleMapClick}
                  showHeatmap={showHeatmap}
                />
              </div>
              <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                <div style={{ padding: 12, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>Report trend (last 7 days)</div>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {reportTrend.map((point) => (
                      <div key={point.label} style={{ display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', gap: 12 }}>
                        <div style={{ fontSize: 12, color: '#475569' }}>{point.label}</div>
                        <div style={{ width: '100%', height: 10, background: '#e2e8f0', borderRadius: 9999, overflow: 'hidden' }}>
                          <div style={{ width: `${(point.value / maxTrend) * 100}%`, height: '100%', background: '#7c3aed' }} />
                        </div>
                        <div style={{ fontSize: 12, color: '#334155', minWidth: 24, textAlign: 'right' }}>{point.value}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                    <div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>Active filter</div>
                      <div style={{ fontWeight: 700 }}>{reportFilter}</div>
                    </div>
                    <div style={{ color: '#334155' }}>{filteredReports.length}</div>
                  </div>
                  <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 12, color: '#64748b' }}>Most recent incident</div>
                    {mostRecentReport ? (
                      <div>
                        <div style={{ fontWeight: 700 }}>{mostRecentReport.type}</div>
                        <div style={{ color: '#475569', fontSize: 13, marginTop: 4 }}>{mostRecentReport.description || 'No description provided'}</div>
                        <div style={{ color: '#64748b', fontSize: 12, marginTop: 6 }}>{new Date(mostRecentReport.createdAt).toLocaleString()}</div>
                      </div>
                    ) : (
                      <div style={{ color: '#475569', fontSize: 13 }}>No reports yet.</div>
                    )}
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 10, borderRadius: 10, background: '#f8fafc' }}>
                    <div style={{ width: 12, height: 12, borderRadius: 9999, background: '#22c55e' }} />
                    <span style={{ fontSize: 13, color: '#334155' }}>Low risk</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 10, borderRadius: 10, background: '#f8fafc' }}>
                    <div style={{ width: 12, height: 12, borderRadius: 9999, background: '#fde047' }} />
                    <span style={{ fontSize: 13, color: '#334155' }}>Moderate risk</span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 10, borderRadius: 10, background: '#f8fafc' }}>
                    <div style={{ width: 12, height: 12, borderRadius: 9999, background: '#ef4444' }} />
                    <span style={{ fontSize: 13, color: '#334155' }}>High risk</span>
                  </div>
                </div>
              </div>
            </section>

            <aside style={{ borderRadius: 12, padding: 12, background: '#fff', boxShadow: '0 8px 30px rgba(2,6,23,0.06)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <div>
                  <h3 style={{ marginTop: 0, marginBottom: 4 }}>Add Community Report</h3>
                  <div style={{ fontSize: 12, color: '#64748b' }}>Filter the map and markers by report type.</div>
                </div>
                <select value={reportFilter} onChange={(e) => setReportFilter(e.target.value)} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}>
                  {reportTypes.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
                <button type="button" onClick={() => setSelectMode('location')} style={{ padding: '10px', borderRadius: 8, background: selectMode === 'location' ? '#2563eb' : '#94a3b8', color: '#fff' }}>
                  Select report location on map
                </button>
                <button type="button" onClick={() => setSelectMode('start')} style={{ padding: '10px', borderRadius: 8, background: selectMode === 'start' ? '#2563eb' : '#94a3b8', color: '#fff' }}>
                  Select start location on map
                </button>
                <button type="button" onClick={() => setSelectMode('end')} style={{ padding: '10px', borderRadius: 8, background: selectMode === 'end' ? '#2563eb' : '#94a3b8', color: '#fff' }}>
                  Select end location on map
                </button>
                <button type="button" onClick={() => setShowHeatmap((visible) => !visible)} style={{ padding: '10px', borderRadius: 8, background: showHeatmap ? '#10b981' : '#94a3b8', color: '#fff' }}>
                  {showHeatmap ? 'Hide heatmap' : 'Show heatmap'}
                </button>
                {(selectedLocation || selectedStartLocation || selectedEndLocation) && (
                  <button type="button" onClick={() => {
                    setSelectedLocation(null);
                    setSelectedStartLocation(null);
                    setSelectedEndLocation(null);
                    setSelectMode(null);
                  }} style={{ padding: '10px', borderRadius: 8, background: '#ef4444', color: '#fff' }}>
                    Clear selected points
                  </button>
                )}
                {selectMode && (
                  <div style={{ color: '#475569', fontSize: 13 }}>
                    Click on the map to choose the {selectMode === 'location' ? 'report location' : selectMode === 'start' ? 'start point' : 'end point'}.
                  </div>
                )}
              </div>
              <div style={{ borderRadius: 12, padding: 12, background: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: 12 }}>
                <div style={{ fontSize: 12, color: '#475569', marginBottom: 8 }}>Guardian contact</div>
                <input value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} placeholder="Guardian phone" style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid #cbd5e1', marginBottom: 8 }} />
                <input value={guardianEmail} onChange={(e) => setGuardianEmail(e.target.value)} placeholder="Guardian email" style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid #cbd5e1' }} />
              </div>
              <div style={{ borderRadius: 12, padding: 12, background: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: 12 }}>
                <div style={{ fontSize: 12, color: '#475569', marginBottom: 8 }}>Safety patterns</div>
                {['Walking alone', 'Late-night commute', 'Unknown route'].map((pattern) => (
                  <label key={pattern} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#334155' }}>
                    <input type="checkbox" checked={selectedPatterns.includes(pattern)} onChange={(e) => {
                      if (e.target.checked) setSelectedPatterns((prev) => [...prev, pattern]);
                      else setSelectedPatterns((prev) => prev.filter((item) => item !== pattern));
                    }} />
                    {pattern}
                  </label>
                ))}
              </div>
              <div style={{ borderRadius: 12, padding: 12, background: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <div>
                    <div style={{ fontSize: 12, color: '#475569' }}>Auto safety checks</div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>Send guardian updates every 15 minutes</div>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <input type="checkbox" checked={autoCheckEnabled} onChange={(e) => setAutoCheckEnabled(e.target.checked)} />
                    <span style={{ fontSize: 13, color: '#334155' }}>On</span>
                  </label>
                </div>
                <div style={{ fontSize: 13, color: '#334155' }}>Status: {sensorStatus}</div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 6 }}>{lastSafetyMessage}</div>
                {nextSafetyCheck && <div style={{ fontSize: 12, color: '#64748b', marginTop: 6 }}>Next check: {nextSafetyCheck}</div>}
                <button type="button" onClick={() => runSafetyCheck(false)} style={{ marginTop: 10, width: '100%', padding: '10px', borderRadius: 8, background: '#7c3aed', color: '#fff', border: 'none', cursor: 'pointer' }}>
                  Run manual safety check
                </button>
              </div>
              <ReportForm
                onAdd={handleAdd}
                defaultLat={17.385044}
                defaultLng={78.486671}
                selectedLocation={selectedLocation}
                selectedStartLocation={selectedStartLocation}
                selectedEndLocation={selectedEndLocation}
                onLocationChange={setSelectedLocation}
                onStartLocationChange={setSelectedStartLocation}
                onEndLocationChange={setSelectedEndLocation}
              />

              <div style={{ marginTop: 16 }}>
                <h4>Reports ({filteredReports.length})</h4>
                {reportFilter !== 'All' && (
                  <div style={{ fontSize: 12, color: '#475569', marginBottom: 8 }}>Showing only {reportFilter} reports</div>
                )}
                <ul style={{ maxHeight: 220, overflow: 'auto', paddingLeft: 16 }}>
                  {reports.map((r) => (
                    <li key={r.id} style={{ marginBottom: 8 }}>
                      <strong>{r.type}</strong> — {r.description || 'No description'}
                      <div style={{ fontSize: 12, color: '#64748b' }}>{r.locationLabel ? `Location: ${r.locationLabel}` : `Location: ${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}`}</div>
                      {r.startLat != null && r.startLng != null && (
                        <div style={{ fontSize: 12, color: '#64748b' }}>{r.startLocationLabel ? `Start: ${r.startLocationLabel}` : `Start: ${r.startLat.toFixed(4)}, ${r.startLng.toFixed(4)}`}</div>
                      )}
                      {r.endLat != null && r.endLng != null && (
                        <div style={{ fontSize: 12, color: '#64748b' }}>{r.endLocationLabel ? `End: ${r.endLocationLabel}` : `End: ${r.endLat.toFixed(4)}, ${r.endLng.toFixed(4)}`}</div>
                      )}
                      <button onClick={() => handleDelete(r.id)} style={{ marginTop: 6, padding: '6px 8px', borderRadius: 6 }}>Delete</button>
                    </li>
                  ))}
                </ul>
              </div>

              <div style={{ marginTop: 18 }}>
                <button type="button" onClick={openSosModal} style={{ width: '100%', padding: '12px 14px', borderRadius: 12, background: '#ef4444', color: '#fff', fontWeight: 700 }}>SOS</button>
              </div>
            </aside>
          </main>
        </>
      ) : activeView === 'map' ? (
        <div className="view-grid">
          <section className="view-card">
            <h3 className="section-title">Live Map View</h3>
            <p className="section-subtitle">Monitor reports and selected routes from one place.</p>
            <div className="map-surface">
              <MapView
                center={[17.385044, 78.486671]}
                zoom={13}
                reports={filteredReports}
                selectedLocation={selectedLocation}
                selectedStartLocation={selectedStartLocation}
                selectedEndLocation={selectedEndLocation}
                onMapClick={handleMapClick}
                showHeatmap={showHeatmap}
              />
            </div>
          </section>
          <aside className="view-card">
            <h3 className="section-title">Map Controls</h3>
            <p className="section-subtitle">Switch map layers and choose route points.</p>
            <div style={{ display: 'grid', gap: 8 }}>
              <button type="button" onClick={() => setSelectMode('location')} style={{ padding: '10px', borderRadius: 8, background: selectMode === 'location' ? '#2563eb' : '#94a3b8', color: '#fff' }}>
                Select report location
              </button>
              <button type="button" onClick={() => setSelectMode('start')} style={{ padding: '10px', borderRadius: 8, background: selectMode === 'start' ? '#2563eb' : '#94a3b8', color: '#fff' }}>
                Select start location
              </button>
              <button type="button" onClick={() => setSelectMode('end')} style={{ padding: '10px', borderRadius: 8, background: selectMode === 'end' ? '#2563eb' : '#94a3b8', color: '#fff' }}>
                Select end location
              </button>
              <button type="button" onClick={() => setShowHeatmap((visible) => !visible)} style={{ padding: '10px', borderRadius: 8, background: showHeatmap ? '#10b981' : '#94a3b8', color: '#fff' }}>
                {showHeatmap ? 'Hide heatmap' : 'Show heatmap'}
              </button>
            </div>
          </aside>
        </div>
      ) : activeView === 'reports' ? (
        <div className="view-grid">
          <section className="view-card">
            <h3 className="section-title">Report History</h3>
            <p className="section-subtitle">Review incident reports and manage recent submissions.</p>
            <div style={{ marginBottom: 12 }}>
              <select value={reportFilter} onChange={(e) => setReportFilter(e.target.value)} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}>
                {reportTypes.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
            </div>
            <ReportForm
              onAdd={handleAdd}
              defaultLat={17.385044}
              defaultLng={78.486671}
              selectedLocation={selectedLocation}
              selectedStartLocation={selectedStartLocation}
              selectedEndLocation={selectedEndLocation}
              onLocationChange={setSelectedLocation}
              onStartLocationChange={setSelectedStartLocation}
              onEndLocationChange={setSelectedEndLocation}
            />
            <ul style={{ marginTop: 12, maxHeight: 260, overflow: 'auto', paddingLeft: 16 }}>
              {filteredReports.map((r) => (
                <li key={r.id} style={{ marginBottom: 10 }}>
                  <strong>{r.type}</strong> — {r.description || 'No description'}
                  <div style={{ fontSize: 12, color: '#64748b' }}>{r.locationLabel ? `Location: ${r.locationLabel}` : `Location: ${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}`}</div>
                  <button onClick={() => handleDelete(r.id)} style={{ marginTop: 6, padding: '6px 8px', borderRadius: 6 }}>Delete</button>
                </li>
              ))}
            </ul>
          </section>
          <aside className="view-card">
            <h3 className="section-title">Summary</h3>
            <p className="section-subtitle">Quick stats for the latest reported activity.</p>
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ borderRadius: 12, padding: 12, background: '#f8fafc' }}>
                <div style={{ fontSize: 12, color: '#64748b' }}>Total visible reports</div>
                <div style={{ fontSize: 24, fontWeight: 700 }}>{filteredReports.length}</div>
              </div>
              <div style={{ borderRadius: 12, padding: 12, background: '#f8fafc' }}>
                <div style={{ fontSize: 12, color: '#64748b' }}>Most recent incident</div>
                <div style={{ fontWeight: 700, marginTop: 4 }}>{mostRecentReport ? mostRecentReport.type : 'None'}</div>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <div className="view-grid">
          <section className="view-card">
            <h3 className="section-title">Safety Center</h3>
            <p className="section-subtitle">Manage guardian contacts and automatic safety checks.</p>
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ borderRadius: 12, padding: 12, background: '#f8fafc' }}>
                <div style={{ fontSize: 12, color: '#475569', marginBottom: 8 }}>Guardian contact</div>
                <input value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} placeholder="Guardian phone" style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid #cbd5e1', marginBottom: 8 }} />
                <input value={guardianEmail} onChange={(e) => setGuardianEmail(e.target.value)} placeholder="Guardian email" style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid #cbd5e1' }} />
              </div>
              <div style={{ borderRadius: 12, padding: 12, background: '#f8fafc' }}>
                <div style={{ fontSize: 12, color: '#475569', marginBottom: 8 }}>Safety patterns</div>
                {['Walking alone', 'Late-night commute', 'Unknown route'].map((pattern) => (
                  <label key={pattern} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#334155' }}>
                    <input type="checkbox" checked={selectedPatterns.includes(pattern)} onChange={(e) => {
                      if (e.target.checked) setSelectedPatterns((prev) => [...prev, pattern]);
                      else setSelectedPatterns((prev) => prev.filter((item) => item !== pattern));
                    }} />
                    {pattern}
                  </label>
                ))}
              </div>
            </div>
          </section>
          <aside className="view-card">
            <h3 className="section-title">Emergency Actions</h3>
            <p className="section-subtitle">Trigger an immediate response or run a manual check.</p>
            <div style={{ display: 'grid', gap: 10 }}>
              <button type="button" onClick={() => runSafetyCheck(false)} style={{ padding: '10px', borderRadius: 8, background: '#7c3aed', color: '#fff' }}>
                Run manual safety check
              </button>
              <button type="button" onClick={openSosModal} style={{ padding: '10px', borderRadius: 8, background: '#ef4444', color: '#fff' }}>
                Send SOS
              </button>
              <div style={{ borderRadius: 12, padding: 12, background: '#f8fafc' }}>
                <div style={{ fontSize: 12, color: '#64748b' }}>Current status</div>
                <div style={{ fontWeight: 700, marginTop: 4 }}>{sensorStatus}</div>
                <div style={{ fontSize: 12, color: '#64748b', marginTop: 6 }}>{lastSafetyMessage}</div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {showSosModal && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 16, zIndex: 1000 }}>
          <div style={{ width: '100%', maxWidth: 460, borderRadius: 20, background: '#fff', padding: 24, boxShadow: '0 20px 50px rgba(15, 23, 42, 0.2)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <div>
                <h3 style={{ margin: 0 }}>SOS Alert</h3>
                <p style={{ margin: '6px 0 0', color: '#475569' }}>Use one of the options below to contact emergency support immediately.</p>
              </div>
              <button type="button" onClick={closeSosModal} style={{ border: 'none', background: 'transparent', fontSize: 20, cursor: 'pointer' }}>×</button>
            </div>
            <div style={{ marginBottom: 18, padding: 16, borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: 13, color: '#475569', marginBottom: 6 }}>Emergency phone</div>
              <div style={{ fontWeight: 700, color: '#111827' }}>{sosPhone}</div>
              <div style={{ fontSize: 13, color: '#64748b', marginTop: 10 }}>{sosLocationNote}</div>
            </div>
            <div style={{ display: 'grid', gap: 12 }}>
              <button type="button" onClick={sendSosCall} style={{ width: '100%', padding: '12px', borderRadius: 12, background: '#dc2626', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                Call emergency services
              </button>
              <button type="button" onClick={sendSosEmail} style={{ width: '100%', padding: '12px', borderRadius: 12, background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                Email support
              </button>
              <button type="button" onClick={closeSosModal} style={{ width: '100%', padding: '12px', borderRadius: 12, background: '#e2e8f0', color: '#111827', fontWeight: 700, cursor: 'pointer' }}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
