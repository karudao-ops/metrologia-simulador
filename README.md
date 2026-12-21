# Simulador de Metrologia Industrial

Aplicação web interativa para ensino, prática e avaliação de leitura em instrumentos de metrologia dimensional, geométrica, angular e de nivelamento de precisão. Desenvolvida em **Next.js 15**, **React 19**, **TypeScript** (strict mode) e **Tailwind CSS v4**, com motores metrológicos puros totalmente desacoplados da camada visual e validados por testes automatizados com **Vitest**.

---

## Visão Geral e Objetivos Pedagógicos

O simulador foi projetado para laboratórios de metrologia, escolas técnicas (SENAI, ETECs, IFs), cursos de Engenharia Mecânica/Produção e treinamentos industriais de controle de qualidade. Ele permite:

- **Exploração Livre (`free`)**: manipular livremente todos os 12 instrumentos, alternar variantes analógicas/digitais, aplicar funções reais (`ZERO`, `HOLD`, `PRESET`, `ORIGIN`, `mm/pol`, `ON/OFF`), ativar a lupa de leitura e simular fontes reais de erro (paralaxe, erro de cosseno e ponto de inversão por balanço).
- **Modo Aprendizado Guiado (`learn`)**: lições técnicas em português cobrindo princípio físico, procedimento passo a passo, fontes clássicas de erro e demonstrações guiadas interativas para cada instrumento.
- **Modo Exercícios e Avaliação (`exercise`)**: geração determinística (com *seed*) de desafios em 3 níveis (**Iniciante**, **Intermediário** e **Avançado**), incluindo peças virtuais com defeitos geométricos reais (**ovalização**, **conicidade**, **planicidade**, **batimento radial/TIR** e **variação de rugosidade Ra**), verificação **Passa / Não-Passa** e diagnósticos pedagógicos específicos (ex.: erro de paralaxe, deslize de 0,50 mm na bainha do micrômetro, erro no contador de voltas do relógio comparador, inversão de sinal).
- **Painel de Desempenho**: histórico persistido em `localStorage` com estatísticas globais, por instrumento e por categoria, além de exportação em JSON.

---

## Catálogo Completo de Instrumentos (12 Instrumentos / 4 Categorias)

### 1. Medição Linear (`linear`)

| Instrumento (`id`) | Variantes Disponíveis | Faixa | Resolução / Recursos |
| --- | --- | --- | --- |
| **Paquímetro Universal** (`caliper`) | `analog-005` (nônio 20 div.), `analog-002` (nônio 50 div.), `analog-1-128` (pol. fracionária), `analog-0001in` (pol. milesimal), `digital` | 0–150 mm / 0–6" | 0,05 mm, 0,02 mm, 1/128", 0,001", 0,01 mm / 0,0005"; paralaxe, lupa, `mm/pol`, `ZERO`, `HOLD`, `ON/OFF` |
| **Micrômetros** (`micrometer`) | Externo (`external-analog-001`, `external-vernier-0001`, `external-digital`), Interno (`internal-analog-001`, `internal-digital`), Profundidade (`depth-analog-001`, `depth-vernier-0001`, `depth-digital`) | 0–25 mm (ext./prof.), 25–50 mm (interno) | 0,01 mm, 0,001 mm (nônio 10 div.), 0,001 mm / 0,00005" digital; bainha 0,50 mm, escala invertida (profundidade), `ORIGIN`, `ZERO`, `HOLD`, `ON/OFF` |
| **Traçador de Altura** (`height-gauge`) | `analog-002`, `digital-001` | 0–300 mm | 0,02 mm (nônio 50 div. + paralaxe), 0,01 mm / 0,0005" digital com `PRESET`, `ZERO`, `HOLD` |
| **Régua de Aço e Trena** (`ruler-tape`) | `steel-ruler-05`, `steel-ruler-1`, `tape-measure-1` | 0–300 mm (réguas), 0–3000 mm (trena) | 0,5 mm e 1 mm; paralaxe e compensação do gancho móvel na trena (modo externo/interno) |
| **Súbito** (`bore-gauge`) | `dial-001`, `dial-0001` | 49,0–51,0 mm / 49,5–50,5 mm (anel Ø 50 mm) | 0,01 mm e 0,001 mm; física real de **balanço / ponto de inversão** (mínimo em 0°), `PRESET`, `ZERO`, paralaxe |

### 2. Comparação, Desvio e Geometria (`comparison`)

| Instrumento (`id`) | Variantes Disponíveis | Faixa | Resolução / Recursos |
| --- | --- | --- | --- |
| **Relógio Comparador** (`dial-indicator`) | `analog-001`, `digital-0001` | 0–10 mm (analógico), ±6,35 mm (digital) | 0,01 mm (contador de voltas + aro rotativo), 0,001 mm / 0,00005" digital com barra de tendência (`trendPercent`) e limites Passa/Não-Passa |
| **Relógio Apalpador** (`dial-test-indicator`) | `analog-001`, `digital-0002` | ±0,40 mm | 0,01 mm e 0,002 mm / 0,0001"; simulação física de **erro de cosseno** (`1 / cos θ`), paralaxe e Passa/Não-Passa |
| **Rugosímetro (Ra / Rz)** (`roughness-tester`) | `standard-ra-rz` | 0,05–12,5 µm (Ra) | 0,01 µm; cálculo de `Ra` e `Rz`, perfil filtrado determinístico, cut-off `λc` (0,25 / 0,8 / 2,5 mm), classificação **ISO 1302 (N4–N10)** e conformidade |

