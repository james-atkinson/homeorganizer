import { processForecast } from './forecast.js';
import { fetchOk } from './http.js';

const OPENWEATHER_URL = 'https://api.openweathermap.org/data/2.5';

export function isWeatherConfigured(weather) {
  return Boolean(weather.apiKey && weather.apiKey !== 'YOUR_OPENWEATHER_API_KEY' && weather.location.city);
}

/** The /api/weather payload from OpenWeatherMap's current-weather and forecast responses. */
export function buildWeatherPayload(current, forecast) {
  const daily = processForecast(forecast);
  const today = daily[0];
  return {
    current: {
      temperature: Math.round(current.main.temp),
      feelsLike: Math.round(current.main.feels_like),
      condition: current.weather[0].main,
      description: current.weather[0].description,
      icon: current.weather[0].icon,
      high: Math.round(current.main.temp_max),
      low: Math.round(current.main.temp_min),
      humidity: current.main.humidity,
      windSpeed: current.wind?.speed ?? 0,
      windDeg: current.wind?.deg ?? 0,
      sunrise: current.sys?.sunrise,
      sunset: current.sys?.sunset,
      expectedPrecip: today ? { pop: today.pop, precipitation: today.precipitation } : null
    },
    forecast: daily,
    location: `${current.name}, ${current.sys?.country ?? ''}`.replace(/, $/, '')
  };
}

/** Current weather plus forecast. The forecast is optional: if it fails, the list is empty. */
export async function fetchWeather({ apiKey, location }) {
  const params = new URLSearchParams({
    q: [location.city, location.country].filter(Boolean).join(','),
    appid: apiKey,
    units: 'metric'
  });
  const getJson = async endpoint => (await fetchOk(`${OPENWEATHER_URL}/${endpoint}?${params}`)).json();
  const [current, forecast] = await Promise.all([
    getJson('weather'),
    getJson('forecast').catch(() => null)
  ]);
  return buildWeatherPayload(current, forecast);
}
