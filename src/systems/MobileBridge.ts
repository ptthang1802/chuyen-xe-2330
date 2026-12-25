import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { ScreenOrientation } from '@capacitor/screen-orientation';

type OrientationListener = (isPortraitOnMobile: boolean) => void;

class MobileBridgeImpl {
  private listeners = new Set<OrientationListener>();
  private portraitState = false;
  private initialized = false;

  isTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return (
      Capacitor.isNativePlatform() ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      window.matchMedia('(pointer: coarse)').matches
    );
  }

  isNativeAndroid(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  }

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    const handleCheck = () => {
      const mobileViewport = window.innerWidth < 760 || this.isTouchDevice();
      const isPortrait = window.innerHeight > window.innerWidth * 1.05;
      const next = mobileViewport && isPortrait;
      if (next !== this.portraitState) {
        this.portraitState = next;
        for (const cb of this.listeners) cb(next);
      }
    };

    window.addEventListener('resize', handleCheck, { passive: true });
    window.addEventListener('orientationchange', handleCheck, { passive: true });
    handleCheck();

    if (Capacitor.isNativePlatform()) {
      void this.applyNativeImmersive();
    }
  }

  onPortraitChange(listener: OrientationListener): () => void {
    this.listeners.add(listener);
    listener(this.portraitState);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private async applyNativeImmersive(): Promise<void> {
    try {
      await StatusBar.setOverlaysWebView({ overlay: true });
      await StatusBar.setStyle({ style: Style.Dark });
      await StatusBar.hide();
    } catch {
      // Non-fatal on devices/browsers without StatusBar plugin
    }
    try {
      await ScreenOrientation.lock({ orientation: 'landscape' });
    } catch {
      // Non-fatal if orientation lock is denied
    }
  }

  async enterImmersiveLandscape(): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      await this.applyNativeImmersive();
      return;
    }

    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch {
      // Fullscreen may be blocked on iOS Safari or without direct gesture
    }

    try {
      const orientationApi = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      if (orientationApi && typeof orientationApi.lock === 'function') {
        await orientationApi.lock('landscape');
      }
    } catch {
      // Silently ignore unsupported browser orientation lock
    }
  }
}

export const MobileBridge = new MobileBridgeImpl();
