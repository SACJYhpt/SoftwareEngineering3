// Google Maps JavaScript API, loaded once and only on pages that pick a location (ER-US-B12).
export const MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
const LOAD_TIMEOUT_MS = 8000
let loading = null

export function loadMaps() {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps)
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      const timer = setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS)
      window.ntouMapsReady = () => {
        clearTimeout(timer)
        resolve(window.google.maps)
      }
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&loading=async&callback=ntouMapsReady`
      script.async = true
      script.onerror = () => {
        clearTimeout(timer)
        reject(new Error('blocked'))
      }
      document.head.append(script)
    }).catch((error) => {
      loading = null // allow another try the next time the form opens
      throw error
    })
  }
  return loading
}
