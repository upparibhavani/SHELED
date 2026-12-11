import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function HistoryPage() {
  const [journeys, setJourneys] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const loadPage = async (page = 1) => {
    try {
      const res = await apiRequest(`/journeys?page=${page}&limit=10`);
      setJourneys(res.journeys || []);
      setPagination(res.pagination || { page: 1, totalPages: 1 });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void (async () => {
      await loadPage(1);
    })();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
          <History className="h-6 w-6 text-slate-700" />
          Journey History
        </h1>
        <p className="text-sm text-slate-600">
          Private log of your planned, completed, and monitored journeys.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading journey history...</div>
        ) : journeys.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">No journeys recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Route</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Check-ins</th>
                  <th className="px-4 py-3">Alerts</th>
                  <th className="px-4 py-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {journeys.map((j) => (
                  <tr key={j.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {j.originLabel} → {j.destinationLabel}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{j.travelMode}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-800">
                        {j.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{j._count?.checkIns ?? 0}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{j._count?.emergencyAlerts ?? 0}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(j.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <button
            type="button"
            disabled={pagination.page <= 1}
            onClick={() => loadPage(pagination.page - 1)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
          >
            Previous
          </button>
          <span>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => loadPage(pagination.page + 1)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
