import type { ReactNode } from 'react';
import type { MobileViewportState } from '../hooks/useMobileLandscape';

interface MobileLandscapeStageProps {
  viewport: MobileViewportState;
  children: ReactNode;
}

/** Keep the app in the device's real orientation; never rotate a portrait canvas. */
export function MobileLandscapeStage({
  viewport: _viewport,
  children,
}: MobileLandscapeStageProps) {
  return <div className="relative min-h-[100svh] w-full overflow-x-clip">{children}</div>;
}
