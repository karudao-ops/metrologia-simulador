import type {
  EvaluationResult,
  EvaluationSubmission,
  InstrumentId,
  MeasurementUnit,
} from './types';
import { formatBrazilianNumber, formatMeasurement } from './units';

export type ParseMeasurementResult =
  | { ok: true; value: number }
  | { ok: false; error: string };

export interface EvaluationTarget {
  instrumentId: InstrumentId;
  variantId: string;
  unit: MeasurementUnit;
  expectedValue: number;
  resolution: number;
  min: number;
  max: number;
  gradingTolerance: number;
  requiresConformityCheck: boolean;
  expectedConformity: 'pass' | 'fail';
  apparentValue?: number;
  parallaxAngleDeg?: number;
  cosineAngleDeg?: number;
  rockAngleDeg?: number;
}

/**
 * Normalize typography variants commonly typed or pasted by students
 * (Unicode minus, smart quotes, ordinal degree sign, non-breaking spaces).
 */
function normalizeRawText(rawInput: string): string {
  return rawInput
    .replace(/[\u00A0\u2000-\u200B]/g, ' ')
    .replace(/[−–—]/g, '-')
    .replace(/[″“”]/g, '"')
    .replace(/[′‘’´]/g, "'")
    .replace(/º/g, '°')
    .trim();
}

/**
 * Parse a decimal number supporting both Brazilian comma (24,65) and dot (24.65).
 * Rejects malformed separators, NaN, Infinity, or trailing garbage.
 */
function parseStrictDecimal(token: string): ParseMeasurementResult {
  const cleaned = token.trim();
  if (!cleaned) {
    return { ok: false, error: 'Informe um valor numérico válido.' };
  }

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  let canonical = cleaned;
  if (hasComma && hasDot) {
    // Allow unambiguous Brazilian thousands format (e.g. 1.250,5), reject ambiguous mixes like 24.65,1.
    if (/^[+-]?\d{1,3}(\.\d{3})+,\d+$/.test(cleaned)) {
      canonical = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      return {
        ok: false,
        error: 'Formato numérico ambíguo. Use vírgula (ex.: 24,65) ou ponto (ex.: 24.65) como separador decimal.',
      };
    }
  } else if (hasComma) {
    // Reject multiple commas like 24,6,5
    if (cleaned.indexOf(',') !== cleaned.lastIndexOf(',')) {
      return { ok: false, error: 'Número inválido: há mais de uma vírgula decimal.' };
    }
    canonical = cleaned.replace(',', '.');
  } else if (hasDot) {
    // Reject multiple dots like 24.6.5
    if (cleaned.indexOf('.') !== cleaned.lastIndexOf('.')) {
      return { ok: false, error: 'Número inválido: há mais de um ponto decimal.' };
    }
  }

  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(canonical)) {
    return {
      ok: false,
      error: 'Valor inválido. Digite apenas números no formato esperado para a unidade ativa.',
    };
  }

  const parsed = Number(canonical);
  if (!Number.isFinite(parsed)) {
    return { ok: false, error: 'O valor informado não é um número finito válido.' };
  }

  return { ok: true, value: parsed };
}

/**
 * Parse fractional inch inputs such as:
 *   "1 15/128", "15/128", "1-3/16", "2\"", "-1 5/32", "1,25"
 * Rejects zero denominators, negative fractional components, and malformed fractions.
 */
