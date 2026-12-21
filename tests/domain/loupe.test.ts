import { describe, expect, it } from 'vitest';
import {
  computeLinearScaleLoupeViewport,
  computeRadialLoupeViewport,
  computeVernierLoupeViewport,
} from '@/domain/loupe';

describe('computeVernierLoupeViewport', () => {
  describe('Paquímetro 0,05 mm (span = 39 mm, 20 divisões)', () => {
    const baseParams = {
      vernierSpan: 39,
      vernierDivisions: 20,
      viewportPx: 760,
      minPxPerVernierTick: 12,
      marginUnits: 3.5,
    };

    it('frames zero, coincidence, and vernier end cleanly for reported and extreme readings', () => {
      const cases = [
        { label: '0,00 mm (início da faixa)', zeroPos: 0, alignedIndex: 0 },
        { label: '27,00 mm (caso reportado, traço 0)', zeroPos: 27.0, alignedIndex: 0 },
        { label: '24,65 mm (traço 13)', zeroPos: 24.65, alignedIndex: 13 },
        { label: '149,95 mm (traço 19)', zeroPos: 149.95, alignedIndex: 19 },
        { label: '150,00 mm (fim da faixa, traço 0)', zeroPos: 150.0, alignedIndex: 0 },
      ];

      for (const tc of cases) {
        const vp = computeVernierLoupeViewport({
          ...baseParams,
          zeroPos: tc.zeroPos,
          alignedIndex: tc.alignedIndex,
        });

        expect(vp.mode, tc.label).toBe('single');
        expect(vp.single, tc.label).toBeDefined();
        const single = vp.single!;
        expect(single.zeroPx, tc.label).toBeGreaterThanOrEqual(16);
        expect(single.zeroPx, tc.label).toBeLessThanOrEqual(744);
        expect(single.coincidentPx, tc.label).toBeGreaterThanOrEqual(16);
        expect(single.coincidentPx, tc.label).toBeLessThanOrEqual(744);
        expect(single.vernierEndPx, tc.label).toBeGreaterThanOrEqual(single.zeroPx);
        expect(single.vernierEndPx, tc.label).toBeLessThanOrEqual(744);
        expect(vp.coincidentUnit, tc.label).toBeCloseTo(
          tc.zeroPos + tc.alignedIndex * (39 / 20),
          8
        );
        expect(vp.vernierEndUnit, tc.label).toBeCloseTo(tc.zeroPos + 39, 8);
      }
    });

    it('never clips zero, coincidence, or vernier end for EVERY alignedIndex from 0 to 20', () => {
      const anchorPositions = [0, 27, 74.5, 149.05, 150];

      for (const basePos of anchorPositions) {
        for (let alignedIndex = 0; alignedIndex <= 20; alignedIndex += 1) {
          const zeroPos = basePos + (alignedIndex % 20) * 0.05;
          const vp = computeVernierLoupeViewport({
            ...baseParams,
            zeroPos,
            alignedIndex,
          });

          expect(vp.mode).toBe('single');
          const single = vp.single!;
          expect(single.zeroPx).toBeGreaterThanOrEqual(16);
          expect(single.zeroPx).toBeLessThanOrEqual(744);
          expect(single.coincidentPx).toBeGreaterThanOrEqual(16);
          expect(single.coincidentPx).toBeLessThanOrEqual(744);
          expect(single.vernierEndPx).toBeLessThanOrEqual(744);
          expect(single.unitToPx(vp.coincidentUnit)).toBeCloseTo(single.coincidentPx, 8);
        }
      }
    });
  });

  describe('Paquímetro 1/128" (span = 7/16" = 11,1125 mm, 8 divisões) e 0,001" (span = 1,225" = 31,115 mm, 25 divisões)', () => {
    it('keeps zero, coincidence, and vernier end inside bounds across all 8 divisions of 1/128"', () => {
      const spanMm = (7 / 16) * 25.4; // 11.1125 mm
      const viewportPx = 760;
      const boundariesMm = [0, 12.7, 76.2, 152.4];

      for (const baseMm of boundariesMm) {
        for (let alignedIndex = 0; alignedIndex <= 8; alignedIndex += 1) {
          const vp = computeVernierLoupeViewport({
            zeroPos: baseMm + alignedIndex * (25.4 / 128),
            vernierSpan: spanMm,
            vernierDivisions: 8,
            alignedIndex,
            viewportPx,
            minPxPerVernierTick: 12,
            marginUnits: 2.0,
          });

          expect(vp.mode).toBe('single');
          const single = vp.single!;
          expect(single.zeroPx).toBeGreaterThanOrEqual(16);
          expect(single.zeroPx).toBeLessThanOrEqual(viewportPx - 16);
          expect(single.coincidentPx).toBeGreaterThanOrEqual(16);
          expect(single.coincidentPx).toBeLessThanOrEqual(viewportPx - 16);
          expect(single.vernierEndPx).toBeLessThanOrEqual(viewportPx - 16);
        }
      }
    });

    it('keeps zero, coincidence, and vernier end inside bounds across all 25 divisions of 0,001"', () => {
      const spanMm = 1.225 * 25.4; // 31.115 mm
      const viewportPx = 760;
      const boundariesMm = [0, 18.8468, 76.2, 152.4];

      for (const baseMm of boundariesMm) {
        for (let alignedIndex = 0; alignedIndex <= 25; alignedIndex += 1) {
          const vp = computeVernierLoupeViewport({
            zeroPos: baseMm + alignedIndex * 0.0254,
            vernierSpan: spanMm,
            vernierDivisions: 25,
            alignedIndex,
            viewportPx,
            minPxPerVernierTick: 12,
            marginUnits: 3.0,
          });

          expect(vp.mode).toBe('single');
          const single = vp.single!;
          expect(single.zeroPx).toBeGreaterThanOrEqual(16);
          expect(single.zeroPx).toBeLessThanOrEqual(viewportPx - 16);
          expect(single.coincidentPx).toBeGreaterThanOrEqual(16);
          expect(single.coincidentPx).toBeLessThanOrEqual(viewportPx - 16);
          expect(single.vernierEndPx).toBeLessThanOrEqual(viewportPx - 16);
        }
      }
    });
  });

  describe('Paquímetro 0,02 mm e Traçador de Altura 0,02 mm (span = 49 mm, 50 divisões)', () => {
    const dualParams = {
      vernierSpan: 49,
      vernierDivisions: 50,
      viewportPx: 760,
      minPxPerVernierTick: 20,
      marginUnits: 3.5,
    };

    it('switches to dual synchronized mode and frames zero cleanly across caliper and height-gauge ranges', () => {
      const positions = [0, 27.0, 78.46, 150.0, 300.0];

      for (const zeroPos of positions) {
        const alignedIndex = Math.round(((zeroPos % 1) / 0.02) % 50);
        const vp = computeVernierLoupeViewport({
          ...dualParams,
          zeroPos,
          alignedIndex,
          hideCoincidenceFocus: false,
        });

        expect(vp.mode).toBe('dual');
        expect(vp.dual).toBeDefined();
        const { zeroPane, coincidencePane } = vp.dual!;
        expect(zeroPane.zeroPx).toBeGreaterThanOrEqual(16);
        expect(zeroPane.zeroPx).toBeLessThanOrEqual(zeroPane.viewportPx - 16);
        expect(coincidencePane.isCoincidenceVisible).toBe(true);
        expect(coincidencePane.coincidentPx).toBeGreaterThanOrEqual(8);
        expect(coincidencePane.coincidentPx).toBeLessThanOrEqual(
          coincidencePane.viewportPx - 8
        );
      }
    });

    it('keeps coincidencePane visible and unclipped for EVERY alignedIndex from 0 to 50 when hideCoincidenceFocus is false', () => {
      const positions = [0, 78.0, 300.0];

      for (const basePos of positions) {
        for (let alignedIndex = 0; alignedIndex <= 50; alignedIndex += 1) {
          const vp = computeVernierLoupeViewport({
            ...dualParams,
            zeroPos: basePos + (alignedIndex % 50) * 0.02,
            alignedIndex,
            hideCoincidenceFocus: false,
          });

          expect(vp.mode).toBe('dual');
          const { zeroPane, coincidencePane } = vp.dual!;
          expect(zeroPane.zeroPx).toBeGreaterThanOrEqual(16);
          expect(zeroPane.zeroPx).toBeLessThanOrEqual(zeroPane.viewportPx - 16);
          expect(coincidencePane.isCoincidenceVisible).toBe(true);
          expect(coincidencePane.coincidentPx).toBeGreaterThanOrEqual(8);
          expect(coincidencePane.coincidentPx).toBeLessThanOrEqual(
            coincidencePane.viewportPx - 8
          );
        }
      }
    });

    it('obeys manualFocusFraction and never leaks alignedIndex when hideCoincidenceFocus is true', () => {
      const zeroPos = 78.46;

      const startVp = computeVernierLoupeViewport({
        ...dualParams,
        zeroPos,
        alignedIndex: 47,
        hideCoincidenceFocus: true,
        manualFocusFraction: 0.0,
      });
      const midVp = computeVernierLoupeViewport({
        ...dualParams,
        zeroPos,
        alignedIndex: 47,
        hideCoincidenceFocus: true,
        manualFocusFraction: 0.5,
      });
      const endVp = computeVernierLoupeViewport({
        ...dualParams,
        zeroPos,
        alignedIndex: 3,
        hideCoincidenceFocus: true,
        manualFocusFraction: 1.0,
      });

      expect(startVp.mode).toBe('dual');
      expect(midVp.mode).toBe('dual');
      expect(endVp.mode).toBe('dual');

      expect(startVp.dual!.coincidencePane.focusUnit).toBeCloseTo(zeroPos, 8);
      expect(midVp.dual!.coincidencePane.focusUnit).toBeCloseTo(zeroPos + 49 * 0.5, 8);
      expect(endVp.dual!.coincidencePane.focusUnit).toBeCloseTo(zeroPos + 49, 8);

      // Comparing two completely different alignedIndex values at the same zeroPos & manualFocusFraction
      // must produce identical coincidence-pane window bounds (zero answer leakage)
      const hiddenLow = computeVernierLoupeViewport({
        ...dualParams,
        zeroPos,
        alignedIndex: 2,
        hideCoincidenceFocus: true,
        manualFocusFraction: 0.35,
      });
      const hiddenHigh = computeVernierLoupeViewport({
        ...dualParams,
        zeroPos,
        alignedIndex: 48,
        hideCoincidenceFocus: true,
        manualFocusFraction: 0.35,
      });

      expect(hiddenLow.dual!.coincidencePane.focusUnit).toBe(
        hiddenHigh.dual!.coincidencePane.focusUnit
      );
      expect(hiddenLow.dual!.coincidencePane.minUnit).toBe(
        hiddenHigh.dual!.coincidencePane.minUnit
      );
      expect(hiddenLow.dual!.coincidencePane.maxUnit).toBe(
        hiddenHigh.dual!.coincidencePane.maxUnit
      );
      expect(hiddenLow.dual!.coincidencePane.pxPerUnit).toBe(
        hiddenHigh.dual!.coincidencePane.pxPerUnit
      );
    });
  });

  describe("Goniômetro Universal 5' (span = 23°, 12 divisões)", () => {
    const gonioParams = {
      vernierSpan: 23,
      vernierDivisions: 12,
      viewportPx: 760,
      minPxPerVernierTick: 12,
      marginUnits: 2.5,
    };

    it("frames 0° and the full 0'–60' vernier span for key angles and all 12 divisions", () => {
      const keyAngles = [
        { label: "0° 00'", zeroPos: 0, alignedIndex: 0 },
        { label: "37° 25'", zeroPos: 37 + 25 / 60, alignedIndex: 5 },
        { label: "89° 55'", zeroPos: 89 + 55 / 60, alignedIndex: 11 },
        { label: "90° 00'", zeroPos: 90, alignedIndex: 0 },
      ];

      for (const tc of keyAngles) {
        const vp = computeVernierLoupeViewport({
          ...gonioParams,
          zeroPos: tc.zeroPos,
          alignedIndex: tc.alignedIndex,
        });

        expect(vp.mode, tc.label).toBe('single');
        const single = vp.single!;
        expect(single.zeroPx, tc.label).toBeGreaterThanOrEqual(16);
        expect(single.zeroPx, tc.label).toBeLessThanOrEqual(744);
        expect(single.coincidentPx, tc.label).toBeGreaterThanOrEqual(16);
        expect(single.coincidentPx, tc.label).toBeLessThanOrEqual(744);
        expect(single.vernierEndPx, tc.label).toBeLessThanOrEqual(744);
      }

      for (let alignedIndex = 0; alignedIndex <= 12; alignedIndex += 1) {
        const vp = computeVernierLoupeViewport({
          ...gonioParams,
          zeroPos: 37 + (alignedIndex * 5) / 60,
          alignedIndex,
        });

        expect(vp.mode).toBe('single');
        const single = vp.single!;
        expect(single.zeroPx).toBeGreaterThanOrEqual(16);
        expect(single.coincidentPx).toBeGreaterThanOrEqual(16);
        expect(single.coincidentPx).toBeLessThanOrEqual(744);
        expect(single.vernierEndPx).toBeLessThanOrEqual(744);
      }
    });
  });
});

