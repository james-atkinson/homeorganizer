// The server builds one shuffled pool from all configured image providers and
// refreshes it on its own schedule. The display walks through it in order, so an
// image does not repeat until the whole pool has been shown.

let pool = [];
let poolGeneratedAt = null;
let nextIndex = 0;

async function refreshPool() {
  try {
    const response = await fetch('/api/wallpapers');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (Array.isArray(data.images) && data.images.length && data.generatedAt !== poolGeneratedAt) {
      pool = data.images;
      poolGeneratedAt = data.generatedAt;
      nextIndex = 0;
    }
  } catch (error) {
    console.warn('Error fetching wallpapers:', error.message);
  }
}

/** The next background image, or a placeholder when none is available. */
export async function getNextWallpaper() {
  await refreshPool();
  if (!pool.length) {
    return { url: null, credit: 'Background image unavailable' };
  }
  const image = pool[nextIndex % pool.length];
  nextIndex = (nextIndex + 1) % pool.length;
  return { url: image.url, credit: image.credit || 'Background image' };
}
