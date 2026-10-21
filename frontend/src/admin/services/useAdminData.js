import useLiveRefresh from '../../common/hooks/useLiveRefresh';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadAdminData } from './adminApi';
import { getApiError } from '../../common/services/api';
import { useAdminToast } from '../context/AdminToastContext';

const empty = key => key === 'profile' ? { name: '', email: '', phone: '' } : key === 'dashboard' ? { busAvailability: { total: 0 }, routeOverview: {}, recentRequests: [], attendanceTrend: [] } : [];
export default function useAdminData(resources) {
  const liveTick = useLiveRefresh(resources === 'dashboard');
  const [data, setData] = useState(() => Object.fromEntries(resources.split(',').map(key => [key, empty(key)])));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const loaded = useRef(false);
  const { showToast } = useAdminToast();
  const refresh = useCallback(() => setRevision(v => v + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(!loaded.current); setError('');
    Promise.all(resources.split(',').map(async key => [key, await loadAdminData(key, controller.signal)]))
      .then(entries => { if (!controller.signal.aborted) { loaded.current = true; setData(Object.fromEntries(entries)); } })
      .catch(e => { if (!controller.signal.aborted) setError(getApiError(e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [resources, revision, liveTick]);
  async function run(action, message) {
    if (busy.current) return;
    busy.current = true; setSaving(true);
    try { await action(); showToast(message, 'success'); refresh(); }
    catch (e) { showToast(e.response?.status === 409 ? e.response.data.message : getApiError(e), 'error'); }
    finally { busy.current = false; setSaving(false); }
  }
  return { data, loading, error, refresh, run, saving };
}
