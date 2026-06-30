import { useEffect, useState } from 'react'
import { Network } from '@capacitor/network'
import { Capacitor } from '@capacitor/core'

export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState(true)

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) {
      const handleOnline = () => setIsOnline(true)
      const handleOffline = () => setIsOnline(false)
      setIsOnline(navigator.onLine)
      window.addEventListener('online', handleOnline)
      window.addEventListener('offline', handleOffline)
      return () => {
        window.removeEventListener('online', handleOnline)
        window.removeEventListener('offline', handleOffline)
      }
    }

    Network.getStatus().then((status) => setIsOnline(status.connected))

    const listener = Network.addListener('networkStatusChange', (status) => {
      setIsOnline(status.connected)
    })

    return () => {
      listener.then((l) => l.remove())
    }
  }, [])

  return { isOnline }
}
