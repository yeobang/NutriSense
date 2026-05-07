/**
 * Unit tests for `lib/storage.ts` — supplement-label upload helpers.
 *
 * These tests exercise the path-convention contract that the storage RLS
 * policy depends on (`<userId>/<sessionId>.<ext>`) and the failure modes the
 * OCR review screen catches (empty file, upload error, signed URL error).
 *
 * Both `@/lib/supabase` and the global XMLHttpRequest are mocked locally so
 * the suite does not touch the network and does not depend on the screen-
 * level mocks in `setup.tsx`.
 */

// jest.mock factories are hoisted, so any captured variable must be prefixed
// `mock*` to bypass jest's out-of-scope guard.
const mockUploadFn = jest.fn();
const mockCreateSignedUrlFn = jest.fn();
const mockRemoveFn = jest.fn();

jest.mock('@/lib/supabase', () => ({
  supabase: {
    storage: {
      from: jest.fn(() => ({
        upload: mockUploadFn,
        createSignedUrl: mockCreateSignedUrlFn,
        remove: mockRemoveFn,
      })),
    },
  },
}));

import {
  uploadSupplementLabelImage,
  deleteSupplementLabelImage,
  refreshSignedUrl,
} from '../lib/storage';

class FakeXHR {
  static lastInstance: FakeXHR | null = null;
  static nextResponse: ArrayBuffer | null = new ArrayBuffer(8);
  static shouldError = false;

  responseType = '';
  response: ArrayBuffer | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    FakeXHR.lastInstance = this;
  }
  open(_method: string, _url: string, _async: boolean) {
    /* noop */
  }
  send(_body: unknown) {
    setImmediate(() => {
      if (FakeXHR.shouldError) {
        this.onerror?.();
        return;
      }
      this.response = FakeXHR.nextResponse;
      this.onload?.();
    });
  }
}

beforeEach(() => {
  mockUploadFn.mockReset();
  mockCreateSignedUrlFn.mockReset();
  mockRemoveFn.mockReset();
  FakeXHR.lastInstance = null;
  FakeXHR.nextResponse = new ArrayBuffer(8);
  FakeXHR.shouldError = false;
  (global as any).XMLHttpRequest = FakeXHR;
});

describe('uploadSupplementLabelImage', () => {
  it('builds path as <userId>/<sessionId>.jpg by default and returns signed URL', async () => {
    mockUploadFn.mockResolvedValueOnce({ error: null });
    mockCreateSignedUrlFn.mockResolvedValueOnce({
      data: { signedUrl: 'https://example.test/signed' },
      error: null,
    });

    const result = await uploadSupplementLabelImage('user-1', 'sess-1', 'file:///tmp/a.jpg');

    expect(result).toEqual({
      storagePath: 'user-1/sess-1.jpg',
      signedUrl: 'https://example.test/signed',
    });
    expect(mockUploadFn).toHaveBeenCalledWith(
      'user-1/sess-1.jpg',
      expect.any(ArrayBuffer),
      expect.objectContaining({ contentType: 'image/jpeg', upsert: false }),
    );
    expect(mockCreateSignedUrlFn).toHaveBeenCalledWith('user-1/sess-1.jpg', 3600);
  });

  it.each([
    ['image/png', 'png'],
    ['image/webp', 'webp'],
    ['image/heic', 'heic'],
    ['image/heif', 'heif'],
  ])('maps mime %s to extension .%s', async (mime, ext) => {
    mockUploadFn.mockResolvedValueOnce({ error: null });
    mockCreateSignedUrlFn.mockResolvedValueOnce({
      data: { signedUrl: 'https://example.test/signed' },
      error: null,
    });

    const result = await uploadSupplementLabelImage(
      'u',
      's',
      'file:///x',
      mime as 'image/png' | 'image/webp' | 'image/heic' | 'image/heif',
    );

    expect(result.storagePath).toBe(`u/s.${ext}`);
  });

  it('throws when the local file is empty', async () => {
    FakeXHR.nextResponse = new ArrayBuffer(0);

    await expect(
      uploadSupplementLabelImage('u', 's', 'file:///empty.jpg'),
    ).rejects.toThrow(/empty or unreadable/);
    expect(mockUploadFn).not.toHaveBeenCalled();
  });

  it('throws when XHR errors reading the local file', async () => {
    FakeXHR.shouldError = true;

    await expect(
      uploadSupplementLabelImage('u', 's', 'file:///bad.jpg'),
    ).rejects.toThrow(/Failed to read local file/);
  });

  it('surfaces upload errors with the NutriSense prefix', async () => {
    mockUploadFn.mockResolvedValueOnce({ error: { message: 'bucket not found' } });

    await expect(
      uploadSupplementLabelImage('u', 's', 'file:///x.jpg'),
    ).rejects.toThrow(/Storage upload failed: bucket not found/);
    expect(mockCreateSignedUrlFn).not.toHaveBeenCalled();
  });

  it('surfaces signed URL errors with the NutriSense prefix', async () => {
    mockUploadFn.mockResolvedValueOnce({ error: null });
    mockCreateSignedUrlFn.mockResolvedValueOnce({
      data: null,
      error: { message: 'jwt expired' },
    });

    await expect(
      uploadSupplementLabelImage('u', 's', 'file:///x.jpg'),
    ).rejects.toThrow(/Failed to generate signed URL: jwt expired/);
  });

  it('throws even when signed URL is missing without explicit error', async () => {
    mockUploadFn.mockResolvedValueOnce({ error: null });
    mockCreateSignedUrlFn.mockResolvedValueOnce({ data: { signedUrl: '' }, error: null });

    await expect(
      uploadSupplementLabelImage('u', 's', 'file:///x.jpg'),
    ).rejects.toThrow(/Failed to generate signed URL/);
  });
});

describe('deleteSupplementLabelImage', () => {
  it('calls remove with the path and resolves on success', async () => {
    mockRemoveFn.mockResolvedValueOnce({ error: null });

    await expect(deleteSupplementLabelImage('u/s.jpg')).resolves.toBeUndefined();
    expect(mockRemoveFn).toHaveBeenCalledWith(['u/s.jpg']);
  });

  it('swallows errors so retention job stays the safety net', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockRemoveFn.mockResolvedValueOnce({ error: { message: 'object missing' } });

    await expect(deleteSupplementLabelImage('u/s.jpg')).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('object missing'));
    warnSpy.mockRestore();
  });
});

describe('refreshSignedUrl', () => {
  it('returns a fresh URL on success', async () => {
    mockCreateSignedUrlFn.mockResolvedValueOnce({
      data: { signedUrl: 'https://example.test/fresh' },
      error: null,
    });

    await expect(refreshSignedUrl('u/s.jpg')).resolves.toBe('https://example.test/fresh');
    expect(mockCreateSignedUrlFn).toHaveBeenCalledWith('u/s.jpg', 3600);
  });

  it('throws with prefix when refresh fails', async () => {
    mockCreateSignedUrlFn.mockResolvedValueOnce({ data: null, error: { message: 'denied' } });

    await expect(refreshSignedUrl('u/s.jpg')).rejects.toThrow(/Failed to refresh signed URL: denied/);
  });
});
