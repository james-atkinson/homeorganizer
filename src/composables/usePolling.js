import { onMounted, onUnmounted } from 'vue';

/**
 * Run `task` when the component mounts, then every `interval` ms until it
 * unmounts. `interval` may be a number, or a function returning a number or a
 * Promise of one (e.g. a value from config). Errors are logged, never thrown,
 * so one failed refresh cannot stop the next or trip the error overlay.
 */
export function usePolling(task, interval, { immediate = true } = {}) {
  let timer = null;
  let active = true;

  const run = () => Promise.resolve().then(task).catch(error => {
    console.error('Refresh failed:', error);
  });

  onMounted(async () => {
    if (immediate) run();
    const ms = typeof interval === 'function' ? await interval() : interval;
    if (active && ms > 0) timer = setInterval(run, ms);
  });

  onUnmounted(() => {
    active = false;
    if (timer) clearInterval(timer);
  });

  return { refresh: run };
}
