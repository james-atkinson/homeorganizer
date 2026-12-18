<template>
  <div class="weather-widget">
    <h2 class="section-title">Weather in {{ locationDisplay }}</h2>
    <div v-if="loading" class="loading">Loading weather...</div>
    <div v-else-if="weather" class="weather-content">
      <!-- Current: top row = temp (left) | icon + description (right) -->
      <div class="current-top">
        <div class="current-temp-block">
          <div class="temperature">{{ weather.current.temperature }}°C</div>
          <div class="feels-like">Feels like {{ weather.current.feelsLike }}°</div>
          <div class="high-low">
            <span>High {{ weather.current.high }}°</span>
            <span>Low {{ weather.current.low }}°</span>
          </div>
          <div v-if="weather.current.expectedPrecip && (weather.current.expectedPrecip.precipitation != null || weather.current.expectedPrecip.pop != null)" class="current-expected-precip">
            <template v-if="weather.current.condition === 'Snow'">
              <i class="wi wi-snowflake-cold precip-icon" aria-hidden="true"></i>
              <template v-if="weather.current.expectedPrecip.precipitation != null && weather.current.expectedPrecip.precipitation > 0">{{ weather.current.expectedPrecip.precipitation }} cm</template>
              <template v-else>{{ weather.current.expectedPrecip.pop != null ? weather.current.expectedPrecip.pop : 0 }}%</template>
            </template>
            <template v-else>
              <i class="wi wi-rain precip-icon" aria-hidden="true"></i>
              <template v-if="weather.current.expectedPrecip.precipitation != null && weather.current.expectedPrecip.precipitation > 0">{{ weather.current.expectedPrecip.precipitation }} mm</template>
              <template v-else>{{ weather.current.expectedPrecip.pop != null ? weather.current.expectedPrecip.pop : 0 }}%</template>
            </template>
          </div>
        </div>
        <div class="current-condition-block">
          <i :class="weatherIconClass(weather.current.icon)" class="current-icon" aria-hidden="true"></i>
          <div class="current-condition-desc">{{ weather.current.description }}</div>
        </div>
      </div>
      <!-- Bottom row: sunrise, sunset, humidity, wind -->
      <div class="current-bottom">
        <div class="sun-wind">
          <span class="labeled"><i class="wi wi-sunrise sun-wind-icon" aria-hidden="true"></i> {{ formatSunTime(weather.current.sunrise) }}</span>
          <span class="labeled"><i class="wi wi-sunset sun-wind-icon" aria-hidden="true"></i> {{ formatSunTime(weather.current.sunset) }}</span>
          <span class="labeled"><i class="wi wi-humidity sun-wind-icon" aria-hidden="true"></i> {{ weather.current.humidity }}%</span>
          <span class="labeled"><i class="wi wi-strong-wind sun-wind-icon" aria-hidden="true"></i> {{ weather.current.windSpeed }} m/s {{ windDirection(weather.current.windDeg) }}</span>
        </div>
      </div>
      <!-- 5-day forecast -->
      <div class="forecast">
        <h3 class="forecast-header">5 Day Forecast</h3>
        <div v-for="day in weather.forecast.slice(0, 5)" :key="day.date" class="forecast-day">
          <div class="forecast-day-name">{{ day.dayName }}</div>
          <div class="forecast-condition">
            <i :class="weatherIconClass(day.icon)" class="forecast-icon" aria-hidden="true"></i>
            <span class="forecast-condition-text">{{ day.description }}</span>
          </div>
          <div class="forecast-high forecast-cell"><i class="wi wi-direction-up forecast-temp-icon" aria-hidden="true"></i> {{ day.high }}°</div>
          <div class="forecast-low forecast-cell"><i class="wi wi-direction-down forecast-temp-icon" aria-hidden="true"></i> {{ day.low }}°</div>
          <div class="forecast-precip forecast-cell" title="Precipitation">
            <template v-if="day.pop != null || (day.precipitation != null && day.precipitation > 0)">
              <template v-if="day.condition === 'Snow'">
                <i class="wi wi-snowflake-cold forecast-temp-icon" aria-hidden="true"></i>
                <template v-if="day.precipitation != null && day.precipitation > 0">{{ day.precipitation }} cm</template>
                <template v-else>{{ day.pop != null ? day.pop : 0 }}%</template>
              </template>
              <template v-else>
                <i class="wi wi-rain forecast-temp-icon" aria-hidden="true"></i>
                <template v-if="day.precipitation != null && day.precipitation > 0">{{ day.precipitation }} mm</template>
                <template v-else>{{ day.pop != null ? day.pop : 0 }}%</template>
              </template>
            </template>
          </div>
        </div>
      </div>
    </div>
    <div v-else class="error">Unable to load weather</div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { loadConfig } from '../utils/config.js';
import { fetchWeather } from '../services/weather.js';

const weather = ref(null);
const loading = ref(true);
const locationDisplay = ref('Location');

// OWM icon code (e.g. "01d", "13n") → Open Weather Map condition ID for Weather Icons (wi-owm-day-XXX / wi-owm-night-XXX)
// See https://openweathermap.org/weather-conditions and Weather Icons api-list (Open Weather Map set)
const OWM_ICON_TO_CONDITION_ID = {
  '01': 800, '02': 801, '03': 802, '04': 803, '09': 520, '10': 501, '11': 211, '12': 502, '13': 601, '50': 701
};

