import { computed, onMounted, onUnmounted, readonly, ref } from 'vue';
import { nowMs } from '../utils/householdTime.js';

// One shared clock for every component, ticking only while something uses it.
const now = ref(nowMs());
let subscribers = 0;
let timer = null;

function subscribe() {
  if (subscribers++ === 0) {
    now.value = nowMs();
    timer = setInterval(() => {
      now.value = nowMs();
    }, 1000);
  }
}

function unsubscribe() {
  if (--subscribers === 0) {
    clearInterval(timer);
    timer = null;
  }
}

/**
 * The current household instant (ms), updated every second.
 * With `{ resolution: 'minute' }` it only changes once a minute, so lists that
 * show "in 5 minutes" re-render 60× less often.
 */
export function useNow({ resolution = 'second' } = {}) {
  onMounted(subscribe);
  onUnmounted(unsubscribe);
  if (resolution === 'minute') {
    return computed(() => Math.floor(now.value / 60000) * 60000);
  }
  return readonly(now);
}
