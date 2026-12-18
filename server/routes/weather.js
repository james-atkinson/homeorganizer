import { Router } from 'express';
import { upstreamFailure } from '../lib/http.js';
import { fetchWeather, isWeatherConfigured } from '../lib/weather.js';

/** OpenWeatherMap proxy; the API key stays on the server. */
export function createWeatherRoutes({ getConfig, loadWeather = fetchWeather }) {
  const router = Router();

  router.get('/weather', async (req, res) => {
    const { weather } = getConfig();
    if (!isWeatherConfigured(weather)) {
      return res.status(503).json({ error: 'Weather not configured' });
    }
    try {
      res.json(await loadWeather(weather));
    } catch (error) {
      // Log only the message: request URLs carry the API key.
      console.error('Error fetching weather:', error.message);
      const { status, message } = upstreamFailure(error, 'Weather unavailable');
      res.status(status).json({ error: message });
    }
  });

  return router;
}
