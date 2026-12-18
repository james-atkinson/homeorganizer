<template>
  <div class="news-headlines">
    <transition name="fade" mode="out-in">
      <div v-if="currentHeadline" :key="currentHeadlineIndex" class="headline">
        <span class="headline-source">{{ sourceWithAge }}</span>
        <span class="headline-title">{{ currentHeadline.title }}</span>
      </div>
    </transition>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useNow } from '../composables/useNow.js';
import { usePolling } from '../composables/usePolling.js';
import { fetchHeadlines } from '../services/news.js';
import { DEFAULT_CLIENT_CONFIG, loadConfig } from '../utils/config.js';

const headlines = ref([]);
const now = useNow({ resolution: 'minute' });
const currentHeadlineIndex = ref(0);
const currentHeadline = computed(() => {
  if (headlines.value.length === 0) return null;
  return headlines.value[currentHeadlineIndex.value % headlines.value.length];
});

const sourceWithAge = computed(() => {
  const h = currentHeadline.value;
  if (!h) return '';
  const age = timeAgo(h.date);
  return age ? `${h.source} - ${age}` : h.source;
});

function timeAgo(date) {
  if (!date || !(date instanceof Date) || isNaN(date.getTime())) return '';
  const diffMs = now.value - date.getTime();
  const diffMins = Math.floor(diffMs / (60 * 1000));
  const diffHours = Math.floor(diffMs / (60 * 60 * 1000));
  const diffDays = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return diffMins === 1 ? '1 minute ago' : `${diffMins} minutes ago`;
  if (diffHours < 24) return diffHours === 1 ? '1 hour ago' : `${diffHours} hours ago`;
  if (diffDays < 7) return diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 4) return diffWeeks === 1 ? '1 week ago' : `${diffWeeks} weeks ago`;
  return '';
}

// On refresh, keep the ticker where it is: carry on from the headline on
// screen if it is still in the new list, otherwise from the same position.
async function loadHeadlines() {
  const shown = currentHeadline.value;
  const fetched = await fetchHeadlines();
  if (!fetched.length) return;
  const sameIndex = shown
    ? fetched.findIndex(h => h.title === shown.title && h.source === shown.source)
    : -1;
  headlines.value = fetched;
  currentHeadlineIndex.value = sameIndex >= 0 ? sameIndex : currentHeadlineIndex.value % fetched.length;
}

function rotateHeadline() {
  if (headlines.value.length > 0) {
    currentHeadlineIndex.value = (currentHeadlineIndex.value + 1) % headlines.value.length;
  }
}

const intervals = loadConfig().then(config => config.news);

// The ticker keeps its own timer across refreshes so each headline gets its full time.
usePolling(rotateHeadline, async () =>
  Math.round(((await intervals).headlineDisplayInterval || DEFAULT_CLIENT_CONFIG.news.headlineDisplayInterval) * 1.2),
  { immediate: false });
usePolling(loadHeadlines, async () => (await intervals).refreshInterval);
</script>

<style scoped>
.news-headlines {
  padding: 12px 16px;
  min-height: 160px;
  height: 160px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.headline {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  max-width: 92%;
  min-height: 3.84rem;
}
.headline > * + * {
  margin-top: 5px;
}

.headline-source {
  flex-shrink: 0;
  font-size: 1.12rem;
  font-weight: 600;
  color: #ffffff;
  text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
  white-space: nowrap;
}

.headline-title {
  font-size: 2rem;
  line-height: 1.3;
  color: #ffffff;
  text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.8);
  text-align: center;
  min-height: 4.16rem;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.8s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
