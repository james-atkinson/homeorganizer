/**
 * Collapse OpenWeatherMap 3-hour forecast entries into one summary per local day.
 * Days are grouped by the server's local timezone.
 */
export function processForecast(forecastData) {
  if (!forecastData?.list) return [];
  const dailyData = {};
  for (const item of forecastData.list) {
    const date = new Date(item.dt * 1000);
    const dayKey = date.toDateString();
    if (!dailyData[dayKey]) {
      dailyData[dayKey] = { date, temps: [], conditions: [], descriptions: [], icons: [], pops: [], rainMm: 0, snowMm: 0 };
    }
    const day = dailyData[dayKey];
    day.temps.push(item.main.temp);
    day.conditions.push(item.weather[0].main);
    day.descriptions.push(item.weather[0].description ?? item.weather[0].main);
    day.icons.push(item.weather[0].icon);
    if (item.pop != null) day.pops.push(item.pop);
    day.rainMm += item.rain?.['3h'] ?? item.rain?.['1h'] ?? 0;
    day.snowMm += item.snow?.['3h'] ?? item.snow?.['1h'] ?? 0;
  }
  return Object.values(dailyData).slice(0, 7).map(day => {
    const popMax = day.pops.length ? Math.round(Math.max(...day.pops) * 100) : null;
    const rainMm = day.rainMm > 0 ? Math.round(day.rainMm * 10) / 10 : null;
    const snowMm = day.snowMm > 0 ? Math.round(day.snowMm * 10) / 10 : null;
    const mid = Math.floor(day.conditions.length / 2);
    const condition = day.conditions[mid];
    // Precipitation in correct unit: snow → cm (from mm liquid equiv), rain/other → mm
    const precipitation = condition === 'Snow' && snowMm != null
      ? Math.round((snowMm / 10) * 10) / 10
      : rainMm;
    return {
      date: day.date,
      dayName: day.date.toLocaleDateString('en-US', { weekday: 'short' }),
      high: Math.round(Math.max(...day.temps)),
      low: Math.round(Math.min(...day.temps)),
      condition,
      description: day.descriptions[mid] ?? condition,
      icon: day.icons[mid],
      pop: popMax,
      precipitation
    };
  });
}
