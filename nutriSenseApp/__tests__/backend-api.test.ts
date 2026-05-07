/**
 * Unit tests for `lib/backend-api.ts` — the FastAPI client used by every
 * mobile screen that talks to the backend.
 *
 * The module captures `EXPO_PUBLIC_BACKEND_API_URL` at import time, so each
 * test that needs a different env value uses `jest.isolateModules` to
 * re-require a fresh copy of the module under that env.
 *
 * `require` is used instead of dynamic `import()` because jest is configured
 * for CommonJS and rejects `import()` without `--experimental-vm-modules`.
 */

const ORIGINAL_ENV = process.env.EXPO_PUBLIC_BACKEND_API_URL;

afterEach(() => {
  process.env.EXPO_PUBLIC_BACKEND_API_URL = ORIGINAL_ENV;
  jest.resetModules();
  jest.restoreAllMocks();
});

function fakeSession(token = 'test-jwt') {
  return {
    access_token: token,
    refresh_token: 'r',
    expires_in: 3600,
    expires_at: Date.now() / 1000 + 3600,
    token_type: 'bearer',
    user: { id: 'u1' } as any,
  } as any;
}

function makeFetchResponse(opts: {
  ok: boolean;
  status: number;
  body?: string;
}): Response {
  return {
    ok: opts.ok,
    status: opts.status,
    text: () => Promise.resolve(opts.body ?? ''),
  } as unknown as Response;
}

type BackendApi = typeof import('../lib/backend-api');

function loadModule(): BackendApi {
  let mod!: BackendApi;
  jest.isolateModules(() => {
    mod = require('../lib/backend-api');
  });
  return mod;
}

describe('backendFetch (via public functions)', () => {
  it('throws a localized error when no session is provided', async () => {
    process.env.EXPO_PUBLIC_BACKEND_API_URL = 'https://api.test';
    const mod = loadModule();
    await expect(mod.startAnalysisRun(null)).rejects.toThrow('로그인이 필요합니다.');
  });

  it('throws when EXPO_PUBLIC_BACKEND_API_URL is missing', async () => {
    delete process.env.EXPO_PUBLIC_BACKEND_API_URL;
    const mod = loadModule();
    await expect(mod.startAnalysisRun(fakeSession())).rejects.toThrow(
      /Missing EXPO_PUBLIC_BACKEND_API_URL/,
    );
  });

  it('trims trailing slash from base URL so paths concat correctly', async () => {
    process.env.EXPO_PUBLIC_BACKEND_API_URL = 'https://api.test/';
    const mod = loadModule();
    const fetchMock = jest.fn().mockResolvedValue(
      makeFetchResponse({
        ok: true,
        status: 200,
        body: JSON.stringify({ analysis_run_id: 'a1', status: 'pending' }),
      }),
    );
    (global as any).fetch = fetchMock;

    await mod.startAnalysisRun(fakeSession());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.test/v1/analysis/run');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer test-jwt',
      'Content-Type': 'application/json',
    });
  });

  it('parses JSON body on 2xx responses', async () => {
    process.env.EXPO_PUBLIC_BACKEND_API_URL = 'https://api.test';
    const mod = loadModule();
    (global as any).fetch = jest.fn().mockResolvedValue(
      makeFetchResponse({
        ok: true,
        status: 200,
        body: JSON.stringify({
          analysis_run_id: 'run-42',
          status: 'completed',
          created_at: 'now',
          completed_at: null,
          rules_version: 'v1',
          result: null,
          error_message: null,
        }),
      }),
    );

    const result = await mod.getAnalysisRun('run-42', fakeSession());
    expect(result.analysis_run_id).toBe('run-42');
    expect(result.status).toBe('completed');
  });

  it('uses backend error.message when the response is not ok', async () => {
    process.env.EXPO_PUBLIC_BACKEND_API_URL = 'https://api.test';
    const mod = loadModule();
    (global as any).fetch = jest.fn().mockResolvedValue(
      makeFetchResponse({
        ok: false,
        status: 422,
        body: JSON.stringify({
          error: { code: 'VALIDATION', message: '성분이 비어있습니다.' },
        }),
      }),
    );

    await expect(
      mod.previewAnalysis({ candidate_ingredients: [] }, fakeSession()),
    ).rejects.toThrow('성분이 비어있습니다.');
  });

  it('falls back to status-based message when error body is missing', async () => {
    process.env.EXPO_PUBLIC_BACKEND_API_URL = 'https://api.test';
    const mod = loadModule();
    (global as any).fetch = jest.fn().mockResolvedValue(
      makeFetchResponse({ ok: false, status: 503, body: '' }),
    );

    await expect(mod.startAnalysisRun(fakeSession())).rejects.toThrow(
      /Backend request failed with status 503/,
    );
  });

  it('passes JSON body and language hint to /v1/ocr/normalize', async () => {
    process.env.EXPO_PUBLIC_BACKEND_API_URL = 'https://api.test';
    const mod = loadModule();
    const fetchMock = jest.fn().mockResolvedValue(
      makeFetchResponse({
        ok: true,
        status: 200,
        body: JSON.stringify({
          ocr_session_id: 's1',
          overall_confidence: 0.9,
          confidence_level: 'high',
          ingredients: [],
          raw_text: '',
          needs_review: false,
        }),
      }),
    );
    (global as any).fetch = fetchMock;

    await mod.normalizeOcrSession(
      { image_url: 'https://signed', ocr_session_id: 's1', lang: 'ko' },
      fakeSession(),
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.test/v1/ocr/normalize');
    expect(init.method).toBe('POST');
    const parsed = JSON.parse(init.body);
    expect(parsed).toEqual({
      image_url: 'https://signed',
      ocr_session_id: 's1',
      lang: 'ko',
    });
  });

  it('returns null when the server replies 200 with empty body', async () => {
    process.env.EXPO_PUBLIC_BACKEND_API_URL = 'https://api.test';
    const mod = loadModule();
    (global as any).fetch = jest.fn().mockResolvedValue(
      makeFetchResponse({ ok: true, status: 200, body: '' }),
    );

    const result = await mod.startAnalysisRun(fakeSession());
    expect(result).toBeNull();
  });
});
