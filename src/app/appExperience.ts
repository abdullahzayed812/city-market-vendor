import AsyncStorage from '@react-native-async-storage/async-storage';
import DeviceInfo from 'react-native-device-info';
import { AppExperienceKey } from '@city-market/shared';
import { createMobileAppExperience } from '@city-market/mobile-ui';
import { getApiBaseURL } from '../utils/serverConfig';

// App Experience (MEM P1-18.6): one controller for the Vendor app. Created at module load so
// the API client can attach to it; started by <AppExperienceProvider> in App.tsx.
export const appExperience = createMobileAppExperience({
  appKey: AppExperienceKey.MERCHANT,
  version: DeviceInfo.getVersion(),
  getApiBaseURL,
  storage: AsyncStorage,
});

/** Screens that stay usable for existing work while the app is blocked with allowActiveWork. */
export const ACTIVE_WORK_ROUTES = ['OrdersList', 'OrderDetails'] as const;
