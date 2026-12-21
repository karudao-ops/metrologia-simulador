export type InstrumentCategory = 'linear' | 'comparison' | 'angular' | 'level';

export type InstrumentId =
  | 'caliper'
  | 'micrometer'
  | 'height-gauge'
  | 'ruler-tape'
  | 'bore-gauge'
  | 'dial-indicator'
  | 'dial-test-indicator'
  | 'roughness-tester'
  | 'protractor'
  | 'bevel-protractor'
  | 'spirit-level'
  | 'digital-inclinometer';

export type MeasurementUnit =
  | 'mm'
  | 'in'
  | 'in-frac'
  | 'deg'
  | 'dms'
  | 'um'
  | 'mm/m'
  | 'percent';

export type InstrumentTechnology = 'analog' | 'digital';

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export type SessionMode = 'free' | 'exercise' | 'learn';

export type DefectType =
  | 'none'
  | 'ovality'
  | 'taper'
  | 'flatness'
  | 'runout'
  | 'roughness';

export interface InstrumentVariantSpec {
  id: string;
  label: string;
  shortLabel: string;
  technology: InstrumentTechnology;
  /** Minimum measurable value in canonical base unit */
  min: number;
  /** Maximum measurable value in canonical base unit */
  max: number;
  /** Resolution in the variant's primary display unit */
  resolution: number;
  /** Step in canonical base unit for quantization */
  canonicalStep: number;
  defaultUnit: MeasurementUnit;
  supportedUnits: MeasurementUnit[];
  supportsZero?: boolean;
  supportsPreset?: boolean;
  supportsOrigin?: boolean;
  supportsHold?: boolean;
  supportsParallax?: boolean;
  supportsCosineError?: boolean;
  supportsRocking?: boolean;
  supportsTolerance?: boolean;
  /** Sub-type metadata (e.g., micrometer external/internal/depth, ruler/tape) */
  subtype?: 'external' | 'internal' | 'depth' | 'ruler' | 'tape';
  /** Number of vernier divisions if analog vernier */
  vernierDivisions?: number;
  /** Sensitivity in mm/m per division for spirit level */
  sensitivityMmPerM?: number;
}

export interface InstrumentCatalogEntry {
  id: InstrumentId;
  category: InstrumentCategory;
  name: string;
  shortName: string;
  summary: string;
  canonicalUnit: MeasurementUnit;
  defaultVariantId: string;
  variants: InstrumentVariantSpec[];
  supportedDefects: DefectType[];
  defaultRawValue: number;
}

export interface WorkpieceDefectConfig {
  type: DefectType;
  /** Magnitude in canonical unit (mm for geometry defects, um for roughness variation) */
  amplitude: number;
}

export interface VirtualWorkpiece {
  id: string;
  name: string;
  description: string;
  /** Nominal dimension in instrument canonical unit */
  nominal: number;
  /** Lower tolerance deviation from nominal (e.g., -0.05) */
  toleranceLower: number;
  /** Upper tolerance deviation from nominal (e.g., +0.05) */
  toleranceUpper: number;
  /** Actual manufactured base offset from nominal */
  baseDeviation: number;
  /** Length along Z/X axis in mm for taper/flatness/roughness */
  lengthMm: number;
  defect: WorkpieceDefectConfig;
  /** Roughness target Ra in micrometers when applicable */
  roughnessRaUm?: number;
  /** Roughness profile Rz/Ra ratio (typically 4.0 to 6.5) */
  roughnessRzRatio?: number;
}

export interface InstrumentState {
  instrumentId: InstrumentId;
  variantId: string;
  /** Physical position/measurement in the instrument's canonical base unit */
  rawValue: number;
  unit: MeasurementUnit;
  /** Relative zero offset in canonical base unit (ZERO button / dial bezel rotation) */
  zeroOffset: number;
  /** Preset reference value in canonical unit (Height gauge PRESET / Bore gauge master ring) */
  presetValue: number;
  /** Origin retention value in canonical unit (Digital micrometer ORIGIN) */
  originValue: number;
  isPoweredOn: boolean;
  isHeld: boolean;
  heldValue: number | null;
  /** Viewing angle in degrees (-25 to +25) for analog parallax simulation */
  parallaxAngleDeg: number;
  /** Lever probe inclination in degrees (0 to 30) for dial test indicator cosine error */
  cosineAngleDeg: number;
  /** Bore gauge rocking angle in degrees (-12 to +12) */
  rockAngleDeg: number;
  /** Virtual workpiece rotation in degrees (0 to 360) */
  workpieceAngleDeg: number;
  /** Virtual workpiece axial/linear scan position in mm (0 to 100) */
  workpiecePositionMm: number;
  /** Roughness tester cutoff length lambda-c in mm */
  cutoffMm: 0.25 | 0.8 | 2.5;
  /** Pass/fail tolerance limits for comparison instruments (in canonical unit) */
  toleranceLower: number;
  toleranceUpper: number;
  /** Tape measure hook mode */
  tapeMode: 'external' | 'internal';
  /** Spirit level inspection base length in mm */
  levelBaseLengthMm: number;
  /** Whether the analog zoom magnifier is enabled */
  magnifierOpen: boolean;
  /** Whether workpiece contact coupling is active */
  coupledToWorkpiece: boolean;
}

