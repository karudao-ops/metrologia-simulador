import { getInstrumentVariant } from '../catalog';
import type {
  InstrumentReading,
  InstrumentState,
  VirtualWorkpiece,
} from '../types';
import {
  computeBevelProtractorReading,
  computeProtractorReading,
} from './angular';
import { computeBoreGaugeReading } from './boreGauge';
import { computeCaliperReading } from './caliper';
import { computeDialIndicatorReading } from './dialIndicator';
import { computeDialTestIndicatorReading } from './dialTestIndicator';
import { computeHeightGaugeReading } from './heightGauge';
import {
  computeDigitalInclinometerReading,
  computeSpiritLevelReading,
} from './level';
import { computeMicrometerReading } from './micrometer';
import {
  computeRoughnessReading,
  generateRoughnessProfile,
  ISO_ROUGHNESS_STANDARDS,
  type RoughnessStandard,
} from './roughnessTester';
import { computeRulerTapeReading } from './rulerTape';

/**
 * Dispatch an `InstrumentState` to its corresponding pure metrology engine
 * using the variant specification registered in `INSTRUMENT_CATALOG`.
 */
export function computeInstrumentReading(
  state: InstrumentState,
  workpiece?: VirtualWorkpiece
): InstrumentReading {
  const variant = getInstrumentVariant(state.instrumentId, state.variantId);

  switch (state.instrumentId) {
    case 'caliper':
      return computeCaliperReading(state, variant);
    case 'micrometer':
      return computeMicrometerReading(state, variant);
    case 'height-gauge':
      return computeHeightGaugeReading(state, variant);
    case 'ruler-tape':
      return computeRulerTapeReading(state, variant);
    case 'bore-gauge':
      return computeBoreGaugeReading(state, variant);
    case 'dial-indicator':
      return computeDialIndicatorReading(state, variant);
    case 'dial-test-indicator':
      return computeDialTestIndicatorReading(state, variant);
    case 'roughness-tester':
      return computeRoughnessReading(state, variant, workpiece);
    case 'protractor':
      return computeProtractorReading(state, variant);
    case 'bevel-protractor':
      return computeBevelProtractorReading(state, variant);
    case 'spirit-level':
      return computeSpiritLevelReading(state, variant);
    case 'digital-inclinometer':
      return computeDigitalInclinometerReading(state, variant);
    default: {
      const exhaustiveCheck: never = state.instrumentId;
      throw new Error(`Instrumento não suportado: ${String(exhaustiveCheck)}`);
    }
  }
}

export {
  computeBoreGaugeReading,
  computeBevelProtractorReading,
  computeCaliperReading,
  computeDialIndicatorReading,
  computeDialTestIndicatorReading,
  computeDigitalInclinometerReading,
  computeHeightGaugeReading,
  computeMicrometerReading,
  computeProtractorReading,
  computeRoughnessReading,
  computeRulerTapeReading,
  computeSpiritLevelReading,
  generateRoughnessProfile,
  ISO_ROUGHNESS_STANDARDS,
  type RoughnessStandard,
};
