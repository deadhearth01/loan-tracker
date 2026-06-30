import { useEffect } from 'react'
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera'
import { Capacitor } from '@capacitor/core'

export async function capturePhoto(): Promise<File | null> {
  try {
    const image = await Camera.getPhoto({
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Camera,
    })

    if (!image.dataUrl) return null

    const response = await fetch(image.dataUrl)
    const blob = await response.blob()
    return new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' })
  } catch {
    return null
  }
}

export async function pickPhoto(): Promise<File | null> {
  try {
    const image = await Camera.getPhoto({
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Photos,
    })

    if (!image.dataUrl) return null

    const response = await fetch(image.dataUrl)
    const blob = await response.blob()
    return new File([blob], `photo-${Date.now()}.jpg`, { type: 'image/jpeg' })
  } catch {
    return null
  }
}

export function useCapacitorInit() {
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      document.body.classList.add('native-app')
    }
  }, [])
}