### 3. Medição Angular (`angular`)

| Instrumento (`id`) | Variantes Disponíveis | Faixa | Resolução / Recursos |
| --- | --- | --- | --- |
| **Transferidor de Graus** (`protractor`) | `analog-1deg` | 0°–180° | 1° direto, ângulos suplementar/complementar e paralaxe |
| **Goniômetro Universal** (`bevel-protractor`) | `analog-5min`, `digital-005`, `digital-001` | 0°–90° (analógico), 0°–360° (digital) | Nônio circular de 5' (12 divisões) e digital 0,05° / 0,01° com modos decimal (`deg`) e `GMS` (`dms`), `ZERO` e `HOLD` |

### 4. Nível de Precisão (`level`)

| Instrumento (`id`) | Variantes Disponíveis | Faixa | Resolução / Recursos |
| --- | --- | --- | --- |
| **Nível de Bolha Graduada** (`spirit-level`) | `precision-002`, `precision-005` | ±0,20 mm/m / ±0,50 mm/m | 0,02 mm/m e 0,05 mm/m por divisão; cálculo de desnível linear (`heightDiffMm`) sobre base configurável (`levelBaseLengthMm`) e paralaxe |
| **Inclinômetro Digital** (`digital-inclinometer`) | `digital-005`, `digital-001` | ±45° | 0,05° e 0,01°; conversão instantânea entre graus (`deg`), `mm/m` e porcentagem (`percent`), `ZERO`, `HOLD`, `ON/OFF` |

---

## Arquitetura do Projeto

A arquitetura isola completamente a física e a matemática metrológica (`src/domain/`) da renderização SVG/UI (`src/components/`), garantindo determinismo, fácil manutenção e 100% de testabilidade sem DOM.

```text
metrologia-simulador/
├── src/
│   ├── app/
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx                    # Orquestração da interface principal
│   ├── domain/                         # Camada pura de domínio (sem React/DOM)
│   │   ├── types.ts                    # Contratos TypeScript (InstrumentState, InstrumentReading, InstrumentRenderProps...)
│   │   ├── units.ts                    # Clamp, quantização, conversões, 1/128", GMS e formatação PT-BR
│   │   ├── catalog.ts                  # Catálogo dos 12 instrumentos, variantes e estados iniciais
│   │   ├── workpieces.ts               # Peças virtuais e modelagem de defeitos (ovalização, conicidade, planicidade, TIR, Ra)
│   │   ├── evaluation.ts               # Parser tolerante de entradas do aluno e motor de avaliação + diagnósticos
│   │   ├── exercises.ts                # Gerador determinístico de exercícios (mulberry32) para 12 × 3 níveis
│   │   ├── history.ts                  # Persistência resiliente em localStorage, recuperação e agregação estatística
│   │   ├── lessons.ts                  # Conteúdo didático e roteiros guiados dos 12 instrumentos
│   │   └── instruments/                # Motores matemáticos puros por família de instrumento
│   │       ├── index.ts                # Dispatcher computeInstrumentReading()
│   │       ├── helpers.ts              # Validação de faixa, paralaxe, Passa/Não-Passa
│   │       ├── caliper.ts
│   │       ├── micrometer.ts
│   │       ├── heightGauge.ts
│   │       ├── rulerTape.ts
│   │       ├── boreGauge.ts
│   │       ├── dialIndicator.ts
│   │       ├── dialTestIndicator.ts
│   │       ├── roughnessTester.ts
│   │       ├── angular.ts
│   │       └── level.ts
│   ├── hooks/
│   │   └── useMetrologySession.ts      # Estado da sessão, acoplamento à peça, exercícios e histórico
│   └── components/
│       ├── layout/                     # CategorySidebar, TopHeader
│       ├── panels/                     # InstructionsPanel, ResultsPanel, HistoryDashboard
│       └── instruments/
│           ├── InstrumentStage.tsx     # Palco principal e controles interativos
│           ├── linear/                 # SVGs interativos: paquímetro, micrômetro, traçador, régua/trena, súbito
│           └── other/                  # SVGs interativos: comparador, apalpador, rugosímetro, angulares e níveis
├── tests/
│   └── domain/                         # Suíte automatizada Vitest
│       ├── units.test.ts
│       ├── instruments-linear.test.ts
│       ├── instruments-comparison-angular-level.test.ts
│       ├── workpieces-evaluation.test.ts
│       └── exercises-history-lessons.test.ts
├── vitest.config.ts
├── tsconfig.json
├── eslint.config.mjs
└── package.json
```

