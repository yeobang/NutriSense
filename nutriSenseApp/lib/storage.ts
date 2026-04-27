import { supabase } from '@/lib/supabase';

// ---------------------------------------------------------------------------
// Storage helpers for the supplement-labels bucket.
//
// Bucket: supplement-labels (defined in migration 20260411000008)
// Access: authenticated users upload to their own folder (<user-uuid>/...)
//         service_role (/backend-api) reads all objects to pass signed URLs
//         to Google Cloud Vision API.
//
// Object path convention:
//   <user-uuid>/<ocr-session-uuid>.<ext>
//
// This path must be consistent with:
//   - The RLS policy (storage.foldername(name)[1] = auth.uid()::text)
//   - The ocr_sessions.image_storage_path column (stores path, not full URL)
//   - The POST /v1/ocr/normalize request (accepts signed URL via image_url)
// ---------------------------------------------------------------------------

const BUCKET = 'supplement-labels';

/** Signed URL TTL for OCR processing (1 hour). Matches api-contracts.md note. */
const SIGNED_URL_TTL_SECONDS = 3600;

export interface UploadResult {
  /** Storage path (not a URL). Store this in ocr_sessions.image_storage_path. */
  storagePath: string;
  /** Signed URL valid for SIGNED_URL_TTL_SECONDS. Pass to POST /v1/ocr/normalize. */
  signedUrl: string;
}

/**
 * Upload a supplement label image to Supabase Storage.
 *
 * @param userId       - The authenticated user's UUID (from useAuth().user.id)
 * @param ocrSessionId - The OCR session UUID created before upload begins
 * @param localUri     - Local file URI from expo-image-picker or expo-camera
 * @param mimeType     - Image MIME type; defaults to 'image/jpeg'
 *
 * @returns UploadResult with storagePath and a short-lived signedUrl
 * @throws  If the upload fails or the signed URL cannot be generated
 *
 * Caller pattern (in screen code):
 *   const { storagePath, signedUrl } = await uploadSupplementLabelImage(
 *     user.id, ocrSessionId, pickerResult.assets[0].uri
 *   );
 *   // Store storagePath → ocr_sessions.image_storage_path (via backend-api)
 *   // Pass signedUrl   → POST /v1/ocr/normalize { image_url: signedUrl }
 */
export async function uploadSupplementLabelImage(
  userId: string,
  ocrSessionId: string,
  localUri: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic' | 'image/heif' = 'image/jpeg'
): Promise<UploadResult> {
  const ext = mimeTypeToExtension(mimeType);
  const storagePath = `${userId}/${ocrSessionId}.${ext}`;

  // Read local URI as ArrayBuffer directly via XHR.
  // - fetch() silently returns empty content for ph:// (iOS) and content:// (Android) URIs.
  // - blob.arrayBuffer() is not available on Hermes (React Native's JS engine).
  // - XHR with responseType='arraybuffer' handles all local URI schemes reliably
  //   and bypasses the Blob serialization bug in Supabase's fetch-based upload.
  const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      const buf = xhr.response as ArrayBuffer;
      if (!buf || buf.byteLength === 0) {
        reject(new Error(`[NutriSense] Local file is empty or unreadable: ${localUri}`));
      } else {
        resolve(buf);
      }
    };
    xhr.onerror = () => reject(new Error(`[NutriSense] Failed to read local file at ${localUri}`));
    xhr.responseType = 'arraybuffer';
    xhr.open('GET', localUri, true);
    xhr.send(null);
  });

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, arrayBuffer, {
      contentType: mimeType,
      upsert: false, // OCR session IDs are unique; never overwrite
    });

  if (uploadError) {
    throw new Error(`[NutriSense] Storage upload failed: ${uploadError.message}`);
  }

  const { data: signedData, error: signedError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

  if (signedError || !signedData?.signedUrl) {
    throw new Error(
      `[NutriSense] Failed to generate signed URL: ${signedError?.message ?? 'unknown'}`
    );
  }

  return {
    storagePath,
    signedUrl: signedData.signedUrl,
  };
}

/**
 * Delete a supplement label image from Storage.
 *
 * Use this when the user dismisses an OCR session before confirming.
 * The backend also purges images as part of the 90-day retention job
 * (see migration 20260411000006 retention placeholder).
 *
 * @param storagePath - The path returned by uploadSupplementLabelImage
 */
export async function deleteSupplementLabelImage(storagePath: string): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET).remove([storagePath]);
  if (error) {
    // Log but don't throw — the retention job will clean up orphaned objects.
    console.warn(`[NutriSense] Storage delete warning for ${storagePath}: ${error.message}`);
  }
}

/**
 * Generate a fresh signed URL for an existing storage object.
 *
 * Use when a previous signed URL has expired (after 1 hour) and the user
 * needs to re-submit the OCR request.
 *
 * @param storagePath - The path stored in ocr_sessions.image_storage_path
 */
export async function refreshSignedUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    throw new Error(
      `[NutriSense] Failed to refresh signed URL: ${error?.message ?? 'unknown'}`
    );
  }

  return data.signedUrl;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function mimeTypeToExtension(
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic' | 'image/heif'
): string {
  switch (mimeType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/heic':
      return 'heic';
    case 'image/heif':
      return 'heif';
    case 'image/jpeg':
    default:
      return 'jpg';
  }
}
