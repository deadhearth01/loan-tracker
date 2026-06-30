import { supabase } from './supabase'

export type StorageBucket =
  | 'borrower-photos'
  | 'aadhaar-documents'
  | 'guarantor-documents'
  | 'loan-documents'
  | 'payment-proofs'
  | 'signatures'

export async function uploadFile(
  bucket: StorageBucket,
  path: string,
  file: File
): Promise<string | null> {
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    upsert: true,
    contentType: file.type,
  })

  if (error) {
    console.error('Upload error:', error)
    return null
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(path)
  return data.publicUrl
}

export async function getSignedUrl(
  bucket: StorageBucket,
  path: string,
  expiresIn = 3600
): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresIn)

  if (error) return null
  return data.signedUrl
}

export async function deleteFile(bucket: StorageBucket, path: string) {
  await supabase.storage.from(bucket).remove([path])
}

export function buildStoragePath(prefix: string, filename: string): string {
  const timestamp = Date.now()
  const ext = filename.split('.').pop()
  return `${prefix}/${timestamp}.${ext}`
}