function weatherIconClass(icon) {
  if (!icon || icon.length < 3) return 'wi wi-owm-day-800';
  const group = icon.slice(0, 2);
  const dayOrNight = icon.charAt(2) === 'n' ? 'night' : 'day';
  const conditionId = OWM_ICON_TO_CONDITION_ID[group] ?? 800;
  return `wi wi-owm-${dayOrNight}-${conditionId}`;
}

function formatSunTime(timestamp) {
  if (timestamp == null) return '--:--';
  const d = new Date(timestamp * 1000);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

function windDirection(deg) {
  if (deg == null) return '';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const i = Math.round(deg / 45) % 8;
  return dirs[i];
}

// Only the first load shows "Loading"; refreshes swap data in place, and a
// failed refresh keeps the last good forecast on screen.
async function loadWeather() {
  try {
    const data = await fetchWeather();
    if (data) weather.value = data;
  } catch (error) {
    console.error('Error loading weather:', error);
  } finally {
    loading.value = false;
  }
}

let refreshInterval = null;

onMounted(async () => {
  try {
    const config = await loadConfig();
    const loc = config.weather?.location;
    if (loc?.city) {
      locationDisplay.value = loc.city;
    }
  } catch (_) {}
  loadWeather();
  refreshInterval = setInterval(loadWeather, 15 * 60 * 1000);
});

onUnmounted(() => {
  if (refreshInterval) clearInterval(refreshInterval);
});
</script>

<style scoped>
.weather-widget {
  padding: 2px;
}

.section-title {
  font-size: 1.1rem;
  font-weight: 600;
  color: #ffffff;
  text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
  margin-bottom: 2px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.3);
  padding-bottom: 1px;
}

.loading, .error {
  color: rgba(255, 255, 255, 0.8);
  text-align: center;
  padding: 6px;
  font-size: 0.85rem;
}

/* Time is 4.84rem; temp 20% smaller = 3.87rem */
.current-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 4px;
}
.current-top > * + * {
  margin-left: 8px;
}

.current-temp-block {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.temperature {
  font-size: 3.87rem;
  font-weight: 700;
  color: #ffffff;
  text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
  line-height: 1;
}

.feels-like {
  font-size: 1rem;
  color: rgba(255, 255, 255, 0.9);
  margin-top: 2px;
  text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.8);
}

.current-condition-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 20px;
}
.current-condition-block > * + * {
  margin-top: 6px;
}

.current-icon {
  font-size: 3.5rem;
  line-height: 1;
  color: #ffffff;
  filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.5));
  -webkit-font-smoothing: antialiased;
  margin: 4px 0;
}
.current-condition-desc {
  font-size: 1.15rem;
  color: rgba(255, 255, 255, 0.95);
  text-transform: capitalize;
  text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.8);
  margin-top: 0;
  text-align: center;
  line-height: 1.2;
}

.current-expected-precip {
  display: inline-flex;
  align-items: center;
  font-size: 0.9rem;
  color: rgba(255, 255, 255, 0.9);
  text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.8);
  margin-top: 3px;
}
.current-expected-precip > * + * {
  margin-left: 8px;
}

.current-expected-precip .precip-icon {
  font-size: 1rem;
  line-height: 1;
  vertical-align: middle;
  color: inherit;
  -webkit-font-smoothing: antialiased;
  margin-right: 2px;
}

.current-bottom {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.9);
  text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.8);
}

.high-low {
  display: flex;
  margin-top: 2px;
  font-size: 1rem;
  color: rgba(255, 255, 255, 0.95);
  text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.8);
}
.high-low > * + * {
  margin-left: 8px;
}

.sun-wind {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}
.sun-wind > * + * {
  margin-left: 24px;
}

.sun-wind .labeled {
  display: inline-flex;
  align-items: center;
}
.sun-wind .labeled > * + * {
  margin-left: 8px;
}

.sun-wind .sun-wind-icon {
  font-size: 1.15rem;
  line-height: 1;
  vertical-align: middle;
  color: inherit;
  -webkit-font-smoothing: antialiased;
  margin-right: 4px;
}

.forecast {
  display: flex;
  flex-direction: column;
  margin-top: 4px;
  padding-top: 2px;
  border-top: 1px solid rgba(255, 255, 255, 0.2);
}

.forecast-header {
  font-size: 1.25rem;
  font-weight: 600;
  color: #ffffff;
  text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.8);
  margin-bottom: 4px;
  padding-bottom: 0;
}

.forecast-day {
  display: grid;
  grid-template-columns: 3.5rem 1fr 3.5rem 3.5rem 6rem;
  align-items: center;
  padding: 0;
  grid-gap: 0 10px;
  line-height: 1.1;
  font-size: 1.05rem;
  line-height: 1.2;
  color: rgba(255, 255, 255, 0.95);
  text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.8);
}

.forecast-day-name {
  font-weight: 600;
}

.forecast-condition {
  display: flex;
  align-items: center;
  min-width: 0;
}
.forecast-condition > * + * {
  margin-left: 12px;
}

.forecast-icon {
  font-size: 1.8rem;
  line-height: 1;
  flex-shrink: 0;
  width: 1.2em;
  text-align: center;
  color: #ffffff;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.5));
  -webkit-font-smoothing: antialiased;
  margin-right: 4px;
}

.forecast-condition-text {
  text-transform: capitalize;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.forecast-cell {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-width: 0;
}
.forecast-cell > * + * {
  margin-left: 8px;
}

.forecast-precip {
  justify-content: flex-start;
}

.forecast-temp-icon {
  font-size: 1.2rem;
  line-height: 1;
  vertical-align: middle;
  color: inherit;
  -webkit-font-smoothing: antialiased;
  margin-right: 2px;
}
</style>
