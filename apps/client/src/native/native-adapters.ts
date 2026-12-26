import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { PushNotifications } from '@capacitor/push-notifications';
import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';

export interface CameraAdapter {
  pickSkinImage(): Promise<string | undefined>;
}

export interface PushAdapter {
  register(): Promise<void>;
}

export interface SecureStorageAdapter {
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string): Promise<void>;
  clearRefreshToken(): Promise<void>;
}

export const cameraAdapter: CameraAdapter = {
  async pickSkinImage() {
    const image = await Camera.getPhoto({
      quality: 85,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Photos
    });
    return image.dataUrl;
  }
};

export const pushAdapter: PushAdapter = {
  async register() {
    if (!Capacitor.isNativePlatform()) return;
    await PushNotifications.requestPermissions();
    await PushNotifications.register();
  }
};

export const secureStorageAdapter: SecureStorageAdapter = {
  async getRefreshToken() {
    const { value } = await Preferences.get({ key: 'refresh_token' });
    return value;
  },
  async setRefreshToken(token) {
    await Preferences.set({ key: 'refresh_token', value: token });
  },
  async clearRefreshToken() {
    await Preferences.remove({ key: 'refresh_token' });
  }
};

export interface BiometricLoginAdapter {
  isAvailable(): Promise<boolean>;
  authenticate(reason: string): Promise<boolean>;
}