function parseFractionalInchInput(normalized: string): ParseMeasurementResult {
  // Strip optional trailing inch suffix (", pol, in)
  const stripped = normalized
    .replace(/\s*(pol\.?|in\.?|")$/i, '')
    .trim();

  if (!stripped) {
    return { ok: false, error: 'Informe uma medida em polegadas fracionárias (ex.: 1 15/128 ou 15/128).' };
  }

  // If no slash is present, parse as whole or decimal inches (e.g. "2" or "1,5")
  if (!stripped.includes('/')) {
    return parseStrictDecimal(stripped);
  }

  // Reject multiple slashes (e.g. 1/2/3)
  if (stripped.indexOf('/') !== stripped.lastIndexOf('/')) {
    return { ok: false, error: 'Fração inválida. Use o formato "1 15/128" ou "15/128".' };
  }

  // Extract overall sign
  let sign = 1;
  let body = stripped;
  if (body.startsWith('-')) {
    sign = -1;
    body = body.slice(1).trim();
  } else if (body.startsWith('+')) {
    body = body.slice(1).trim();
  }

  if (!body) {
    return { ok: false, error: 'Fração incompleta.' };
  }

  // Match mixed fraction: "<whole> <num>/<den>" or "<whole>-<num>/<den>"
  const mixedMatch = body.match(/^(\d+)(?:\s+|-)([+-]?\d+)\s*\/\s*([+-]?\d+)$/);
  if (mixedMatch) {
    const whole = Number.parseInt(mixedMatch[1], 10);
    const num = Number.parseInt(mixedMatch[2], 10);
    const den = Number.parseInt(mixedMatch[3], 10);
    if (den === 0) {
      return { ok: false, error: 'O denominador da fração não pode ser zero.' };
    }
    if (num < 0 || den < 0) {
      return { ok: false, error: 'Numerador e denominador da parte fracionária não podem ser negativos.' };
    }
    const value = sign * (whole + num / den);
    if (!Number.isFinite(value)) {
      return { ok: false, error: 'Fração fora dos limites numéricos.' };
    }
    return { ok: true, value };
  }

  // Match pure fraction: "<num>/<den>"
  const pureMatch = body.match(/^([+-]?\d+)\s*\/\s*([+-]?\d+)$/);
  if (pureMatch) {
    const num = Number.parseInt(pureMatch[1], 10);
    const den = Number.parseInt(pureMatch[2], 10);
    if (den === 0) {
      return { ok: false, error: 'O denominador da fração não pode ser zero.' };
    }
    if (num < 0 || den < 0) {
      return { ok: false, error: 'Sinal inválido dentro da fração. Coloque o sinal apenas no início.' };
    }
    const value = sign * (num / den);
    if (!Number.isFinite(value)) {
      return { ok: false, error: 'Fração fora dos limites numéricos.' };
    }
    return { ok: true, value };
  }

  return {
    ok: false,
    error: 'Formato de polegada fracionária inválido. Exemplos aceitos: 1 15/128, 15/128, 1-3/16 ou 2".',
  };
}

/**
 * Parse Degrees / Minutes / Seconds (DMS) inputs such as:
 *   "37° 25'", "37° 25' 30\"", "37 25", "37d 25m", "37d 25m 30s", "-12° 15'"
 * Rejects negative minutes/seconds and minutes or seconds >= 60.
 */
function parseDmsInput(normalized: string): ParseMeasurementResult {
  if (!normalized) {
    return { ok: false, error: "Informe o ângulo em graus e minutos (ex.: 37° 25')." };
  }

  // Extract leading sign for the whole angle
  let sign = 1;
  let body = normalized;
  if (body.startsWith('-')) {
    sign = -1;
    body = body.slice(1).trim();
  } else if (body.startsWith('+')) {
    body = body.slice(1).trim();
  }

  if (!body) {
    return { ok: false, error: 'Ângulo incompleto.' };
  }

  // Explicit DMS notation with markers (° / d / g, ' / m, " / s)
  const hasDmsMarkers = /[°dg'ms"]/i.test(body);
  if (hasDmsMarkers) {
    const dmsRegex =
      /^(\d+(?:[.,]\d+)?)\s*(?:°|d|g)\s*(?:([+-]?\d+(?:[.,]\d+)?)\s*(?:'|m)\s*)?(?:([+-]?\d+(?:[.,]\d+)?)\s*(?:"|s)\s*)?$/i;
    const match = body.match(dmsRegex);
    if (!match) {
      return {
        ok: false,
        error: "Formato angular inválido. Use por exemplo: 37° 25', 37° 25' 30\" ou 37d 25m.",
      };
    }

    const degRes = parseStrictDecimal(match[1]);
    if (!degRes.ok) return degRes;

    const minRaw = match[2];
    const secRaw = match[3];

    // If minutes or seconds are supplied, degrees must be an integer.
    if ((minRaw !== undefined || secRaw !== undefined) && !Number.isInteger(degRes.value)) {
      return {
        ok: false,
        error: 'Quando informar minutos ou segundos, o valor de graus deve ser um número inteiro.',
      };
    }

    let minutes = 0;
    if (minRaw !== undefined) {
      const minRes = parseStrictDecimal(minRaw);
      if (!minRes.ok) return minRes;
      minutes = minRes.value;
    }

    let seconds = 0;
    if (secRaw !== undefined) {
      const secRes = parseStrictDecimal(secRaw);
      if (!secRes.ok) return secRes;
      seconds = secRes.value;
    }

    if (minutes < 0 || seconds < 0) {
      return { ok: false, error: 'Minutos e segundos não podem ser negativos.' };
    }
    if (minutes >= 60 || seconds >= 60) {
      return { ok: false, error: 'Minutos e segundos devem ser menores que 60.' };
    }
    if (secRaw !== undefined && !Number.isInteger(minutes)) {
      return { ok: false, error: 'Quando informar segundos, os minutos devem ser um número inteiro.' };
    }

    const totalDeg = sign * (degRes.value + minutes / 60 + seconds / 3600);
    return { ok: true, value: totalDeg };
  }

  // Space-separated numeric DMS (e.g. "37 25" or "37 25 30")
  const tokens = body.split(/\s+/);
  if (tokens.length === 1) {
    const dec = parseStrictDecimal(tokens[0]);
    if (!dec.ok) return dec;
    return { ok: true, value: sign * dec.value };
  }

  if (tokens.length === 2 || tokens.length === 3) {
    const degRes = parseStrictDecimal(tokens[0]);
    const minRes = parseStrictDecimal(tokens[1]);
    const secRes = tokens[2] !== undefined ? parseStrictDecimal(tokens[2]) : { ok: true as const, value: 0 };

    if (!degRes.ok || !minRes.ok || !secRes.ok) {
      return {
        ok: false,
        error: "Formato angular inválido. Exemplos aceitos: 37° 25', 37 25 ou 37d 25m.",
      };
    }

    if (!Number.isInteger(degRes.value)) {
      return {
        ok: false,
        error: 'Os graus devem ser inteiros ao separar graus e minutos por espaço.',
      };
    }
    if (minRes.value < 0 || secRes.value < 0) {
      return { ok: false, error: 'Minutos e segundos não podem ser negativos.' };
    }
    if (minRes.value >= 60 || secRes.value >= 60) {
      return { ok: false, error: 'Minutos e segundos devem ser menores que 60.' };
    }
    if (tokens.length === 3 && !Number.isInteger(minRes.value)) {
      return { ok: false, error: 'Os minutos devem ser inteiros ao informar segundos.' };
    }

    const totalDeg = sign * (degRes.value + minRes.value / 60 + secRes.value / 3600);
    return { ok: true, value: totalDeg };
  }

  return {
    ok: false,
    error: "Formato angular inválido. Use graus e minutos como 37° 25' ou 37 25.",
  };
}

/**
 * Parses a student's raw measurement string according to the active MeasurementUnit.
 * Supports Brazilian comma, decimal dot, optional unit suffixes, fractional inches, and DMS.
 */
export function parseStudentMeasurement(
  rawInput: string,
  unit: MeasurementUnit
): ParseMeasurementResult {
  if (typeof rawInput !== 'string') {
    return { ok: false, error: 'Informe um valor de leitura antes de avaliar.' };
  }

  const normalized = normalizeRawText(rawInput);
  if (!normalized) {
    return { ok: false, error: 'Informe um valor de leitura antes de avaliar.' };
  }

  if (unit === 'dms') {
    return parseDmsInput(normalized);
  }

  if (unit === 'in-frac') {
    return parseFractionalInchInput(normalized);
  }

  // Strip optional trailing unit suffix (order matters: check longer tokens like mm/m before mm).
  const stripped = normalized
    .replace(/\s*(mm\/m|µm|μm|um|mm|pol\.?|in\.?|deg|ra|"|°|%)$/i, '')
    .trim();

  if (!stripped) {
    return { ok: false, error: 'Informe o valor numérico antes da unidade.' };
  }

  return parseStrictDecimal(stripped);
}

/**
 * Evaluates a student's reading submission against the metrological reference target.
 * Computes error metrics, partial-credit score (0-100), pass/fail verdict,
 * and rich pedagogical diagnostics in Portuguese.
 */
export function evaluateMeasurement(
  target: EvaluationTarget,
  submission: EvaluationSubmission
): EvaluationResult {
  const stepMinutes =
    target.instrumentId === 'bevel-protractor' && target.variantId === 'analog-5min'
      ? 5
      : undefined;

  const formattedReference = formatMeasurement(
    target.expectedValue,
    target.unit,
    target.resolution,
    { stepMinutes }
  );

  const parsed = parseStudentMeasurement(submission.rawInput, target.unit);
  if (!parsed.ok) {
    return {
      isValidInput: false,
      validationError: parsed.error,
      submittedValue: null,
      referenceValue: target.expectedValue,
      formattedReference,
      formattedSubmitted: submission.rawInput.trim() || '—',
      absoluteError: 0,
      relativeErrorPercent: 0,
      isWithinReadingTolerance: false,
      conformityCorrect: target.requiresConformityCheck ? false : undefined,
      isPassed: false,
      score: 0,
      diagnostics: [parsed.error],
      summary: 'Entrada inválida. Corrija o formato da leitura e tente novamente.',
    };
  }

  const submittedValue = parsed.value;
  const formattedSubmitted = formatMeasurement(
    submittedValue,
    target.unit,
    target.resolution,
    { stepMinutes }
  );

  const signedError = submittedValue - target.expectedValue;
  const absoluteError = Math.abs(signedError);

  // Relative error handles zero-nominal targets safely without dividing by zero.
  let relativeErrorPercent = 0;
  if (Math.abs(target.expectedValue) > 1e-9) {
    relativeErrorPercent = (absoluteError / Math.abs(target.expectedValue)) * 100;
  } else if (absoluteError > 1e-9) {
    const scale = Math.max(target.gradingTolerance, target.resolution, 1e-6);
    relativeErrorPercent = Math.min(100, (absoluteError / scale) * 100);
  }
  relativeErrorPercent = Number(relativeErrorPercent.toFixed(2));

  const tol = Math.max(target.gradingTolerance, 1e-9);
  const isWithinReadingTolerance = absoluteError <= tol + 1e-9;

  const conformityCorrect = target.requiresConformityCheck
    ? submission.declaredConformity === target.expectedConformity
    : undefined;

  const isPassed =
    isWithinReadingTolerance &&
    (target.requiresConformityCheck ? Boolean(conformityCorrect) : true);

  // Compute reading score (0-100) with smooth partial credit when close to tolerance.
  let readingScore = 0;
  if (absoluteError <= tol * 0.25 + 1e-9) {
    readingScore = 100;
  } else if (isWithinReadingTolerance) {
    readingScore = Math.round(100 - 10 * (absoluteError / tol));
  } else if (absoluteError <= tol * 2) {
    readingScore = Math.round(80 - 20 * ((absoluteError - tol) / tol));
  } else if (absoluteError <= tol * 5) {
    readingScore = Math.round(55 - 30 * ((absoluteError - tol * 2) / (tol * 3)));
  } else if (absoluteError <= tol * 10) {
    readingScore = Math.round(20 - 15 * ((absoluteError - tol * 5) / (tol * 5)));
  } else {
    readingScore = 0;
  }

  let score = readingScore;
  if (target.requiresConformityCheck) {
    const conformityScore = conformityCorrect ? 100 : 0;
    score = Math.round(readingScore * 0.8 + conformityScore * 0.2);
    // Do not grant a passing-like score if conformity verdict was wrong.
    if (!conformityCorrect) {
      score = Math.min(score, 75);
    }
  }
  score = Math.max(0, Math.min(100, score));

  // --- Pedagogical error diagnostics ---
  const diagnostics: string[] = [];

  // 1. Range check (only when min/max are in the same unit scale as expectedValue).
  const expectedInRange =
    target.expectedValue >= target.min - 1e-6 && target.expectedValue <= target.max + 1e-6;
  if (
    expectedInRange &&
    (submittedValue < target.min - tol - 1e-6 || submittedValue > target.max + tol + 1e-6)
  ) {
    const minStr = formatMeasurement(target.min, target.unit, target.resolution, { stepMinutes });
    const maxStr = formatMeasurement(target.max, target.unit, target.resolution, { stepMinutes });
    diagnostics.push(
      `Valor fora da faixa do instrumento: ${formattedSubmitted} excede a capacidade (${minStr} a ${maxStr}). Verifique a unidade e a escala principal.`
    );
  }

  // 2. Parallax mistake detection (student read apparent value instead of aligning to 0°).
  if (
    !isWithinReadingTolerance &&
    target.apparentValue !== undefined &&
    target.parallaxAngleDeg !== undefined &&
    Math.abs(target.parallaxAngleDeg) >= 2
  ) {
    const distToApparent = Math.abs(submittedValue - target.apparentValue);
    if (
      distToApparent <= Math.max(tol * 1.5, target.resolution * 1.5) &&
      distToApparent < absoluteError
    ) {
      diagnostics.push(
        `Possível erro de paralaxe: o valor informado coincide com a leitura aparente sob ângulo de visão de ${target.parallaxAngleDeg.toFixed(0)}°. Alinhe a visão perpendicularmente à escala (0°) antes de ler.`
      );
    }
  }

  // 3. Cosine error detection (dial test indicator lever tilted).
  if (
    !isWithinReadingTolerance &&
    target.apparentValue !== undefined &&
    target.cosineAngleDeg !== undefined &&
    Math.abs(target.cosineAngleDeg) >= 3
  ) {
    const distToApparent = Math.abs(submittedValue - target.apparentValue);
    if (
      distToApparent <= Math.max(tol * 1.5, target.resolution * 1.5) &&
      distToApparent < absoluteError
    ) {
      diagnostics.push(
        `Possível erro de cosseno: a haste do relógio apalpador estava inclinada em ${target.cosineAngleDeg.toFixed(0)}°, ampliando a leitura aparente. Posicione a ponta paralela à superfície (0°) ou corrija por cos(θ).`
      );
    }
  }

  // 4. Bore gauge rocking error detection.
  if (
    !isWithinReadingTolerance &&
    target.apparentValue !== undefined &&
    target.rockAngleDeg !== undefined &&
    Math.abs(target.rockAngleDeg) >= 1.5
  ) {
    const distToApparent = Math.abs(submittedValue - target.apparentValue);
    if (
      distToApparent <= Math.max(tol * 1.5, target.resolution * 1.5) &&
      distToApparent < absoluteError
    ) {
      diagnostics.push(
        `Possível erro de balanço no súbito: o instrumento estava inclinado em ${target.rockAngleDeg.toFixed(1)}°. Balance suavemente no plano axial até encontrar o ponto de inversão (menor leitura), que corresponde ao diâmetro real do furo.`
      );
    }
  }

  // 5. Classic micrometer 0.50 mm half-step sleeve error.
  if (
    !isWithinReadingTolerance &&
    target.instrumentId === 'micrometer' &&
    target.unit === 'mm' &&
    Math.abs(absoluteError - 0.5) <= Math.max(tol * 2, 0.025)
  ) {
    if (signedError < 0) {
      diagnostics.push(
        'Erro clássico de 0,50 mm na bainha do micrômetro: o traço inferior de meio milímetro (0,50 mm) estava visível antes da borda do tambor e precisa ser somado.'
      );
    } else {
      diagnostics.push(
        'Erro clássico de 0,50 mm na bainha do micrômetro: foram somados 0,50 mm a mais. Confira cuidadosamente se o traço inferior de meio milímetro está realmente exposto.'
      );
    }
  }

  // 6. Dial indicator revolution counter error (off by exact integer mm).
  if (
    !isWithinReadingTolerance &&
    target.instrumentId === 'dial-indicator' &&
    target.unit === 'mm'
  ) {
    const roundedMm = Math.round(absoluteError);
    if (roundedMm >= 1 && Math.abs(absoluteError - roundedMm) <= Math.max(tol * 2, 0.025)) {
      diagnostics.push(
        `Erro no contador de voltas do relógio comparador: diferença exata de ${roundedMm} mm (${roundedMm} volta(s) inteira(s)). Leia primeiro o ponteiro menor antes de somar os centésimos.`
      );
    }
  }

  // 7. Sign inversion error on signed instruments.
  if (
    !isWithinReadingTolerance &&
    Math.abs(target.expectedValue) > tol &&
    Math.abs(submittedValue + target.expectedValue) <= tol * 1.5
  ) {
    diagnostics.push(
      'Sinal invertido: o módulo da leitura está correto, mas o sentido (+ ou −) foi trocado. Observe a direção de deslocamento do ponteiro, da bolha ou do indicador de sinal.'
    );
  }

  // 8. Fine vernier / subdivision off-by-1..2 steps error.
  if (!isWithinReadingTolerance && target.resolution > 0) {
    const stepsOff = absoluteError / target.resolution;
    if (stepsOff >= 0.75 && stepsOff <= 2.5 && diagnostics.length === 0) {
      diagnostics.push(
        `Leitura muito próxima do valor real (desvio de ~${Math.round(stepsOff)} divisão(ões) de resolução). Ative a lupa para confirmar qual traço do nônio ou tambor coincide exatamente.`
      );
    }
  }

  // 9. Conformity verdict feedback.
  if (target.requiresConformityCheck) {
    if (!submission.declaredConformity) {
      diagnostics.push(
        'Julgamento de conformidade não informado: indique se a peça está Aprovada (Passa) ou Reprovada (Não-Passa) frente à tolerância do desenho.'
      );
    } else if (!conformityCorrect) {
      const expectedLabel =
        target.expectedConformity === 'pass'
          ? 'Passa (dentro da tolerância)'
          : 'Não-Passa (fora da tolerância)';
      diagnostics.push(
        `Conformidade incorreta: o veredito correto para esta peça é ${expectedLabel}. Considere o desvio dimensional e a variação geométrica completa ao longo da peça.`
      );
    }
  }

  // 10. General fallback diagnostic when reading failed without a specialized cause.
  if (!isWithinReadingTolerance && diagnostics.length === 0) {
    const direction = signedError > 0 ? 'acima' : 'abaixo';
    const errStr = formatBrazilianNumber(absoluteError, Math.min(4, target.resolution < 0.01 ? 4 : 2));
    diagnostics.push(
      `Sua leitura ficou ${direction} da referência em ${errStr}. Revise a soma da escala principal com a subdivisão (nônio, tambor ou visor).`
    );
  }

  // 11. Positive reinforcement when completely passed.
  if (isPassed) {
    if (absoluteError <= tol * 0.25 + 1e-9) {
      diagnostics.push(
        'Leitura exata! Excelente domínio da escala e da resolução do instrumento.'
      );
    } else {
      diagnostics.push(
        'Leitura aprovada dentro da tolerância de avaliação para este nível.'
      );
    }
    if (target.requiresConformityCheck && conformityCorrect) {
      diagnostics.push('Julgamento de conformidade (Passa / Não-Passa) correto.');
    }
  }

  let summary: string;
  if (isPassed) {
    summary = `Aprovado (${score}/100): leitura ${formattedSubmitted} dentro da tolerância em relação a ${formattedReference}.`;
  } else if (isWithinReadingTolerance && target.requiresConformityCheck && !conformityCorrect) {
    summary = `Revisar conformidade (${score}/100): leitura correta (${formattedSubmitted}), mas o veredito Passa/Não-Passa está incorreto.`;
  } else {
    summary = `Revisar leitura (${score}/100): informado ${formattedSubmitted}, referência ${formattedReference}.`;
  }

  return {
    isValidInput: true,
    submittedValue,
    referenceValue: target.expectedValue,
    formattedReference,
    formattedSubmitted,
    absoluteError: Number(absoluteError.toFixed(6)),
    relativeErrorPercent,
    isWithinReadingTolerance,
    conformityCorrect,
    isPassed,
    score,
    diagnostics,
    summary,
  };
}