describe('computeLinearScaleLoupeViewport', () => {
  it('keeps targetPx comfortably inside [0, viewportPx] for Ruler and Tape Measure at all extremes', () => {
    const rulerCases = [
      { targetUnit: 0, scaleMin: 0, scaleMax: 300, halfSpanUnits: 12, viewportPx: 420 },
      { targetUnit: 64.5, scaleMin: 0, scaleMax: 300, halfSpanUnits: 12, viewportPx: 420 },
      { targetUnit: 300, scaleMin: 0, scaleMax: 300, halfSpanUnits: 12, viewportPx: 420 },
      { targetUnit: 0, scaleMin: 0, scaleMax: 3000, halfSpanUnits: 25, viewportPx: 420 },
      { targetUnit: 64.5, scaleMin: 0, scaleMax: 3000, halfSpanUnits: 25, viewportPx: 420 },
      { targetUnit: 300, scaleMin: 0, scaleMax: 3000, halfSpanUnits: 25, viewportPx: 420 },
      { targetUnit: 3000, scaleMin: 0, scaleMax: 3000, halfSpanUnits: 25, viewportPx: 420 },
    ];

    for (const tc of rulerCases) {
      const vp = computeLinearScaleLoupeViewport(tc);
      expect(vp.targetPx).toBeGreaterThan(0);
      expect(vp.targetPx).toBeLessThan(tc.viewportPx);
      expect(vp.targetPx).toBeGreaterThanOrEqual(tc.viewportPx * 0.15);
      expect(vp.targetPx).toBeLessThanOrEqual(tc.viewportPx * 0.85);
      expect(vp.unitToPx(tc.targetUnit)).toBeCloseTo(vp.targetPx, 8);
    }
  });

  it('keeps targetPx comfortably inside [0, viewportPx] for Micrometer (0..25 mm) and Spirit Level (-10..+10 div)', () => {
    const microCases = [0, 12.73, 25];
    for (const targetUnit of microCases) {
      const vp = computeLinearScaleLoupeViewport({
        targetUnit,
        halfSpanUnits: 3.5,
        scaleMin: 0,
        scaleMax: 25,
        viewportPx: 360,
      });

      expect(vp.targetPx).toBeGreaterThanOrEqual(360 * 0.15);
      expect(vp.targetPx).toBeLessThanOrEqual(360 * 0.85);
    }

    const levelCases = [-10, 0, 10];
    for (const targetUnit of levelCases) {
      const vp = computeLinearScaleLoupeViewport({
        targetUnit,
        halfSpanUnits: 4,
        scaleMin: -10,
        scaleMax: 10,
        viewportPx: 340,
      });

      expect(vp.targetPx).toBeGreaterThanOrEqual(340 * 0.15);
      expect(vp.targetPx).toBeLessThanOrEqual(340 * 0.85);
    }
  });
});

