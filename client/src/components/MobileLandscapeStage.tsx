import type { ReactNode } from 'react';
import type { MobileViewportState } from '../hooks/useMobileLandscape';

interface MobileLandscapeStageProps {
  viewport: MobileViewportState;
  children: ReactNode;
}

/**
 * On portrait phones (only when explicitly enabled), rotates the entire
 * app stage 90deg into a crisp 100dvh x 100dvw landscape canvas so the card
 * table opens directly in landscape as soon as a phone visits the LAN URL.
 * When the phone is physically rotated to landscape, rotation turns off cleanly.
 */
export function MobileLandscapeStage({
  viewport,
  children,
}: MobileLandscapeStageProps) {
  if (!viewport.isCssRotatedLandscape) {
    return (
      <div className="relative min-h-[100svh] w-full overflow-x-clip">
        {children}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#193f2e]">
      <div
        className="table-felt custom-scrollbar absolute top-1/2 left-1/2 overflow-x-hidden overflow-y-auto"
        style={{
          width: '100dvh',
          height: '100dvw',
          transform: 'translate(-50%, -50%) rotate(90deg)',
          transformOrigin: 'center center',
        }}
      >
        {children}
      </div>
    </div>
  );
}
