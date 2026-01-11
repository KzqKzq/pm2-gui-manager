import { useState, useEffect, useCallback } from 'react';

export const usePM2 = (pollingInterval = 3000) => {
  const [processes, setProcesses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchProcesses = useCallback(async () => {
    try {
      if (window.electron && window.electron.getProcessList) {
        const list = await window.electron.getProcessList();
        setProcesses(list);
        setError(null);
      } else {
        console.warn('Electron API not available');
      }
    } catch (err) {
      console.error('Failed to fetch process list:', err);
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProcesses();
    const intervalId = setInterval(fetchProcesses, pollingInterval);
    return () => clearInterval(intervalId);
  }, [fetchProcesses, pollingInterval]);

  const performAction = useCallback(async (action, processId) => {
    try {
      if (window.electron && window.electron.executeAction) {
        await window.electron.executeAction(action, processId);
        // Refresh immediately after action
        await fetchProcesses();
      }
    } catch (err) {
      console.error(`Failed to execute ${action} on ${processId}:`, err);
      throw err;
    }
  }, [fetchProcesses]);

  return { processes, loading, error, refetch: fetchProcesses, performAction };
};
