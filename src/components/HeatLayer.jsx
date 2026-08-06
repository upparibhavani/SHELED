import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';

export default function HeatLayer({ points = [], radius = 25 }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    let mounted = true;
    let layer = null;
    import('leaflet.heat')
      .then(() => {
        if (!mounted) return;
        const heatPoints = points.map((p) => [p[0], p[1], p[2] || 0.6]);
        layer = L.heatLayer(heatPoints, {
          radius,
          blur: Math.round(radius / 2),
          maxZoom: 17,
          gradient: {
            0.2: '#22c55e',
            0.5: '#fde047',
            0.8: '#f97316',
            1.0: '#ef4444',
          },
        });
        layer.addTo(map);
      })
      .catch((err) => {
        console.error('Failed to load leaflet.heat', err);
      });

    return () => {
      mounted = false;
      if (layer && map) map.removeLayer(layer);
    };
  }, [map, points, radius]);

  return null;
}
