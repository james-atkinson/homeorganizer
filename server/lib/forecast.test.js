import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processForecast } from './forecast.js';

// Day grouping depends on local time; pin it so results are deterministic.
process.env.TZ = 'America/Edmonton';

function entry(isoLocal, { temp, main = 'Clouds', description, icon = '04d', pop, rain, snow }) {
  return {
    dt: Math.floor(new Date(isoLocal).getTime() / 1000),
    main: { temp },
    weather: [{ main, description, icon }],
    ...(pop != null && { pop }),
    ...(rain != null && { rain: { '3h': rain } }),
    ...(snow != null && { snow: { '3h': snow } })
  };
}

test('processForecast returns [] for missing data', () => {
  assert.deepEqual(processForecast(null), []);
  assert.deepEqual(processForecast({}), []);
});

test('processForecast groups by local day with high, low, max pop and rain total', () => {
  const days = processForecast({
    list: [
      entry('2026-12-18T09:00:00', { temp: -5.4, main: 'Clouds', description: 'overcast clouds', pop: 0.1 }),
      entry('2026-12-18T12:00:00', { temp: -1.6, main: 'Rain', description: 'light rain', icon: '10d', pop: 0.65, rain: 1.24 }),
      entry('2026-12-18T15:00:00', { temp: -2.2, main: 'Rain', description: 'light rain', icon: '10d', pop: 0.4, rain: 0.5 }),
      // 23:00 local is 06:00 UTC the next day; it must still count as Dec 18.
      entry('2026-12-18T23:00:00', { temp: -8.9, main: 'Clear', description: 'clear sky', icon: '01n' }),
      entry('2026-12-19T09:00:00', { temp: -12, main: 'Snow', description: 'snow', icon: '13d', snow: 30 })
    ]
  });

  assert.equal(days.length, 2);
  const [first, second] = days;
  assert.equal(first.dayName, 'Fri');
  assert.equal(first.high, -2);
  assert.equal(first.low, -9);
  assert.equal(first.pop, 65);
  assert.equal(first.condition, 'Rain'); // middle sample of four
  assert.equal(first.description, 'light rain');
  assert.equal(first.icon, '10d');
  assert.equal(first.precipitation, 1.7); // mm of rain

  assert.equal(second.dayName, 'Sat');
  assert.equal(second.pop, null);
  assert.equal(second.precipitation, 3); // 30 mm liquid equivalent → 3 cm of snow
});

test('processForecast caps at seven days', () => {
  const list = [];
  for (let d = 1; d <= 9; d++) {
    list.push(entry(`2026-12-${String(d).padStart(2, '0')}T12:00:00`, { temp: d }));
  }
  assert.equal(processForecast({ list }).length, 7);
});
