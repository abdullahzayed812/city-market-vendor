import { createMarketingMerchantApi, type ApiResponse, type MarketingImageUpload, type MemAdminHttp } from '@city-market/shared';
import apiClient from './apiClient';
import type { PickedImage } from './vendorService';

// Marketing platform, store side (open campaigns, own offers): the shared merchant client on
// this app's authenticated axios instance.
export const merchantMarketing = createMarketingMerchantApi(apiClient as unknown as MemAdminHttp);

// React Native multipart (a file descriptor, not a Blob) with time for a slow network.
// Private until the offer is approved; only the returned key goes into the offer.
export const uploadOfferImage = async (image: PickedImage): Promise<MarketingImageUpload> => {
  const form = new FormData();
  form.append('file', { uri: image.uri, type: image.type || 'image/jpeg', name: image.fileName || 'offer.jpg' } as any);
  const response = await apiClient.post<ApiResponse<MarketingImageUpload>>('/media/offer-images', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60_000,
  });
  return response.data.data!;
};
