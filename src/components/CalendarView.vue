<template>
  <div class="calendar-view">
    <div class="calendar-header">
      <h2 class="month-year">{{ monthYear }}</h2>
    </div>
    <div class="calendar-grid">
      <div class="weekday-header">
        <div v-for="d in weekdays" :key="d" class="weekday">{{ d }}</div>
      </div>
      <div class="days-grid">
        <div
          v-for="day in calendarDays"
          :key="day.key"
          class="day-cell"
          :class="dayCellClassList(day)"
        >
          <div class="day-cell-stack">
            <div class="day-cell-inner">
              <div class="day-number">{{ day.date }}</div>
              <div v-if="day.events.length" class="day-events">
                <div
                  v-for="ev in day.events"
                  :key="ev.id"
                  class="day-event"
                  :style="{ '--event-bg': eventColor(ev) }"
                  :title="ev.summary + (ev.isAllDay ? '' : ' ' + ev.startLabel)"
                >
                  <div class="event-time">{{ ev.isAllDay ? 'All day' : ev.startLabel }}</div>
                  <div class="event-summary">{{ ev.summary }}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { getCalendarRange } from '../services/calendar.js';
import {
  addDaysToKey,
  dayOfMonth,
  daysBetweenKeys,
  firstOfMonthKey,
  formatDayKey,
  householdDayKey,
  lastOfMonthKey,
  weekdayOfKey
} from '../utils/householdTime.js';

const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

// Household date ("YYYY-MM-DD"). The grid and the today highlight follow it,
// so both move on their own at month and day rollover.
const todayKey = ref(householdDayKey());
const calendar = ref({ today: null, todayTheme: 'default', events: [] });

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function dayCellClassList(day) {
  const list = {
    'other-month': !day.isCurrentMonth,
    today: day.isToday
  };
  if (day.isToday && day.todayHighlight) {
    list[`today--${day.todayHighlight}`] = true;
  }
  return list;
}

function eventColor(event) {
  const str = event.id || event.summary || '';
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  const hue = Math.abs(hash % 360);
  return `hsla(${hue}, 20%, 32%, 0.38)`;
}

/** All-day events first, then by start time. */
function compareWithinDay(a, b) {
  if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
  return a.isAllDay ? 0 : a.start - b.start;
}

const monthKey = computed(() => firstOfMonthKey(todayKey.value));

const monthYear = computed(() => formatDayKey(monthKey.value, { month: 'long', year: 'numeric' }));

/** Visible grid: the Sunday on/before the 1st through the Saturday on/after month end. */
const gridRange = computed(() => {
  const first = monthKey.value;
  const last = lastOfMonthKey(first);
  const start = addDaysToKey(first, -weekdayOfKey(first));
  const end = addDaysToKey(last, 7 - weekdayOfKey(last)); // exclusive
  return { start, days: daysBetweenKeys(start, end) };
});

const calendarDays = computed(() => {
  const { start, days } = gridRange.value;
  const month = monthKey.value.slice(0, 7);
  const { today, todayTheme, events } = calendar.value;
  const cells = [];

  for (let i = 0; i < days; i++) {
    const key = addDaysToKey(start, i);
    const isToday = key === todayKey.value;
    cells.push({
      key,
      date: dayOfMonth(key),
      isCurrentMonth: key.slice(0, 7) === month,
      isToday,
      // The server picks today's theme (holidays, event keywords).
      todayHighlight: isToday ? (today === key ? todayTheme : 'default') : null,
      events: events.filter(event => event.days.includes(key)).sort(compareWithinDay)
    });
  }

  return cells;
});

async function loadEvents() {
  try {
    const { start, days } = gridRange.value;
    calendar.value = await getCalendarRange(start, days);
  } catch (error) {
    console.error('Error loading calendar events:', error);
  }
}

function refreshCalendar() {
  const key = householdDayKey();
  if (key !== todayKey.value) todayKey.value = key;
  loadEvents();
}

let refreshInterval = null;

onMounted(() => {
  loadEvents();
  refreshInterval = setInterval(refreshCalendar, REFRESH_INTERVAL_MS);
});

onUnmounted(() => {
  if (refreshInterval) {
    clearInterval(refreshInterval);
  }
});
</script>