### Contrato `InstrumentRenderProps`

Todos os componentes visuais de instrumentos implementam a mesma interface definida em `src/domain/types.ts`:

```ts
export interface InstrumentRenderProps {
  variant: InstrumentVariantSpec;
  state: InstrumentState;
  reading: InstrumentReading;
  workpiece: VirtualWorkpiece;
  /** Oculta sobreposições de resposta verdadeira durante exercícios avaliativos */
  hideAnswerHints: boolean;
  onStateChange: (patch: Partial<InstrumentState>) => void;
}
```

Esse contrato garante que nenhum componente visual recalcule física ou regras metrológicas: toda leitura verdadeira (`trueValue`), aparente (`apparentValue`), decomposição de escala (`breakdown`) e aviso de faixa (`isOutOfRange`) vem exclusivamente de `computeInstrumentReading()`.

---

## Requisitos de Ambiente

- **Node.js**: `>= 20.x` (recomendado `20 LTS` ou `22 LTS`)
- **npm**: `>= 10.x`

---

## Instalação e Execução

Entre no diretório do projeto e instale as dependências:

```bash
cd metrologia-simulador
npm install
```

### Ambiente de Desenvolvimento

```bash
npm run dev
```

Acesse `http://localhost:3000` no navegador.

### Build e Execução em Produção

```bash
npm run build
npm run start
```

---

## Testes Automatizados, Tipagem e Lint

| Comando | Finalidade |
| --- | --- |
| `npm test` | Executa toda a suíte unitária e de integração de domínio com **Vitest** (`vitest run`) |
| `npm run test:watch` | Executa o **Vitest** em modo observação durante o desenvolvimento |
| `npm run typecheck` | Verifica a tipagem estrita TypeScript (`tsc --noEmit`) sem gerar arquivos |
| `npm run lint` | Executa análise estática ESLint (`eslint .`) com regras Next.js/React |
| `npm run build` | Valida a compilação completa de produção Next.js |

---

## Tratamento de Erros, Casos-Limite e Recuperação de Histórico

- **Limites mecânicos e valores não finitos**: todos os motores aplicam `checkInstrumentRange()` + `clamp()`. Valores abaixo de `min`, acima de `max`, `NaN` ou `±Infinity` são limitados com segurança ao curso do instrumento e retornam `isOutOfRange: true` com mensagem orientativa (`rangeWarning`).
- **Prevenção de artefatos de ponto flutuante**: a decomposição de nônios, tambores micrométricos e goniômetro 5' opera em passos inteiros (micrômetros, 1/128" ou múltiplos de 5') e quantização controlada (`quantizeToResolution`), evitando desvios como `12.350000000000001`.
- **Validação rigorosa das entradas do aluno (`parseStudentMeasurement`)**: aceita vírgula brasileira (`24,65`), ponto (`24.65`), sufixos de unidade (`mm`, `µm`, `°`, `%`, `mm/m`), polegadas fracionárias (`1 15/128`, `1-3/16`) e GMS (`37° 25'`, `37 25`), rejeitando com mensagens claras entradas vazias, texto livre, divisões por zero (`1/0`), minutos/segundos negativos ou `>= 60` e separadores ambíguos.
- **Recuperação de histórico corrompido (`src/domain/history.ts`)**:
  - `parseHistoryPayload()` valida cada registro via *type-guard* em tempo de execução (`isValidPerformanceRecord`).
  - JSON inválido, raiz malformada ou versão de esquema incompatível são recuperados sem lançar exceções (`wasRecovered: true`), exibindo aviso ao usuário.
  - Em listas parcialmente corrompidas, os registros válidos são preservados integralmente enquanto apenas os corrompidos são descartados (`corruptedCount`).
  - Falhas de gravação como `QuotaExceededError` acionam compactação automática para os 100 registros mais recentes e, se o armazenamento permanecer indisponível, degradam com segurança para modo somente sessão.

---

## Melhorias Futuras Sugeridas

1. **Modo Prova Cronometrada**: provas com tempo limite, bloqueio de dicas/lupa configurável, *seed* compartilhável por turma e nota final ponderada.
2. **Exportação de Relatórios (PDF / CSV)**: geração de boletins individuais e planilhas de desempenho para integração com sistemas acadêmicos (LMS/Moodle).
3. **Integração CEP / SPC (Controle Estatístico de Processo)**: coleta de amostras seriadas de peças virtuais com cálculo automático de cartas $\bar{X}$-$R$, $C_p$ e $C_{pk}$.
4. **Expansão do Catálogo de Instrumentos**: inclusão de projetor de perfil óptico, máquina de medir por coordenadas (MMC), bloco-padrão com barra de seno e calibradores passa/não-passa (tampão/anel).
5. **Modo Professor e Gestão de Turmas**: autenticação leve, criação de listas de exercícios personalizadas por unidade curricular e acompanhamento de erros recorrentes por turma.
