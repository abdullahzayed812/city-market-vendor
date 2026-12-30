import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { isAppUnavailableError } from '@city-market/shared';

// MEM P1-18.6/7: App Experience wiring of the Vendor app (the shared logic is tested in
// @city-market/shared and @city-market/mobile-ui).

const handlers: Record<string, (p: unknown) => void> = {};
jest.mock('socket.io-client', () => ({
  io: jest.fn(() => ({ on: (e: string, f: any) => (handlers[e] = f), disconnect: jest.fn() })),
}));
jest.mock('../src/app/AuthContext', () => ({ useAuth: () => ({ userToken: 'token', isAuthenticated: true }) }));
jest.mock('../src/utils/serverConfig', () => ({
  getApiBaseURL: async () => 'https://api.test/api/v1',
  getSocketURL: async () => 'https://api.test',
}));

import { appExperience, ACTIVE_WORK_ROUTES } from '../src/app/appExperience';
import apiClient from '../src/services/api/apiClient';
import { SocketProvider } from '../src/app/SocketContext';

afterAll(() => appExperience.stop());
afterEach(() => jest.restoreAllMocks());

// Source checks without Node types (the app's tsconfig has none)
const readSource = (rel: string): string => {
  const fs = jest.requireActual('fs') as { readFileSync: (p: string, e: string) => string };
  const dir = expect.getState().testPath!.replace(/[\\/][^\\/]+$/, '');
  return fs.readFileSync(`${dir}/../src/${rel}`, 'utf8');
};

test('controller: MERCHANT key, installed version', () => {
  expect(appExperience.getAppKey()).toBe('MERCHANT');
  expect(appExperience.getVersion()).toBe('1.0');
});

test('API requests carry X-App-* context; 503 app_unavailable → localized error + config refresh', async () => {
  const seen: any[] = [];
  const refresh = jest.spyOn(appExperience, 'handleApiResponse');
  apiClient.defaults.adapter = async (config: any) => {
    seen.push(config.headers);
    return Promise.reject(Object.assign(new Error('503'), { config, response: { status: 503, data: { success: false, message: 'app_unavailable' }, headers: {}, config } }));
  };
  const err: any = await apiClient.post('/orders', {}).catch(e => e);
  expect(seen[0]['X-App-Key']).toBe('MERCHANT');
  expect(seen[0]['X-Platform']).toMatch(/^(android|ios)$/);
  expect(seen[0]['X-App-Version']).toBe('1.0');
  expect(isAppUnavailableError(err)).toBe(true);
  expect(err.response.data.code).toBe('app_unavailable');
  expect(err.response.data.message).not.toBe('app_unavailable');
  expect(refresh).toHaveBeenCalledWith(503, expect.anything());
});

test('socket APP_CONFIG_CHANGED is handed to the controller', async () => {
  const spy = jest.spyOn(appExperience, 'handleSocketEvent').mockReturnValue(true);
  await act(async () => {
    TestRenderer.create(<SocketProvider><></></SocketProvider>);
  });
  expect(handlers.APP_CONFIG_CHANGED).toBeDefined();
  const payload = { appKey: 'MERCHANT', configVersion: 2, eventId: 'e1' };
  handlers.APP_CONFIG_CHANGED(payload);
  expect(spy).toHaveBeenCalledWith(payload);
});

test('every allowlisted active-work route is a real screen name', () => {
  const src = ['RootNavigator.tsx', 'MainTabNavigator.tsx']
    .map(f => readSource(`navigation/${f}`))
    .join('\n');
  for (const name of ACTIVE_WORK_ROUTES) expect(src).toMatch(new RegExp(`name="${name}"|name=\\{?['"]${name}['"]`));
  expect(src).toContain('<AppExperienceGate');
});
