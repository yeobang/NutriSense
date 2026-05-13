/**
 * Unit tests for the push-notification helper (B019).
 *
 * Locks the defensive contract: every helper either returns a token / a
 * RegisterResult, or returns null / a labeled failure result — but never
 * throws across the React boundary. The actual Expo native call is mocked.
 */

const mockGetPermissions = jest.fn();
const mockRequestPermissions = jest.fn();
const mockGetExpoPushToken = jest.fn();
const mockRegisterDevice = jest.fn();

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: (...a: any[]) => mockGetPermissions(...a),
  requestPermissionsAsync: (...a: any[]) => mockRequestPermissions(...a),
  getExpoPushTokenAsync: (...a: any[]) => mockGetExpoPushToken(...a),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: { extra: { eas: { projectId: 'project-abc' } } },
  },
}));

jest.mock('@/lib/backend-api', () => ({
  registerNotificationDevice: (...a: any[]) => mockRegisterDevice(...a),
}));

import { ensurePushToken, registerPushDevice } from '../lib/push-notifications';

const SAMPLE_TOKEN = 'ExponentPushToken[abc123]';

beforeEach(() => {
  mockGetPermissions.mockReset();
  mockRequestPermissions.mockReset();
  mockGetExpoPushToken.mockReset();
  mockRegisterDevice.mockReset();
});

describe('ensurePushToken', () => {
  it('returns the token when permission already granted', async () => {
    mockGetPermissions.mockResolvedValue({ status: 'granted' });
    mockGetExpoPushToken.mockResolvedValue({ data: SAMPLE_TOKEN });
    await expect(ensurePushToken()).resolves.toBe(SAMPLE_TOKEN);
    // No request when status was already granted.
    expect(mockRequestPermissions).not.toHaveBeenCalled();
  });

  it('requests permission when not yet granted, then returns the token', async () => {
    mockGetPermissions.mockResolvedValue({ status: 'undetermined' });
    mockRequestPermissions.mockResolvedValue({ status: 'granted' });
    mockGetExpoPushToken.mockResolvedValue({ data: SAMPLE_TOKEN });
    await expect(ensurePushToken()).resolves.toBe(SAMPLE_TOKEN);
    expect(mockRequestPermissions).toHaveBeenCalledTimes(1);
  });

  it('returns null when the user denies permission', async () => {
    mockGetPermissions.mockResolvedValue({ status: 'undetermined' });
    mockRequestPermissions.mockResolvedValue({ status: 'denied' });
    await expect(ensurePushToken()).resolves.toBeNull();
    expect(mockGetExpoPushToken).not.toHaveBeenCalled();
  });

  it('returns null and never throws when getExpoPushTokenAsync fails', async () => {
    mockGetPermissions.mockResolvedValue({ status: 'granted' });
    mockGetExpoPushToken.mockRejectedValue(new Error('no APNs key'));
    await expect(ensurePushToken()).resolves.toBeNull();
  });

  it('passes projectId from expo-constants to getExpoPushTokenAsync', async () => {
    mockGetPermissions.mockResolvedValue({ status: 'granted' });
    mockGetExpoPushToken.mockResolvedValue({ data: SAMPLE_TOKEN });
    await ensurePushToken();
    expect(mockGetExpoPushToken).toHaveBeenCalledWith({ projectId: 'project-abc' });
  });
});

describe('registerPushDevice', () => {
  const fakeSession = { access_token: 'jwt' } as any;

  it('returns no_session when called without a session', async () => {
    await expect(registerPushDevice(null)).resolves.toEqual({
      registered: false,
      reason: 'no_session',
    });
    expect(mockGetPermissions).not.toHaveBeenCalled();
  });

  it('labels permission_denied when token request returns null AND status is denied', async () => {
    mockGetPermissions.mockResolvedValueOnce({ status: 'undetermined' });
    mockRequestPermissions.mockResolvedValue({ status: 'denied' });
    // The follow-up status check inside registerPushDevice also reads denied.
    mockGetPermissions.mockResolvedValueOnce({ status: 'denied' });
    const result = await registerPushDevice(fakeSession);
    expect(result.registered).toBe(false);
    expect(result.reason).toBe('permission_denied');
    expect(mockRegisterDevice).not.toHaveBeenCalled();
  });

  it('hits the backend when permission + token are both available', async () => {
    mockGetPermissions.mockResolvedValue({ status: 'granted' });
    mockGetExpoPushToken.mockResolvedValue({ data: SAMPLE_TOKEN });
    mockRegisterDevice.mockResolvedValue({ id: 'd1' });
    const result = await registerPushDevice(fakeSession, 'iPhone Test');
    expect(result.registered).toBe(true);
    expect(result.token).toBe(SAMPLE_TOKEN);
    expect(mockRegisterDevice).toHaveBeenCalledTimes(1);
    const [, body] = mockRegisterDevice.mock.calls[0];
    expect(body.expo_push_token).toBe(SAMPLE_TOKEN);
    expect(body.device_label).toBe('iPhone Test');
  });

  it('reports backend_failure but never throws when the POST fails', async () => {
    mockGetPermissions.mockResolvedValue({ status: 'granted' });
    mockGetExpoPushToken.mockResolvedValue({ data: SAMPLE_TOKEN });
    mockRegisterDevice.mockRejectedValue(new Error('500'));
    const result = await registerPushDevice(fakeSession);
    expect(result.registered).toBe(false);
    expect(result.reason).toBe('backend_failure');
    expect(result.token).toBe(SAMPLE_TOKEN);
  });
});
