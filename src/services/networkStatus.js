let lastStatus = null;

/** The server's latest connectivity and speed results (it runs the checks). */
export async function fetchNetworkStatus() {
  try {
    const response = await fetch('/api/network-status');
    if (!response.ok) throw new Error(response.statusText || 'Network status unavailable');
    lastStatus = await response.json();
  } catch (error) {
    console.error('Error fetching network status:', error);
  }
  return lastStatus;
}
