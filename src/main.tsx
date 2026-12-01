import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { toast, Toaster } from 'sonner'
import { registerSW } from 'virtual:pwa-register'
import { AuthProvider } from '@/lib/auth'
import { App } from './App'
import './styles/globals.css'

// PWA : installation sur PC / mobile et mises à jour automatiques.
// Une nouvelle version mise en ligne est téléchargée en arrière-plan ; on propose de l'appliquer
// (rechargement) pour ne jamais interrompre une saisie. Sur l'écran de connexion, elle s'applique seule.
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    if (location.pathname === '/connexion') return void updateSW(true)
    toast('Nouvelle version d’E-LIFE disponible', {
      id: 'maj',
      description: 'Enregistrez votre saisie en cours, puis mettez à jour (quelques secondes).',
      duration: Infinity,
      action: { label: 'Mettre à jour', onClick: () => void updateSW(true) }
    })
  },
  onRegisteredSW(_url, registration) {
    // Vérification toutes les 30 minutes et au retour sur l'application
    if (!registration) return
    const check = () => { if (navigator.onLine) void registration.update().catch(() => undefined) }
    setInterval(check, 30 * 60_000)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check() })
  }
})

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true } } })

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <App />
        <Toaster position="top-right" richColors closeButton />
      </AuthProvider>
    </QueryClientProvider>
  </React.StrictMode>
)