describe('computeRadialLoupeViewport', () => {
  it('centers unbounded pointers for Dial Indicator and Bore Gauge without clipping', () => {
    const dialAngles = [0, 90, 180, 270, 356.4];

    for (const pointerAngleDeg of dialAngles) {
      const dialVp = computeRadialLoupeViewport({
        pointerAngleDeg,
        visibleArcDeg: 40,
      });
      expect(Math.abs(dialVp.pointerOffsetDeg)).toBeLessThanOrEqual(20);
      expect(dialVp.pointerOffsetDeg).toBeCloseTo(0, 8);
      expect(dialVp.endAngleDeg - dialVp.startAngleDeg).toBeCloseTo(40, 8);

      const boreVp = computeRadialLoupeViewport({
        pointerAngleDeg,
        visibleArcDeg: 44,
      });
      expect(Math.abs(boreVp.pointerOffsetDeg)).toBeLessThanOrEqual(22);
      expect(boreVp.endAngleDeg - boreVp.startAngleDeg).toBeCloseTo(44, 8);
    }
  });

  it('never clips Dial Test Indicator (-144°, 0°, +144°) or bounded Protractor (0°, 47°, 180°)', () => {
    for (const pointerAngleDeg of [-144, 0, 144]) {
      const dtiVp = computeRadialLoupeViewport({
        pointerAngleDeg,
        visibleArcDeg: 40,
        minAngleDeg: -144,
        maxAngleDeg: 144,
      });
      expect(Math.abs(dtiVp.pointerOffsetDeg)).toBeLessThanOrEqual(20);
      expect(dtiVp.endAngleDeg - dtiVp.startAngleDeg).toBeCloseTo(40, 8);
    }

    for (const pointerAngleDeg of [0, 47, 180]) {
      const protractorVp = computeRadialLoupeViewport({
        pointerAngleDeg,
        visibleArcDeg: 36,
        minAngleDeg: 0,
        maxAngleDeg: 180,
      });
      expect(Math.abs(protractorVp.pointerOffsetDeg)).toBeLessThanOrEqual(18);
      expect(protractorVp.endAngleDeg - protractorVp.startAngleDeg).toBeCloseTo(36, 8);
    }

    // Exact interior reading stays centered on pointer
    const midProtractor = computeRadialLoupeViewport({
      pointerAngleDeg: 47,
      visibleArcDeg: 36,
      minAngleDeg: 0,
      maxAngleDeg: 180,
    });
    expect(midProtractor.centerAngleDeg).toBe(47);
    expect(midProtractor.pointerOffsetDeg).toBe(0);
  });
});
