import { clearError, reportError } from '../utils/errors.js';

let cachedWeather = null;

/** Current conditions and forecast; the server caches the upstream calls. */
export async function fetchWeather() {
  try {
    const response = await fetch('/api/weather');
    if (!response.ok) throw new Error(response.statusText || 'Weather unavailable');
    cachedWeather = await response.json();
    clearError('weather');
  } catch (error) {
    console.error('Error fetching weather:', error);
    if (!cachedWeather) reportError('weather', 'Weather failed to load');
  }
  return cachedWeather;
}
