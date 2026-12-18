import { createApp } from 'vue'
import './styles/main.css'
import App from './App.vue'
import { reportError } from './utils/errors.js'
import { startHouseholdTimeSync } from './utils/householdTime.js'

const app = createApp(App)

// Uncaught errors in components (render, watchers, etc.)
app.config.errorHandler = (err) => {
  console.error('[App error]', err)
  reportError('app', err)
}

// Mount once household time is known (or the sync gave up), so the first
// render already uses the server's clock and timezone.
startHouseholdTimeSync().then(() => app.mount('#app'))

window.addEventListener('error', (event) => {
  if (event.message) reportError('app', event.message)
})

window.addEventListener('unhandledrejection', (event) => {
  reportError('app', event.reason ?? 'Unhandled promise rejection')
})
