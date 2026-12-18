<template>
  <div class="background-image-container">
    <!-- Two layers: the next image loads fully off screen, then fades in over the current one. -->
    <img
      v-for="(layer, index) in layers"
      :key="index"
      class="background-layer"
      :class="{ front: index === front, empty: !layer.url }"
      :src="layer.url || undefined"
      :crossorigin="layer.cors ? 'anonymous' : undefined"
      alt=""
      aria-hidden="true"
    >
    <div
      class="background-overlay"
      :style="{ background: `rgba(0, 0, 0, ${overlayOpacity})` }"
      aria-hidden="true"
    />
    <div v-if="enabled" class="background-credit">
      {{ credit }}
    </div>
  </div>
</template>

<script setup>
import { onUnmounted, ref } from 'vue';
import { usePolling } from '../composables/usePolling.js';
import { getNextWallpaper } from '../services/wallpaper.js';
import { DEFAULT_CLIENT_CONFIG, loadConfig } from '../utils/config.js';

const DEFAULT_OVERLAY_OPACITY = 0.3;
// While nothing is on screen (server starting, providers down), try again soon
// rather than waiting a whole rotation interval.
const RETRY_MS = 30 * 1000;

const layers = ref([{ url: null, cors: false }, { url: null, cors: false }]);
const front = ref(0);
const credit = ref('Background image unavailable');
const overlayOpacity = ref(DEFAULT_OVERLAY_OPACITY);
const enabled = ref(DEFAULT_CLIENT_CONFIG.wallpaper.enabled);

function loadImage(url, cors) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${url}`));
    img.src = url;
  });
}

/**
 * Average luminance (0 dark – 1 bright) of an already-loaded image, read from
 * a 32×32 canvas. Null when the image is cross-origin without CORS.
 */
function measureBrightness(img) {
  try {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
    }
    return sum / (data.length / 4);
  } catch {
    return null;
  }
}

/** Brighter images get a darker overlay so the text stays readable. */
function opacityForLuminance(luminance) {
  if (luminance == null) return DEFAULT_OVERLAY_OPACITY;
  return 0.2 + luminance * (0.55 - 0.2);
}

/**
 * Download the next image once (with CORS, so its brightness can be read from
 * the same copy; without, if the host refuses), then crossfade to it. The
 * <img> reuses the cached download. A failed image leaves the current one up.
 */
async function showNextImage() {
  const next = await getNextWallpaper();
  if (!next.url) {
    if (!layers.value[front.value].url) credit.value = next.credit;
    return;
  }

  let img;
  let cors = true;
  try {
    img = await loadImage(next.url, true);
  } catch {
    cors = false;
    img = await loadImage(next.url, false);
  }

  const back = 1 - front.value;
  layers.value[back] = { url: next.url, cors };
  overlayOpacity.value = opacityForLuminance(cors ? measureBrightness(img) : null);
  credit.value = next.credit;
  front.value = back;
}

const config = loadConfig().then(c => {
  enabled.value = c.wallpaper.enabled !== false;
  return c;
});

let retryTimer = null;

async function rotate() {
  clearTimeout(retryTimer);
  if ((await config).wallpaper.enabled === false) return;
  try {
    await showNextImage();
  } finally {
    if (!layers.value[front.value].url) retryTimer = setTimeout(rotate, RETRY_MS);
  }
}

onUnmounted(() => clearTimeout(retryTimer));

usePolling(rotate, async () => {
  const { wallpaper } = await config;
  return wallpaper.enabled === false ? 0 : wallpaper.rotationInterval;
});
</script>

<style scoped>
.background-image-container {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: -1;
  overflow: hidden;
  background: linear-gradient(135deg, #162033 0%, #263f5f 48%, #111827 100%);
}

.background-layer {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  /* A layer leaving the front stays opaque underneath the new one until its
     fade-in has finished, then hides, so the crossfade never dips to the
     gradient. */
  opacity: 0;
  z-index: 0;
  transition: opacity 0s linear 2s;
}

.background-layer.front {
  opacity: 1;
  z-index: 1;
  transition: opacity 2s ease;
}

/* Chromium 72 draws an <img> with no src as a broken image (a light border
   round the whole screen and an icon), so hide a layer until it has a photo.
   visibility, unlike display:none, still lets its first fade-in run. */
.background-layer.empty {
  visibility: hidden;
}

.background-overlay {
  position: absolute;
  z-index: 2;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  transition: background 0.8s ease;
}

.background-credit {
  position: absolute;
  bottom: 0.5rem;
  right: 0.5rem;
  color: white;
  text-shadow: 1px 0 0 #000, 0 -1px 0 #000, 0 1px 0 #000, -1px 0 0 #000;
  font-weight: 600;
  font-size: 0.5rem;
  opacity: 0.7;
  z-index: 3;
}
</style>