export interface ReadingBreakdown {
  /** Integer/main scale reading before vernier/thimble */
  mainScale: number;
  /** Fractional or vernier component */
  vernierValue: number;
  /** Index of the aligned vernier graduation (0..N-1) */
  vernierIndex: number;
  /** Thimble divisions (0..49) for micrometers */
  thimbleDivisions?: number;
  /** Whether the 0.5 mm half-graduation is visible on micrometer sleeve */
  halfMmVisible?: boolean;
  /** Revolution count for dial indicator */
  revolutions?: number;
  /** Main pointer divisions (0..99 or -40..+40) */
  dialDivisions?: number;
  /** Displaced graduations on spirit level bubble */
  bubbleDivisions?: number;
  /** Parallax shift applied in active unit */
  parallaxShift: number;
  /** Cosine factor (1 / cos(theta)) for dial test indicator */
  cosineFactor?: number;
  /** Human-readable step-by-step decomposition in Portuguese */
  steps: string[];
}

export interface InstrumentReading {
  instrumentId: InstrumentId;
  variantId: string;
  /** True quantized reading in active display unit */
  trueValue: number;
  /** Apparent reading as perceived by the student (with parallax / cosine / rock) */
  apparentValue: number;
  /** True quantized reading in canonical base unit */
  canonicalTrueValue: number;
  /** Apparent reading in canonical base unit */
  canonicalApparentValue: number;
  unit: MeasurementUnit;
  resolution: number;
  formattedTrue: string;
  formattedApparent: string;
  isOutOfRange: boolean;
  rangeWarning?: string;
  passFailStatus?: 'pass' | 'fail-low' | 'fail-high';
  secondaryMetrics: Record<string, number | string>;
  breakdown: ReadingBreakdown;
}

export interface GuidedDemoStep {
  title: string;
  description: string;
  highlightPart: string;
  targetStatePatch?: Partial<InstrumentState>;
}

export interface InstrumentLesson {
  instrumentId: InstrumentId;
  principle: string;
  readingSteps: string[];
  errorSources: Array<{
    title: string;
    detail: string;
  }>;
  guidedDemo: {
    intro: string;
    demoVariantId: string;
    demoRawValue: number;
    steps: GuidedDemoStep[];
  };
}

export interface ExercisePrompt {
  id: string;
  instrumentId: InstrumentId;
  variantId: string;
  category: InstrumentCategory;
  difficulty: DifficultyLevel;
  title: string;
  instructions: string;
  unit: MeasurementUnit;
  /** Expected value to be submitted by student in `unit` */
  expectedValue: number;
  /** Formatted reference answer */
  formattedExpected: string;
  /** Allowed reading tolerance (typically 0.5 to 1 resolution step depending on difficulty) */
  gradingTolerance: number;
  /** Initial state applied to the instrument for this exercise */
  initialState: Partial<InstrumentState>;
  /** Virtual workpiece attached to this exercise */
  workpiece: VirtualWorkpiece;
  /** Whether the student must also judge workpiece conformity (Passa / Não-Passa) */
  requiresConformityCheck: boolean;
  /** True conformity status of the workpiece */
  expectedConformity: 'pass' | 'fail';
  /** Hint text if student asks for help */
  hint: string;
}

export interface EvaluationSubmission {
  rawInput: string;
  declaredConformity?: 'pass' | 'fail';
}

export interface EvaluationResult {
  isValidInput: boolean;
  validationError?: string;
  submittedValue: number | null;
  referenceValue: number;
  formattedReference: string;
  formattedSubmitted: string;
  absoluteError: number;
  relativeErrorPercent: number;
  isWithinReadingTolerance: boolean;
  conformityCorrect?: boolean;
  isPassed: boolean;
  score: number;
  diagnostics: string[];
  summary: string;
}

export interface PerformanceRecord {
  id: string;
  timestamp: string;
  instrumentId: InstrumentId;
  variantId: string;
  category: InstrumentCategory;
  difficulty: DifficultyLevel;
  unit: MeasurementUnit;
  expectedValue: number;
  submittedValue: number;
  absoluteError: number;
  isPassed: boolean;
  score: number;
}

export interface HistoryStorageState {
  version: number;
  records: PerformanceRecord[];
}

export interface HistoryLoadResult {
  records: PerformanceRecord[];
  corruptedCount: number;
  wasRecovered: boolean;
  warningMessage?: string;
}

export interface InstrumentStats {
  instrumentId: InstrumentId;
  attempts: number;
  passed: number;
  accuracyPercent: number;
  averageScore: number;
  averageAbsoluteError: number;
}

export interface CategoryStats {
  category: InstrumentCategory;
  attempts: number;
  passed: number;
  accuracyPercent: number;
  averageScore: number;
}

export interface InstrumentRenderProps {
  variant: InstrumentVariantSpec;
  state: InstrumentState;
  reading: InstrumentReading;
  workpiece: VirtualWorkpiece;
  /** Hide true reading overlays when student is taking a graded exercise */
  hideAnswerHints: boolean;
  onStateChange: (patch: Partial<InstrumentState>) => void;
}
