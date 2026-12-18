<template>
  <div class="datetime-display">
    <div class="date">{{ formattedDate }}</div>
    <div class="time">{{ formattedTime }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useNow } from '../composables/useNow.js';
import { formatClock, formatLongDate } from '../utils/householdTime.js';

// Household time from the server, not the Pi's own timezone rules or clock.
const now = useNow();
const formattedDate = computed(() => formatLongDate(now.value));
const formattedTime = computed(() => formatClock(now.value));
</script>

<style scoped>
.datetime-display {
  padding: 5px 5px 0 5px;
  text-align: left;
  margin-bottom: 0;
}

.date {
  font-size: 2rem;
  font-weight: 600;
  color: #ffffff;
  text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
  margin-bottom: 2px;
}

.time {
  font-size: 5.81rem;
  font-weight: 700;
  color: #ffffff;
  text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
}
</style>
