import { useState, useEffect } from 'react';

export default function ReportForm({
  onAdd,
  defaultLat,
  defaultLng,
  selectedLocation,
  selectedStartLocation,
  selectedEndLocation,
}) {
  const [type, setType] = useState('Harassment');
  const [description, setDescription] = useState('');
  const [lat, setLat] = useState(defaultLat || '');
  const [lng, setLng] = useState(defaultLng || '');
  const [locationLabel, setLocationLabel] = useState('');
  const [startLat, setStartLat] = useState(defaultLat || '');
  const [startLng, setStartLng] = useState(defaultLng || '');
  const [startLocationLabel, setStartLocationLabel] = useState('');
  const [endLat, setEndLat] = useState('');
  const [endLng, setEndLng] = useState('');
  const [endLocationLabel, setEndLocationLabel] = useState('');

  const fetchLocationLabel = async (coords, setLabel) => {
    if (!coords || coords.lat == null || coords.lng == null) return;
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.lat}&lon=${coords.lng}`
      );
      if (!response.ok) return;
      const data = await response.json();
      const address = data.address || {};
      const parts = [
        address.road,
        address.neighbourhood,
        address.suburb,
        address.village,
        address.town,
        address.city,
        address.county,
        address.state,
        address.state_district,
        address.region,
        address.country,
      ].filter(Boolean);
      const label = parts.slice(0, 3).join(', ') || data.display_name;
      setLabel(label || `${coords.lat}, ${coords.lng}`);
    } catch (error) {
      setLabel(`${coords.lat}, ${coords.lng}`);
    }
  };

  useEffect(() => {
    if (selectedLocation) {
      setLat(String(selectedLocation.lat));
      setLng(String(selectedLocation.lng));
      fetchLocationLabel(selectedLocation, setLocationLabel);
    }
  }, [selectedLocation]);

  useEffect(() => {
    if (selectedStartLocation) {
      setStartLat(String(selectedStartLocation.lat));
      setStartLng(String(selectedStartLocation.lng));
      fetchLocationLabel(selectedStartLocation, setStartLocationLabel);
    }
  }, [selectedStartLocation]);

  useEffect(() => {
    if (selectedEndLocation) {
      setEndLat(String(selectedEndLocation.lat));
      setEndLng(String(selectedEndLocation.lng));
      fetchLocationLabel(selectedEndLocation, setEndLocationLabel);
    }
  }, [selectedEndLocation]);

  const submit = (e) => {
    e.preventDefault();
    if (!lat || !lng || !type) return;
    const typeIntensity = {
      Harassment: 1.0,
      Stalking: 0.95,
      'Poor lighting': 0.7,
      'Suspicious activity': 0.85,
      Other: 0.5,
    };

    const report = {
      id: Date.now(),
      type,
      description,
      lat: parseFloat(lat),
      lng: parseFloat(lng),
      locationLabel: locationLabel || '',
      startLat: startLat ? parseFloat(startLat) : null,
      startLng: startLng ? parseFloat(startLng) : null,
      startLocationLabel: startLocationLabel || '',
      endLat: endLat ? parseFloat(endLat) : null,
      endLng: endLng ? parseFloat(endLng) : null,
      endLocationLabel: endLocationLabel || '',
      intensity: typeIntensity[type] || 0.6,
      createdAt: new Date().toISOString(),
    };
    onAdd(report);
    setDescription('');
    setLocationLabel('');
    setStartLat(defaultLat || '');
    setStartLng(defaultLng || '');
    setStartLocationLabel('');
    setEndLat('');
    setEndLng('');
    setEndLocationLabel('');
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setLat(String(latitude));
        setLng(String(longitude));
        if (!startLat) {
          setStartLat(String(latitude));
          setStartLng(String(longitude));
        }
      },
      (err) => {
        console.warn('Geolocation error', err);
        alert('Unable to get your location: ' + (err.message || err.code));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <form onSubmit={submit} className="report-form">
      <label>Report Type</label>
      <select value={type} onChange={(e) => setType(e.target.value)}>
        <option>Harassment</option>
        <option>Stalking</option>
        <option>Poor lighting</option>
        <option>Suspicious activity</option>
        <option>Other</option>
      </select>

      <label>Description (optional)</label>
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />

      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'grid', gap: 8 }}>
          <label>Location</label>
          <div className="inline-grid">
            <input value={lat} onChange={(e) => setLat(e.target.value)} placeholder="Latitude" />
            <input value={lng} onChange={(e) => setLng(e.target.value)} placeholder="Longitude" />
          </div>
          <div className="helper">
            {locationLabel ? locationLabel : 'Use map selection or enter coordinates manually.'}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <button type="button" onClick={useMyLocation} style={{ padding: '8px 10px', borderRadius: 8, background: '#06b6d4', color: '#fff', fontWeight: 700 }}>Use my location</button>
        </div>
      </div>

      <hr />
      <div style={{ fontWeight: 700, color: '#334155' }}>Trip Details (optional)</div>
      <div style={{ display: 'grid', gap: 8, marginTop: 6 }}>
        <div>
          <label>Start Location</label>
          <div className="inline-grid">
            <input value={startLat} onChange={(e) => setStartLat(e.target.value)} placeholder="Start lat" />
            <input value={startLng} onChange={(e) => setStartLng(e.target.value)} placeholder="Start lng" />
          </div>
          <div className="helper">
            {startLocationLabel ? startLocationLabel : 'Select on map or enter coordinates manually.'}
          </div>
        </div>
        <div>
          <label>End Location</label>
          <div className="inline-grid">
            <input value={endLat} onChange={(e) => setEndLat(e.target.value)} placeholder="End lat" />
            <input value={endLng} onChange={(e) => setEndLng(e.target.value)} placeholder="End lng" />
          </div>
          <div className="helper">
            {endLocationLabel ? endLocationLabel : 'Select on map or enter coordinates manually.'}
          </div>
        </div>
      </div>

      <button type="submit" style={{ padding: '8px 10px', borderRadius: 8, background: '#7c3aed', color: '#fff', fontWeight: 700 }}>
        Add Report
      </button>
    </form>
  );
}
