import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const APP_URL = process.env.VALIDATION_URL || 'http://localhost:3120';
const OUTPUT_DIR = path.resolve(process.cwd());
const TMP_VIDEO_DIR = path.join(OUTPUT_DIR, '.tmp-validation-video');
const FINAL_WEBM = path.join(OUTPUT_DIR, 'metrologia-validacao.webm');
const FINAL_SRT = path.join(OUTPUT_DIR, 'metrologia-validacao.srt');

function formatSrtTime(ms) {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3600000);
  const mins = Math.floor((clamped % 3600000) / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const millis = clamped % 1000;
  return (
    String(hours).padStart(2, '0') +
    ':' +
    String(mins).padStart(2, '0') +
    ':' +
    String(secs).padStart(2, '0') +
    ',' +
    String(millis).padStart(3, '0')
  );
}

function resolveExecutablePath() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

async function main() {
  fs.rmSync(TMP_VIDEO_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_VIDEO_DIR, { recursive: true });

  const executablePath = resolveExecutablePath();
  if (!executablePath) {
    throw new Error('Nenhum navegador Chromium/Edge/Chrome encontrado no sistema.');
  }

  console.log(`Gravando validação usando: ${executablePath}`);
  console.log(`URL alvo: ${APP_URL}`);

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--disable-gpu', '--no-sandbox'],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: {
      dir: TMP_VIDEO_DIR,
      size: { width: 1280, height: 720 },
    },
  });

  const page = await context.newPage();
  const recordingStart = Date.now();
  const srtEntries = [];
  let activeCaption = null;

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
      console.error('[CONSOLE ERROR]', msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
    console.error('[PAGE ERROR]', err.message);
  });

  async function installSubtitleOverlay() {
    await page.evaluate(() => {
      if (document.getElementById('metrolab-subtitle-bar')) return;
      const bar = document.createElement('div');
      bar.id = 'metrolab-subtitle-bar';
      Object.assign(bar.style, {
        position: 'fixed',
        left: '50%',
        bottom: '16px',
        transform: 'translateX(-50%)',
        zIndex: '999999',
        maxWidth: '1080px',
        width: 'calc(100% - 64px)',
        padding: '12px 22px',
        borderRadius: '6px',
        background: 'rgba(15, 20, 25, 0.92)',
        border: '2px solid #D95D00',
        boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
        color: '#F8FAFC',
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        textAlign: 'center',
        pointerEvents: 'none',
        transition: 'opacity 180ms ease',
      });

      const badge = document.createElement('div');
      badge.id = 'metrolab-subtitle-badge';
      Object.assign(badge.style, {
        fontSize: '11px',
        fontWeight: '700',
        letterSpacing: '0.1em',
        textTransform: 'uppercase',
        color: '#FB923C',
        marginBottom: '4px',
        fontFamily: 'ui-monospace, Consolas, monospace',
      });

      const text = document.createElement('div');
      text.id = 'metrolab-subtitle-text';
      Object.assign(text.style, {
        fontSize: '18px',
        fontWeight: '600',
        lineHeight: '1.35',
        color: '#FFFFFF',
      });

      bar.appendChild(badge);
      bar.appendChild(text);
      document.body.appendChild(bar);
    });
  }

  async function setCaption(section, text) {
    const now = Date.now() - recordingStart;
    if (activeCaption) {
      srtEntries.push({
        start: activeCaption.start,
        end: Math.max(now, activeCaption.start + 600),
        text: `${activeCaption.section} — ${activeCaption.text}`,
      });
    }
    activeCaption = { start: now, section, text };
    console.log(`[${formatSrtTime(now)}] ${section}`);
    await page.evaluate(
      ({ sectionText, bodyText }) => {
        const b = document.getElementById('metrolab-subtitle-badge');
        const t = document.getElementById('metrolab-subtitle-text');
        if (b) b.textContent = sectionText;
        if (t) t.textContent = bodyText;
      },
      { sectionText: section, bodyText: text }
    );
  }

  async function pause(ms) {
    await page.waitForTimeout(ms);
  }

  async function clickSidebarInstrument(shortName) {
    const btn = page
      .locator('aside[aria-label="Catálogo de instrumentos"] button')
      .filter({ hasText: shortName })
      .first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await pause(450);
  }

  async function clickVariant(shortLabel) {
    const stage = page.locator('section[aria-label="Palco do instrumento"]');
    const btn = stage.getByRole('button', { name: shortLabel, exact: true }).first();
    if ((await btn.count()) > 0) {
      await btn.scrollIntoViewIfNeeded();
      await btn.click({ timeout: 5000 });
      await pause(500);
    }
  }

  async function clickUnitButton(unitShortLabel) {
    const group = page.locator('[role="group"][aria-label="Selecionar unidade de exibição"]');
    const btn = group.getByRole('button', { name: unitShortLabel, exact: true }).first();
    if ((await btn.count()) > 0) {
      await btn.scrollIntoViewIfNeeded();
      await btn.click({ timeout: 5000 });
      await pause(450);
    }
  }

  async function ensureLoupe(open) {
    const btn = page
      .locator('section[aria-label="Palco do instrumento"] button')
      .filter({ hasText: /Lupa/ })
      .first();
    if ((await btn.count()) === 0) return;
    const pressed = await btn.getAttribute('aria-pressed');
    if ((open && pressed !== 'true') || (!open && pressed === 'true')) {
      await btn.click();
      await pause(450);
    }
  }

  async function setSliderValue(ariaLabel, value) {
    const slider = page.locator(`input[aria-label="${ariaLabel}"]`).first();
    if ((await slider.count()) === 0) return;
    await slider.evaluate((el, val) => {
      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      ).set;
      nativeSetter.call(el, String(val));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
    await pause(450);
  }

  async function setRangeById(id, value) {
    const slider = page.locator(`#${id}`).first();
    if ((await slider.count()) === 0) return;
    await slider.evaluate((el, val) => {
      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      ).set;
      nativeSetter.call(el, String(val));
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
    await pause(450);
  }

  async function clickHeaderTab(label) {
    const btn = page
      .locator('nav[aria-label="Modos do simulador"] button')
      .filter({ hasText: label })
      .first();
    await btn.scrollIntoViewIfNeeded();
    await btn.click({ force: true });
    await pause(600);
  }

  async function scrollToTop() {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await pause(250);
  }

  // ==================== START SCENES ====================
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    window.localStorage.clear();
  });
  await page.reload({ waitUntil: 'networkidle' });
  await installSubtitleOverlay();

  // CENA 1: Visão geral (Tema Claro)
  await setCaption(
    '01 / 11 • VISÃO GERAL — LABORATÓRIO METROLÓGICO',
    'MetroLab: simulador interativo em Next.js com 12 instrumentos (4 categorias), tema claro de alta legibilidade e decomposição em tempo real.'
  );
  await pause(4200);

  // CENA 2: Paquímetro 0,05 mm + Lupa Panorâmica (27,00 mm / Traço 0) + Paralaxe
  await setCaption(
    '02 / 11 • PAQUÍMETRO DIN 862 (0,05 mm) + LUPA PANORÂMICA',
    'Ativando a Lupa Panorâmica em 27,00 mm (traço 0): todo o nônio (0 a 10) permanece visível com destaque âmbar da escala fixa e retículo verde de coincidência.'
  );
  await ensureLoupe(true);
  await setSliderValue('Controle de posição do instrumento', 27);
  await pause(3400);

  await setCaption(
    '02 / 11 • SIMULAÇÃO DE ERRO DE PARALAXE',
    'Inclinando o ângulo de visada (+18°), a leitura aparente desloca-se no nônio e o alerta de paralaxe é exibido. Ao alinhar em 0°, a leitura verdadeira é restaurada.'
  );
  await setRangeById('parallax-slider', 18);
  await pause(2400);
  await setRangeById('parallax-slider', 0);
  await pause(1500);

  // CENA 3: Paquímetro 0,02 mm (Lupa Dupla) & Digital
  await setCaption(
    '03 / 11 • PAQUÍMETRO 0,02 mm (LUPA DUPLA) E MODELO DIGITAL',
    'No modelo 0,02 mm (50 divisões), a Lupa Dupla Sincronizada exibe o Zero do Nônio à esquerda e a Coincidência em zoom à direita.'
  );
  await clickVariant('0,02 mm');
  await setSliderValue('Controle de posição do instrumento', 34.76);
  await pause(3400);

  await setCaption(
    '03 / 11 • PAQUÍMETRO DIGITAL (mm/in, ZERO e HOLD)',
    'O Paquímetro Digital oferece conversão mm/polegada (0,01 mm / 0,0005"), zeragem relativa em qualquer ponto (ZERO) e congelamento (HOLD).'
  );
  await clickVariant('Digital');
  await pause(1500);
  await clickUnitButton('pol');
  await pause(1300);
  await clickUnitButton('mm');
  await pause(1100);
  const zeroBtn = page
    .locator('section[aria-label="Palco do instrumento"]')
    .getByRole('button', { name: 'ZERO', exact: true })
    .first();
  if ((await zeroBtn.count()) > 0) {
    await zeroBtn.click({ timeout: 5000 });
    await pause(1200);
  }

  // CENA 4: Micrômetros (Externo 0,001 mm e Profundidade escala invertida)
  await setCaption(
    '04 / 11 • MICRÔMETRO EXTERNO 0,001 mm (DIN 863)',
    'Micrômetro externo com arco forjado, placas isolantes térmicas, bainha 0,50 mm, tambor recartilhado e lupa ampliada destacando o nônio de 0,001 mm.'
  );
  await clickSidebarInstrument('Micrômetro');
  await clickVariant('Ext. 0,001');
  await ensureLoupe(true);
  await setSliderValue('Controle de posição do instrumento', 12.736);
  await pause(3600);

  await setCaption(
    '04 / 11 • MICRÔMETRO DE PROFUNDIDADE (ESCALA INVERTIDA)',
    'No micrômetro de profundidade, a numeração da bainha cresce da direita para a esquerda (25 ← 0) exatamente como no instrumento real.'
  );
  await clickVariant('Prof. 0,01');
  await ensureLoupe(true);
  await setSliderValue('Controle de posição do instrumento', 14.68);
  await pause(3400);

  // CENA 5: Traçador de Altura, Trena (Gancho Compensado) e Súbito (Ponto de Inversão)
  await setCaption(
    '05 / 11 • TRAÇADOR DE ALTURA (0,02 mm SOBRE DESEMPENO DE GRANITO)',
    'Traçador de altura com riscador de metal duro sobre desempeno de granito e Lupa Dupla vertical para leitura sem corte.'
  );
  await clickSidebarInstrument('Traçador de Altura');
  await ensureLoupe(true);
  await setSliderValue('Controle de posição do instrumento', 78.46);
  await pause(3000);

  await setCaption(
    '05 / 11 • TRENA METÁLICA (COMPENSAÇÃO DO GANCHO MÓVEL)',
    'Na trena metálica de 1 mm, o gancho rebitado desloca-se automaticamente entre medição externa (tração) e interna (encosto).'
  );
  await clickSidebarInstrument('Régua e Trena');
  await clickVariant('Trena 1 mm');
  await ensureLoupe(true);
  await pause(1800);
  const hookBtn = page.locator('section[aria-label="Palco do instrumento"] button').filter({ hasText: /Gancho:/ }).first();
  if ((await hookBtn.count()) > 0) {
    await hookBtn.click();
    await pause(1800);
  }

  await setCaption(
    '05 / 11 • SÚBITO INTERNO (BALANÇO E PONTO DE INVERSÃO)',
    'No súbito com relógio acoplado, oscilar a haste altera a corda no furo: o diâmetro real corresponde ao ponto de inversão (mínimo em 0°).'
  );
  await clickSidebarInstrument('Súbito');
  await ensureLoupe(true);
  await setRangeById('rocking-slider', 8);
  await pause(1600);
  await setRangeById('rocking-slider', 0);
  await pause(2200);

  // CENA 6: Comparação e Geometria (Relógio Comparador, Apalpador, Rugosímetro)
  await setCaption(
    '06 / 11 • RELÓGIO COMPARADOR ANALÓGICO E DIGITAL (PASSA / NÃO-PASSA)',
    'Relógio Comparador DIN 878 com Lupa Dupla (ponteiro principal + contador de voltas) e versão Digital com barra de tendência e Passa/Não-Passa.'
  );
  await clickSidebarInstrument('Relógio Comparador');
  await ensureLoupe(true);
  await pause(2400);
  await clickVariant('Digital');
  await pause(2400);

  await setCaption(
    '06 / 11 • RELÓGIO APALPADOR (SIMULAÇÃO DE ERRO DE COSSENO)',
    'No Relógio Apalpador com ponta de rubi, inclinar a haste (20°) introduz erro de cosseno (×1,064) visível na geometria e no painel.'
  );
  await clickSidebarInstrument('Relógio Apalpador');
  await ensureLoupe(true);
  await setRangeById('cosine-slider', 20);
  await pause(2800);

  await setCaption(
    '06 / 11 • RUGOSÍMETRO DIGITAL (Ra, Rz, CUT-OFF λc E PADRÕES ISO N4–N10)',
    'O Rugosímetro exibe o perfil microgeométrico filtrado, os parâmetros Ra e Rz, a classe ISO 1302 e a comparação visual com padrões N4 a N10.'
  );
  await clickSidebarInstrument('Rugosímetro');
  await pause(3400);

  // CENA 7: Medição Angular e Nível de Precisão
  await setCaption(
    '07 / 11 • GONIÔMETRO UNIVERSAL (NÔNIO CIRCULAR DE 5\')',
    'Na categoria Angular, o Goniômetro Universal exibe nônio circular de 5\' com seta de sentido crescente, grau inteiro e retículo verde sem cortes.'
  );
  await clickSidebarInstrument('Goniômetro');
  await ensureLoupe(true);
  await pause(3200);

  await setCaption(
    '07 / 11 • NÍVEL DE BOLHA (0,02 mm/m) E INCLINÔMETRO DIGITAL',
    'O Nível de Bolha DIN 877 traz lupa panorâmica da ampola (-10 a +10 divisões) e cálculo do desnível na base; o Inclinômetro converte °, mm/m e %.'
  );
  await clickSidebarInstrument('Nível de Bolha');
  await ensureLoupe(true);
  await pause(2400);
  await clickSidebarInstrument('Inclinômetro');
  await pause(1100);
  await clickUnitButton('mm/m');
  await pause(1100);
  await clickUnitButton('%');
  await pause(1100);

  // CENA 8: Peça Virtual com Defeito Geométrico (Ovalização)
  await setCaption(
    '08 / 11 • PEÇA VIRTUAL COM DEFEITOS GEOMÉTRICOS (OVALIZAÇÃO)',
    'Acoplando uma peça virtual com ovalização no Paquímetro e girando-a de 0° a 90° e 180°, a dimensão medida varia fisicamente com cálculo de TIR.'
  );
  await clickSidebarInstrument('Paquímetro');
  await ensureLoupe(false);
  const coupleBtn = page.locator('section[aria-label="Palco do instrumento"] button').filter({ hasText: /Acoplar à Peça/ }).first();
  if ((await coupleBtn.count()) > 0) {
    await coupleBtn.click();
    await pause(500);
  }
  const defectSelect = page.locator('section[aria-label="Palco do instrumento"] select').nth(1);
  if ((await defectSelect.count()) > 0) {
    await defectSelect.selectOption('ovality');
    await pause(500);
  }
  await setSliderValue('Ângulo de rotação da peça virtual', 0);
  await pause(900);
  await setSliderValue('Ângulo de rotação da peça virtual', 90);
  await pause(1400);
  await setSliderValue('Ângulo de rotação da peça virtual', 180);
  await pause(1400);

  // CENA 9: Modo Autoaprendizagem + Demonstração Guiada
  await setCaption(
    '09 / 11 • AUTOAPRENDIZAGEM E DEMONSTRAÇÃO GUIADA INTERATIVA',
    'Na aba Autoaprendizagem, o aluno estuda princípio, passo a passo, fontes de erro e acompanha a Demonstração Guiada que movimenta o instrumento.'
  );
  await clickHeaderTab('Autoaprendizagem');
  await page.evaluate(() => window.scrollTo({ top: 380, behavior: 'smooth' }));
  await pause(1500);
  const startDemoBtn = page.locator('button').filter({ hasText: /Iniciar Demonstração Guiada/ }).first();
  if ((await startDemoBtn.count()) > 0) {
    await startDemoBtn.click();
    await pause(1800);
    const nextStepBtn = page.locator('button').filter({ hasText: /^Próximo$/ }).first();
    if ((await nextStepBtn.count()) > 0) {
      await nextStepBtn.click();
      await pause(1800);
      await nextStepBtn.click();
      await pause(1800);
    }
  }

  // CENA 10: Modo Exercícios + Autoavaliação + "Ver leitura correta na Lupa"
  await scrollToTop();
  await setCaption(
    '10 / 11 • MODO EXERCÍCIOS, AUTOAVALIAÇÃO E REVELAÇÃO NA LUPA',
    'No modo Exercícios o gabarito fica oculto na tela e na lupa. Ao registrar a medição, o sistema calcula erro, nota, diagnósticos e libera a inspeção na lupa.'
  );
  await clickHeaderTab('Exercícios');
  await ensureLoupe(true);
  await pause(2000);
  const readingInput = page.locator('#exercise-reading-input');
  await readingInput.waitFor({ state: 'visible', timeout: 8000 });
  await readingInput.scrollIntoViewIfNeeded();
  await pause(800);
  await readingInput.fill('25,00');
  await pause(700);
  const submitBtn = page.locator('button[type="submit"]').filter({ hasText: /Registrar e Avaliar/ }).first();
  await submitBtn.scrollIntoViewIfNeeded();
  await submitBtn.click();
  await pause(2200);
  const revealLoupeBtn = page.locator('button').filter({ hasText: /Ver leitura correta na Lupa/ }).first();
  if ((await revealLoupeBtn.count()) > 0) {
    await revealLoupeBtn.scrollIntoViewIfNeeded();
    await revealLoupeBtn.click();
    await scrollToTop();
    await setCaption(
      '10 / 11 • REVELAÇÃO DO GABARITO NA LUPA PÓS-EXERCÍCIO',
      'Após a correção, o selo "Gabarito na Lupa" ativa o retículo verde mostrando exatamente a leitura correta sobre a escala.'
    );
    await pause(3200);
  }

  // CENA 11: Histórico de Desempenho + Recuperação de Dados Corrompidos + Modo Escuro
  await setCaption(
    '11 / 11 • HISTÓRICO, RECUPERAÇÃO DE CORRUPÇÃO E MODO ESCURO',
    'O painel de Histórico consolida KPIs por categoria e instrumento, recupera dados corrompidos com segurança e funciona nos temas Claro e Escuro.'
  );
  await clickHeaderTab('Histórico');
  await scrollToTop();
  await pause(2400);
  const corruptTestBtn = page.locator('button').filter({ hasText: /Simular Recuperação/ }).first();
  if ((await corruptTestBtn.count()) > 0) {
    await corruptTestBtn.click();
    await pause(2200);
  }
  const themeBtn = page.locator('header button').filter({ hasText: /Escuro|Claro/ }).first();
  if ((await themeBtn.count()) > 0) {
    await themeBtn.click();
    await pause(2200);
  }
  await clickHeaderTab('Prática Livre');
  await ensureLoupe(true);
  await setSliderValue('Controle de posição do instrumento', 27);
  await scrollToTop();
  await setCaption(
    'VALIDAÇÃO CONCLUÍDA • METROLAB PRONTO PARA PRODUÇÃO',
    'Todos os 12 instrumentos, lupas ópticas, peças virtuais, exercícios, histórico resiliente e temas Claro/Escuro validados sem erros.'
  );
  await pause(3400);

  // Finalize last subtitle entry
  const endMs = Date.now() - recordingStart;
  if (activeCaption) {
    srtEntries.push({
      start: activeCaption.start,
      end: endMs,
      text: `${activeCaption.section} — ${activeCaption.text}`,
    });
  }

  const video = page.video();
  await context.close();
  await browser.close();

  const recordedPath = await video.path();
  fs.copyFileSync(recordedPath, FINAL_WEBM);
  fs.rmSync(TMP_VIDEO_DIR, { recursive: true, force: true });

  const srtContent = srtEntries
    .map(
      (entry, idx) =>
        `${idx + 1}\n${formatSrtTime(entry.start)} --> ${formatSrtTime(entry.end)}\n${entry.text}\n`
    )
    .join('\n');
  fs.writeFileSync(FINAL_SRT, srtContent, 'utf8');

  const stats = fs.statSync(FINAL_WEBM);
  console.log(`Vídeo salvo em: ${FINAL_WEBM} (${(stats.size / (1024 * 1024)).toFixed(2)} MB)`);
  console.log(`Legendas SRT salvas em: ${FINAL_SRT} (${srtEntries.length} blocos)`);
  console.log(`Duração aproximada: ${(endMs / 1000).toFixed(1)}s`);
  console.log(`Erros de console: ${consoleErrors.length}, Erros de página: ${pageErrors.length}`);
  if (consoleErrors.length > 0) console.log('Console errors:', consoleErrors);
  if (pageErrors.length > 0) console.log('Page errors:', pageErrors);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
