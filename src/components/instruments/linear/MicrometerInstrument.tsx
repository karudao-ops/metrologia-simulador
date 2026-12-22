'use client';

import type { InstrumentRenderProps } from '@/domain/types';
import { MicrometerCadView } from '@/components/instruments/linear/MicrometerCadView';

/**
 * Delegates all 8 Micrometer variants (External, Internal, Depth × Analog/Vernier/Digital)
 * to the unified SolidWorks CAD-modeled MicrometerCadView.
 */
export function MicrometerInstrument(props: InstrumentRenderProps) {
  return <MicrometerCadView {...props} />;
}
