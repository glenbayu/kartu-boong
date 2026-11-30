import { useCallback, useEffect, useState } from 'react';

export interface MobileViewportState {
  width: number;
  height: number;
  isMobileViewport: boolean;
  isPortraitPhone: boolean;
  isNativeLandscapePhone: boolean;
  autoLandscapeEnabled: boolean;
  isCssRotatedLandscape: boolean;
  isCompactLandscape: boolean;
  isFullscreen: boolean;
  toggleAutoLandscape: () => void;
  requestLandscapeFullscreen: () => Promise<void>;
}

export function useMobileLandscape(): MobileViewportState {
  const [size, setSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  useEffect(() => {
    const updateSize = () => {
      setSize({ width: window.innerWidth, height: window.innerHeight });
    };
    const updateFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      updateSize();
    };

    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);
    document.addEventListener('fullscreenchange', updateFullscreen);

    return () => {
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
      document.removeEventListener('fullscreenchange', updateFullscreen);
    };
  }, []);

  const minDim = Math.min(size.width, size.height);
  const maxDim = Math.max(size.width, size.height);
  // Covers phones (e.g., 334x691, 375x667, 390x844, 412x915, 844x390) without affecting desktop/iPad
  const isMobileViewport = minDim <= 540 && maxDim <= 1024;
  const isPortraitPhone = isMobileViewport && size.height > size.width;
  const isNativeLandscapePhone = isMobileViewport && size.width >= size.height;

  // Never fake landscape by rotating a portrait page with CSS. Use the phone's
  // actual orientation so the viewport and touch coordinates remain natural.
  const isCssRotatedLandscape = false;
  const isCompactLandscape = isNativeLandscapePhone;

  const toggleAutoLandscape = useCallback(() => {
    void (async () => {
      try {
        const rootEl = document.documentElement;
        if (!document.fullscreenElement && rootEl.requestFullscreen) {
          await rootEl.requestFullscreen();
        }
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>;
        };
        await orientation?.lock?.('landscape');
      } catch {
        // Some browsers (notably iOS Safari) require the user to rotate manually.
      }
    })();
  }, []);

  const requestLandscapeFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      const rootEl = document.documentElement;
      if (rootEl.requestFullscreen) {
        await rootEl.requestFullscreen();
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // iOS Safari or desktop browsers may reject orientation.lock; CSS auto-landscape still works seamlessly
    }
  }, []);

  return {
    width: size.width,
    height: size.height,
    isMobileViewport,
    isPortraitPhone,
    isNativeLandscapePhone,
    autoLandscapeEnabled: false,
    isCssRotatedLandscape,
    isCompactLandscape,
    isFullscreen,
    toggleAutoLandscape,
    requestLandscapeFullscreen,
  };
}