<style scoped>
.calendar-view {
  padding: 5px;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.calendar-header {
  margin-bottom: 6px;
}

.month-year {
  font-size: 2.5rem;
  font-weight: 700;
  color: #ffffff;
  text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
  text-align: right;
  margin: 0;
}

.calendar-grid {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  grid-template-rows: auto;
  grid-auto-rows: minmax(0, 1fr);
  grid-gap: 0;
  min-height: 0;
  align-self: stretch;
  background: rgba(0, 0, 0, 0.3);
  border-radius: 8px;
}

.weekday-header {
  display: contents;
}

.weekday {
  text-align: center;
  font-weight: 600;
  font-size: 1.2rem;
  color: rgba(255, 255, 255, 0.9);
  padding: 6px 4px;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 0;
}

.days-grid {
  display: contents;
}

.day-cell {
  display: flex;
  flex-direction: column;
  padding: 4px;
  position: relative;
  cursor: default;
  border: 1px solid rgba(255, 255, 255, 0.4);
  border-radius: 0;
  min-height: 0;
  overflow: hidden;
}

.day-cell-stack {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.day-cell.other-month {
  opacity: 0.5;
}

.day-cell-inner {
  position: relative;
  z-index: 3;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  min-height: 0;
  flex: 1 1 auto;
}

/* ----- Today base + themes ----- */
.day-cell.today {
  background-color: rgba(0, 0, 0, 0.42);
  border-width: 2px;
  box-sizing: border-box;
}

.day-cell.today:not(.today--default)::before {
  content: '';
  display: block;
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 0;
  pointer-events: none;
  opacity: 0.18;
  background-repeat: no-repeat;
  background-position: center center;
  background-size: 55%;
}

.day-cell.today--default {
  border-color: #e6c200;
}

.day-cell.today--valentines {
  border-color: #e91e63;
  box-shadow: inset 0 0 0 1px rgba(255, 128, 171, 0.4), 0 0 10px rgba(233, 30, 99, 0.5);
}

.day-cell.today--valentines::before {
  background-image: url('../assets/calendar-today/heart.svg');
}

.day-cell.today--christmas {
  border-color: #2e7d32;
  box-shadow: inset 0 0 0 1px rgba(198, 40, 40, 0.45), 0 0 10px rgba(46, 125, 50, 0.55);
}

.day-cell.today--christmas::before {
  background-image: url('../assets/calendar-today/bauble.svg');
}

.day-cell.today--holiday {
  border-color: #ffa726;
  box-shadow: 0 0 8px rgba(255, 167, 38, 0.5);
}

.day-cell.today--holiday::before {
  background-image: url('../assets/calendar-today/sparkle.svg');
}

.day-cell.today--birthday {
  border-color: #ec407a;
  box-shadow: 0 0 9px rgba(236, 64, 122, 0.55);
}

.day-cell.today--birthday::before {
  background-image: url('../assets/calendar-today/cake.svg');
}

.day-cell.today--vacation {
  border-color: #26c6da;
  box-shadow: 0 0 8px rgba(38, 198, 218, 0.5);
}

.day-cell.today--vacation::before {
  background-image: url('../assets/calendar-today/sun.svg');
}

.day-cell.today--reminder {
  border-color: #ffb300;
  box-shadow: 0 0 8px rgba(255, 179, 0, 0.55);
}

.day-cell.today--reminder::before {
  background-image: url('../assets/calendar-today/bell.svg');
}

.day-cell.today--dental {
  border-color: #4dd0e1;
  box-shadow: 0 0 8px rgba(77, 208, 225, 0.5);
}

.day-cell.today--dental::before {
  background-image: url('../assets/calendar-today/tooth.svg');
}

.day-cell.today--wellness {
  border-color: #42a5f5;
  box-shadow: 0 0 8px rgba(66, 165, 245, 0.45);
}

.day-cell.today--wellness::before {
  background-image: url('../assets/calendar-today/cross-care.svg');
}

.day-cell.today--halloween {
  border-color: #ff6f00;
  box-shadow: 0 0 9px rgba(255, 111, 0, 0.55);
}

.day-cell.today--halloween::before {
  background-image: url('../assets/calendar-today/pumpkin.svg');
}

.day-cell.today--independence {
  border-color: #1565c0;
  box-shadow: 0 0 10px rgba(21, 101, 192, 0.55);
}

.day-cell.today--independence::before {
  background-image: url('../assets/calendar-today/star.svg');
}

.day-cell.today--easter {
  border-color: #ab47bc;
  box-shadow: 0 0 8px rgba(171, 71, 188, 0.5);
}

.day-cell.today--easter::before {
  background-image: url('../assets/calendar-today/egg.svg');
}

.day-cell.today--thanksgiving {
  border-color: #8d6e63;
  box-shadow: 0 0 8px rgba(141, 110, 99, 0.5);
}

.day-cell.today--thanksgiving::before {
  background-image: url('../assets/calendar-today/leaf.svg');
}

.day-number {
  font-size: 1.1rem;
  font-weight: 600;
  color: #ffffff;
  text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.8);
  flex-shrink: 0;
  text-align: center;
}

.day-events {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.day-events > * + * {
  margin-top: 4px;
}

.day-event {
  flex: 0 1 auto;
  min-height: 2.25em;
  display: flex;
  flex-direction: column;
  padding: 4px 6px;
  border-radius: 4px;
  background: var(--event-bg, rgba(74, 144, 226, 0.25));
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 1px 1px rgba(0, 0, 0, 0.1);
  overflow: hidden;
}

.day-event > * + * {
  margin-top: 1px;
}

.event-time {
  flex-shrink: 0;
  font-size: 0.65rem;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.9);
  text-shadow: 1px 1px 1px rgba(0, 0, 0, 0.5);
  letter-spacing: 0.02em;
  line-height: 1.2;
}

.event-summary {
  flex: 1;
  min-height: 0;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.2;
  color: #ffffff;
  text-shadow: 1px 1px 2px rgba(0, 0, 0, 0.6);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
</style>
