import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT_DIR = path.resolve(process.cwd());
const STATIC_DIR = path.join(ROOT_DIR, 'out');
const OUT_DIR = path.join(ROOT_DIR, 'marketing-videos');
const TMP_DIR = path.join(OUT_DIR, '.tmp');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function startStaticServer(dir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let filePath = path.join(dir, urlPath === '/' ? 'index.html' : urlPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(dir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function resolveExecutablePath() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

function formatSrtTime(ms) {
  const clamped = Math.max(0, Math.round(ms));
  const h = Math.floor(clamped / 3600000);
  const m = Math.floor((clamped % 3600000) / 60000);
  const s = Math.floor((clamped % 60000) / 1000);
  const mil = clamped % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(mil).padStart(3, '0')}`;
}

async function setReactSliderValue(page, selector, value) {
  await page.evaluate(
    ({ sel, val }) => {
      const input = document.querySelector(sel);
      if (!input) return;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      if (setter) {
        setter.call(input, String(val));
      } else {
        input.value = String(val);
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    },
    { sel: selector, val: value }
  );
}

async function animateSlider(page, selector, from, to, steps, totalMs) {
  const stepMs = Math.max(40, Math.round(totalMs / steps));
  for (let i = 0; i <= steps; i += 1) {
    const val = from + ((to - from) * i) / steps;
    await setReactSliderValue(page, selector, Number(val.toFixed(3)));
    await page.waitForTimeout(stepMs);
  }
}

async function recordClip({ browser, appUrl, filenameBase, scenarioFn }) {
  const clipTmpDir = path.join(TMP_DIR, filenameBase);
  fs.rmSync(clipTmpDir, { recursive: true, force: true });
  fs.mkdirSync(clipTmpDir, { recursive: true });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: {
      dir: clipTmpDir,
      size: { width: 1280, height: 720 },
    },
  });

  const page = await context.newPage();
  const startedAt = Date.now();
  const srtEntries = [];
  let activeCaption = null;

  await page.goto(appUrl, { waitUntil: 'networkidle' });

  async function installMarketingCaptionBar() {
    await page.evaluate(() => {
      if (document.getElementById('metrolab-mkt-bar')) return;
      const bar = document.createElement('div');
      bar.id = 'metrolab-mkt-bar';
      Object.assign(bar.style, {
        position: 'fixed',
        left: '50%',
        bottom: '18px',
        transform: 'translateX(-50%)',
        zIndex: '999999',
        maxWidth: '1040px',
        width: 'calc(100% - 64px)',
        padding: '13px 24px',
        borderRadius: '6px',
        background: 'rgba(20, 22, 26, 0.94)',
        border: '2px solid #D4AF37',
        borderLeft: '6px solid #B70011',
        boxShadow: '0 14px 36px rgba(0, 0, 0, 0.5)',
        color: '#F8FAFC',
        fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
        textAlign: 'left',
        pointerEvents: 'none',
      });

      const badge = document.createElement('div');
      badge.id = 'metrolab-mkt-badge';
      Object.assign(badge.style, {
        fontSize: '11px',
        fontWeight: '800',
        letterSpacing: '0.12em',
        textTransform: 'uppercase',
        color: '#D4AF37',
        marginBottom: '4px',
        fontFamily: 'ui-monospace, Consolas, monospace',
      });

      const text = document.createElement('div');
      text.id = 'metrolab-mkt-text';
      Object.assign(text.style, {
        fontSize: '20px',
        fontWeight: '700',
        lineHeight: '1.3',
        color: '#FFFFFF',
      });

      bar.appendChild(badge);
      bar.appendChild(text);
      document.body.appendChild(bar);
    });
  }

  async function caption(tag, body) {
    const now = Date.now() - startedAt;
    if (activeCaption) {
      srtEntries.push({
        start: activeCaption.start,
        end: Math.max(now, activeCaption.start + 500),
        text: `${activeCaption.tag} — ${activeCaption.body}`,
      });
    }
    activeCaption = { start: now, tag, body };
    console.log(`[${filenameBase} ${formatSrtTime(now)}] ${tag}: ${body}`);
    await page.evaluate(
      ({ t, b }) => {
        const badge = document.getElementById('metrolab-mkt-badge');
        const txt = document.getElementById('metrolab-mkt-text');
        if (badge) badge.textContent = t;
        if (txt) txt.textContent = b;
      },
      { t: tag, b: body }
    );
  }

  await scenarioFn({ page, installMarketingCaptionBar, caption });

  const endMs = Date.now() - startedAt;
  if (activeCaption) {
    srtEntries.push({
      start: activeCaption.start,
      end: Math.max(endMs, activeCaption.start + 800),
      text: `${activeCaption.tag} — ${activeCaption.body}`,
    });
  }

  const videoHandle = page.video();
  await context.close();
  const recordedPath = await videoHandle.path();
  const finalWebm = path.join(OUT_DIR, `${filenameBase}.webm`);
  const finalSrt = path.join(OUT_DIR, `${filenameBase}.srt`);
  fs.copyFileSync(recordedPath, finalWebm);

  const srtContent = srtEntries
    .map(
      (entry, idx) =>
        `${idx + 1}\n${formatSrtTime(entry.start)} --> ${formatSrtTime(entry.end)}\n${entry.text}\n`
    )
    .join('\n');
  fs.writeFileSync(finalSrt, srtContent, 'utf8');

  const sizeKb = Math.round(fs.statSync(finalWebm).size / 1024);
  console.log(`✓ Salvo ${filenameBase}.webm (${sizeKb} KB, ~${(endMs / 1000).toFixed(1)}s) + .srt`);
}

async function main() {
  if (!fs.existsSync(STATIC_DIR)) {
    throw new Error('Pasta out/ não encontrada. Execute npm run build:firebase primeiro.');
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.rmSync(TMP_DIR, { recursive: true, force: true });

  const executablePath = resolveExecutablePath();
  if (!executablePath) {
    throw new Error('Nenhum navegador Chromium/Edge/Chrome encontrado.');
  }

  const { server, url: appUrl } = await startStaticServer(STATIC_DIR);
  console.log(`Servidor local estático ativo em ${appUrl}`);

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--disable-gpu', '--no-sandbox'],
  });

  try {
    // =========================================================================
    // VÍDEO 1: Erro de Paralaxe no Paquímetro 0,02 mm (30s)
    // =========================================================================
    await recordClip({
      browser,
      appUrl,
      filenameBase: '01-paralaxe-paquimetro-002',
      scenarioFn: async ({ page, installMarketingCaptionBar, caption }) => {
        // Click Paquímetro directly on Landing Page catalog
        await page.getByRole('button', { name: /Paquímetro/i }).first().click();
        await page.waitForTimeout(400);
        await page.getByRole('button', { name: '0,02 mm', exact: true }).click();
        await page.waitForTimeout(300);
        await page.getByRole('button', { name: /Modo Projeção/i }).first().click();
        await page.waitForTimeout(350);
        await page.getByRole('button', { name: /Lupa/i }).first().click();
        await setReactSliderValue(page, 'input[aria-label="Controle de posição do instrumento"]', 34.64);
        await page.waitForTimeout(400);

        await installMarketingCaptionBar();

        await caption(
          'ERRO DE PARALAXE • PAQUÍMETRO 0,02 MM',
          'Você sabia que inclinar a cabeça ao ler o paquímetro pode reprovar uma peça boa?'
        );
        await page.waitForTimeout(5500);

        await caption(
          'VISADA ORTOGONAL 0°',
          'Em 0°, a lupa óptica mostra a coincidência exata no nônio de 50 divisões: 34,64 mm.'
        );
        await page.waitForTimeout(5000);

        await caption(
          'PARALAXE +18° (DIREITA)',
          'Ao deslocar o ângulo de visão para +18°, o traço aparente escorrega e induz erro de leitura!'
        );
        await animateSlider(page, '#parallax-slider', 0, 18, 18, 4500);
        await page.waitForTimeout(2000);

        await caption(
          'PARALAXE −18° (ESQUERDA)',
          'Inclinando para o lado oposto (−18°), a coincidência aparente muda completamente de posição.'
        );
        await animateSlider(page, '#parallax-slider', 18, -18, 22, 5000);
        await page.waitForTimeout(1500);

        await caption(
          'CORREÇÃO IMEDIATA • DIMENSIO METROLAB',
          'Alinhe sempre a visão em 0°. Pratique grátis: metrologia-simulador-well.web.app'
        );
        await page.getByRole('button', { name: /Alinhar 0°/i }).click();
        await page.waitForTimeout(4500);
      },
    });

    // =========================================================================
    // VÍDEO 2: Micrômetro de Profundidade com Escala Invertida (25 ← 0) (30s)
    // =========================================================================
    await recordClip({
      browser,
      appUrl,
      filenameBase: '02-micrometro-profundidade-invertida',
      scenarioFn: async ({ page, installMarketingCaptionBar, caption }) => {
        await page.getByRole('button', { name: /Micrômetro/i }).first().click();
        await page.waitForTimeout(400);
        await page.getByRole('button', { name: 'Prof. 0,01', exact: true }).click();
        await page.waitForTimeout(300);
        await page.getByRole('button', { name: /Modo Projeção/i }).first().click();
        await page.waitForTimeout(350);
        await page.getByRole('button', { name: /Lupa/i }).first().click();
        await setReactSliderValue(page, 'input[aria-label="Controle de posição do instrumento"]', 4.25);
        await page.waitForTimeout(400);

        await installMarketingCaptionBar();

        await caption(
          'PEGADINHA CLÁSSICA • MICRÔMETRO DE PROFUNDIDADE',
          'Por que tantos técnicos erram a leitura no micrômetro de profundidade? A escala é INVERTIDA (25 ← 0)!'
        );
        await page.waitForTimeout(5500);

        await caption(
          'LEITURA CRESCENTE DA DIREITA PARA A ESQUERDA',
          'Diferente do micrômetro externo, o tambor COBRE os números à medida que a haste aprofunda.'
        );
        await animateSlider(
          page,
          'input[aria-label="Controle de posição do instrumento"]',
          4.25,
          12.78,
          24,
          6500
        );
        await page.waitForTimeout(2500);

        await caption(
          'ATENÇÃO AO TRAÇO DE 0,50 MM NA BAINHA',
          'Em 12,78 mm, o 12 está coberto pelo tambor e o traço de 0,50 mm aparece logo antes: 12,50 + 0,28 mm.'
        );
        await page.waitForTimeout(5500);

        await caption(
          'PROFUNDIDADE MÁXIMA • 19,42 MM',
          'Quanto mais a haste desce, menos números ficam visíveis — confirme sempre na lupa óptica!'
        );
        await animateSlider(
          page,
          'input[aria-label="Controle de posição do instrumento"]',
          12.78,
          19.42,
          20,
          5000
        );
        await page.waitForTimeout(1500);

        await caption(
          'TREINE SEM MEDO DE ERRAR • DIMENSIO METROLAB',
          'Domine a escala invertida na bancada gratuita: metrologia-simulador-well.web.app'
        );
        await page.waitForTimeout(4000);
      },
    });

    // =========================================================================
    // VÍDEO 3: Súbito Interno — Ponto de Inversão em Furo Ovalizado (30s)
    // =========================================================================
    await recordClip({
      browser,
      appUrl,
      filenameBase: '03-subito-ponto-inversao-ovalizacao',
      scenarioFn: async ({ page, installMarketingCaptionBar, caption }) => {
        await page.getByRole('button', { name: /Súbito/i }).first().click();
        await page.waitForTimeout(400);
        // Couple workpiece & set Ovality defect
        const coupleBtn = page.getByRole('button', { name: /Acoplar à Peça/i });
        if (await coupleBtn.isVisible()) {
          await coupleBtn.click();
          await page.waitForTimeout(250);
        }
        // Select ovality defect via select inside Tipo de Defeito
        await page.evaluate(() => {
          const selects = Array.from(document.querySelectorAll('select'));
          const defectSelect = selects.find((s) =>
            Array.from(s.options).some((o) => o.value === 'ovality')
          );
          if (defectSelect) {
            defectSelect.value = 'ovality';
            defectSelect.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
        await page.waitForTimeout(250);
        await setReactSliderValue(page, 'input[aria-label="Amplitude do defeito geométrico"]', 0.08);
        await setReactSliderValue(page, '#rocking-slider', -10);
        await page.waitForTimeout(300);

        await page.getByRole('button', { name: /Modo Projeção/i }).first().click();
        await page.waitForTimeout(350);
        await page.getByRole('button', { name: /Lupa/i }).first().click();
        await page.waitForTimeout(400);

        await installMarketingCaptionBar();

        await caption(
          'SÚBITO INTERNO • PONTO DE INVERSÃO',
          'Como encontrar o diâmetro real de um furo de precisão usando o súbito com relógio comparador?'
        );
        await page.waitForTimeout(5500);

        await caption(
          'OSCILANDO A HASTE (−10° → 0° → +10°)',
          'Balance o súbito no eixo do furo: o ponteiro avança, para no PONTO DE INVERSÃO (0°) e retorna!'
        );
        await animateSlider(page, '#rocking-slider', -10, 10, 28, 7000);
        await page.waitForTimeout(1200);

        await caption(
          'CENTRO 0° = DIÂMETRO VERDADEIRO',
          'O ponto de inversão (menor leitura) elimina a inclinação da haste e revela a cota exata em 0°.'
        );
        await animateSlider(page, '#rocking-slider', 10, 0, 16, 4000);
        await page.waitForTimeout(2500);

        await caption(
          'DETECTANDO OVALIZAÇÃO NO FURO (0° → 90°)',
          'Agora giramos o furo em 90°: observe o ponteiro deslocar pela diferença entre Ømáx e Ømín!'
        );
        // Find workpiece rotation slider (range 0..360)
        await page.evaluate(() => {
          const sliders = Array.from(document.querySelectorAll('input[type="range"]'));
          const rot = sliders.find((el) => el.getAttribute('max') === '360');
          if (rot) rot.setAttribute('data-rot-slider', 'true');
        });
        await animateSlider(page, 'input[data-rot-slider="true"]', 0, 90, 20, 5000);
        await page.waitForTimeout(1500);

        await caption(
          'AULA INTERATIVA EM PROJEÇÃO • DIMENSIO METROLAB',
          'Use o Modo Projeção grátis em sala de aula: metrologia-simulador-well.web.app'
        );
        await page.waitForTimeout(4000);
      },
    });
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }

  console.log('\nTodos os 3 vídeos promocionais de 30s foram gravados com sucesso em marketing-videos/!');
}

main().catch((err) => {
  console.error('Erro na gravação dos vídeos:', err);
  process.exit(1);
});
