# Sumário Técnico Detalhado — MetroLab (Simulador Interativo de Metrologia)

> **Versão:** 1.0.0  
> **Stack:** Next.js 15 (App Router) · React 19 · TypeScript (Strict Mode) · Tailwind CSS v4 · Vitest  
> **Ambiente de Produção (Firebase Hosting):** https://metrologia-simulador-well.web.app  
> **Diretório do Projeto:** `metrologia-simulador/`

---

## 1. Visão Geral e Propósito Educacional

O **MetroLab** é um simulador web interativo de metrologia dimensional, geométrica, angular e de nivelamento de precisão, projetado para cursos técnicos (SENAI, ETECs, Institutos Federais), graduação em Engenharia Mecânica/Produção e treinamentos industriais de Controle de Qualidade.

Diferente de demonstrações estáticas, toda leitura exibida na interface deriva de **motores metrológicos matemáticos puros**, que modelam rigorosamente:
- Capacidade nominal de medição (`[min, max]`) e quantização exata pela resolução real de cada modelo;
- Decomposição de escalas analógicas (escala fixa, nônio decimal/fracionário/milesimal/angular, bainha `0,50 mm`, escala invertida de profundidade, tambor, contador de voltas e menisco de bolha);
- Fontes reais de erro operacional: **paralaxe óptica** (`tan θ`), **erro de cosseno** (`1 / cos θ`) no relógio apalpador, **ponto de inversão por balanço** no súbito e **compensação do gancho móvel** na trena;
- Acoplamento dinâmico a **peças virtuais com defeitos geométricos configuráveis** (ovalização, conicidade, planicidade, batimento radial/TIR e rugosidade superficial);
- Ciclo pedagógico completo: **Prática Livre**, **Autoaprendizagem com Demonstração Guiada**, **Exercícios com Autoavaliação** e **Histórico Resiliente de Desempenho**.

---

## 2. Arquitetura de Software

A aplicação adota separação estrita em **3 camadas desacopladas**, permitindo testar 100% da matemática de leitura, avaliação, peças, lupas e persistência sem depender de DOM ou navegador:

```mermaid
flowchart TB
    subgraph UI["Camada de Interface (Next.js App Router + React 19)"]
        Page["src/app/page.tsx"]
        Header["TopHeader & CategorySidebar"]
        Stage["InstrumentStage + Controles Táteis"]
        SVGs["12 Instrumentos SVG (linear/ & other/)"]
        Panels["InstructionsPanel · ResultsPanel · HistoryDashboard"]
    end

    subgraph State["Orquestração de Sessão"]
        Hook["src/hooks/useMetrologySession.ts"]
    end

    subgraph Domain["Camada Pura de Domínio (src/domain/ — Zero React/DOM)"]
        Contracts["types.ts · units.ts · catalog.ts"]
        Engines["instruments/* (12 motores metrológicos)"]
        Loupe["loupe.ts (enquadramento matemático da lupa)"]
        Workpieces["workpieces.ts (peças & defeitos geométricos)"]
        Pedagogy["evaluation.ts · exercises.ts · lessons.ts"]
        History["history.ts (persistência resiliente & recuperação)"]
    end

    Page --> Hook
    Page --> Header & Stage & Panels
    Stage --> SVGs
    Hook --> Contracts & Engines & Workpieces & Pedagogy & History
    SVGs -.->|"consome exclusivamente InstrumentRenderProps + Loupe"| Loupe
```

### Contrato Único de Renderização (`InstrumentRenderProps`)
Todos os 12 componentes SVG implementam exatamente a mesma interface ([src/domain/types.ts](file:///c:/Users/28232649810/Documents/PE-Generator/metrologia-simulador/src/domain/types.ts)):
- `variant`: especificação técnica (faixa, resolução, unidade, recursos);
- `state`: estado físico/operacional (posição, `ZERO`, `PRESET`, `ORIGIN`, `HOLD`, `ON/OFF`, paralaxe, cosseno, balanço, peça acoplada, lupa);
- `reading`: resultado computado exclusivamente por `computeInstrumentReading()` contendo `trueValue`, `apparentValue`, `formattedTrue`, `formattedApparent`, `isOutOfRange`, `passFailStatus`, `secondaryMetrics` e `breakdown`;
- `workpiece`: peça virtual acoplada;
- `hideAnswerHints`: oculta sobreposições de gabarito durante exercícios avaliativos (liberando o retículo verde automaticamente após a submissão);
- `onStateChange`: callback imutável para interação direta (arraste de ponteiro, scroll fino ou clique em botões físicos do LCD).

---

## 3. Catálogo Técnico dos 12 Instrumentos (4 Categorias · 30 Variantes)

### 3.1 Medição Linear (`linear`)

| Instrumento | Modelos / Variantes | Faixa | Resolução | Fidelidade Mecânica e Física Implementada |
| --- | --- | --- | --- | --- |
| **Paquímetro Universal** (`caliper`) | Analógico `0,05 mm` (20 div.), `0,02 mm` (50 div.), `1/128"` (8 div.), `0,001"` (25 div.); Digital `0,01 mm / 0,0005"` | 0–150 mm / 0–6" | 0,05 / 0,02 / 0,01 mm; 1/128" / 0,001" / 0,0005" | Perfil monobloco DIN 862 (bicos externos + orelhas internas), janela chanfrada mm/pol, trava recartilhada, rolete impulsor, haste de profundidade, paralaxe visual, `mm/in`, `ZERO`, `HOLD`, `ON/OFF`. |
| **Micrômetros** (`micrometer`) | **Externo** (`0,01`, nônio `0,001`, Digital); **Interno** (`0,01`, Digital); **Profundidade** (`0,01`, nônio `0,001`, Digital) | 0–25 mm (ext./prof.); 25–50 mm (int.) | 0,01 mm / 0,001 mm / 0,00005" | Arco forjado DIN 863 com placas isolantes térmicas, trava anelar, bainha `0,50 mm`, tambor chanfrado e recartilhado, catraca, **escala invertida (`25 ← 0`)** no micrômetro de profundidade, `ORIGIN`, `ZERO`, `HOLD`, `mm/in`. |
| **Traçador de Altura** (`height-gauge`) | Analógico `0,02 mm` (50 div.); Coluna Digital `0,01 mm` | 0–300 mm | 0,02 mm / 0,01 mm | Desempeno de granito, base fundida, coluna dupla rígida, riscador de metal duro, paralaxe, `PRESET` de cota, `ZERO`, `HOLD`, `mm/in`. |
| **Régua de Aço e Trena** (`ruler-tape`) | Régua `0,5 mm`, Régua `1 mm`, Trena `1 mm` | 0–300 mm / 0–3000 mm | 0,5 mm / 1 mm | Régua em aço satinado DIN 866; trena industrial com gancho rebitado móvel que compensa `±1 mm` entre medição externa (tração) e interna (encosto); paralaxe. |
| **Súbito (2 Pontos)** (`bore-gauge`) | Relógio `0,01 mm` e `0,001 mm` (Anel padrão Ø 50 mm) | 49,0–51,0 mm / 49,5–50,5 mm | 0,01 mm / 0,001 mm | Ponte autocentrante + relógio acoplado; física real de **balanço (`-12°..+12°`)** com erro de corda `(D/2)·(1/cos θ − 1)` atingindo o **ponto de inversão (mínimo)** exatamente em `0°`. |

### 3.2 Comparação, Desvio e Geometria (`comparison`)

| Instrumento | Modelos / Variantes | Faixa | Resolução | Fidelidade Mecânica e Física Implementada |
| --- | --- | --- | --- | --- |
| **Relógio Comparador** (`dial-indicator`) | Analógico `0,01 mm`; Digital `0,001 mm` | 0–10 mm (analógico); ±6,35 mm (digital) | 0,01 mm / 0,001 mm | Mostrador DIN 878 com ponteiro principal + **contador de voltas**, aro giratório para zeragem, índices de tolerância; digital com barra gráfica de tendência e julgamento **PASSA / NÃO-PASSA**. |
| **Relógio Apalpador** (`dial-test-indicator`) | Analógico `0,01 mm`; Digital `0,002 mm` | ±0,40 mm | 0,01 mm / 0,002 mm | Haste articulada com ponta de rubi, mostrador balanceado `0–40–0`, simulação explícita do **erro de cosseno** (`desvio_aparente = desvio_real / cos θ` para `θ ∈ [0°, 30°]`). |
| **Rugosímetro** (`roughness-tester`) | Portátil Digital `Ra / Rz` | 0,05–12,5 µm (`Ra`) | 0,01 µm | Apalpador motorizado sobre perfil microgeométrico determinístico filtrado em 5 cut-offs `λc` (`0,25 / 0,8 / 2,5 mm`), leitura `Ra` e `Rz`, classificação **ISO 1302 (`N4–N10`)** e faixa interativa de comparação de padrões superficiais. |

### 3.3 Medição Angular (`angular`) e Nível de Precisão (`level`)

| Instrumento | Modelos / Variantes | Faixa | Resolução | Fidelidade Mecânica e Física Implementada |
| --- | --- | --- | --- | --- |
| **Transferidor de Graus** (`protractor`) | Analógico `1°` | 0°–180° | 1° | Semicírculo graduado DIN 875 com dupla escala, lâmina articulada e trava central, ângulo suplementar/complementar e paralaxe. |
| **Goniômetro Universal** (`bevel-protractor`) | Analógico Nônio `5'`; Digital `0,05°` e `0,01°` | 0°–90° (analógico); 0°–360° (digital) | 5' / 0,05° / 0,01° | Nônio circular bidirecional de 12 divisões (`0'–60'`), seta indicadora de sentido crescente, digital com alternância entre graus decimais (`deg`) e `GMS` (`dms`), `ZERO` e `HOLD`. |
| **Nível de Bolha Graduada** (`spirit-level`) | Precisão `0,02 mm/m` e `0,05 mm/m` | ±0,20 / ±0,50 mm/m | 0,02 / 0,05 mm/m | Corpo nervurado DIN 877 com base em "V", ampola graduada (`-10..0..+10`), cálculo automático do desnível linear (`heightDiffMm`) sobre base configurável (`200–1000 mm`) e paralaxe. |
| **Inclinômetro Digital** (`digital-inclinometer`) | Digital `0,05°` e `0,01°` | ±45° | 0,05° / 0,01° | Chassi CNC com base magnética, conversão instantânea entre **graus (`°`)**, **`mm/m`** e **porcentagem (`%`)**, setas direcionais, `ZERO`, `HOLD` e `ON/OFF`. |

---

## 4. Motor Matemático de Lupa Óptica Sem Cortes (`src/domain/loupe.ts`)

Para eliminar cortes em extremos de faixa ou no traço `0` do nônio, o enquadramento das lupas analógicas foi isolado em `src/domain/loupe.ts`:

1. **`computeVernierLoupeViewport`**:
   - **Modo Panorâmico (`single`)**: usado quando todas as divisões permanecem legíveis acima de `minPxPerVernierTick` (Paquímetro `0,05 mm`, `1/128"`, `0,001"` e Goniômetro `5'`). Garante matematicamente que `zeroPx`, `coincidentPx` e `vernierEndPx` estejam simultaneamente dentro de `[edgePaddingPx, viewportPx - edgePaddingPx]` para qualquer leitura.
   - **Modo Duplo Sincronizado (`dual`)**: ativado para nônios muito densos (50 divisões de `0,02 mm` no Paquímetro e Traçador de Altura). O **Visor 1** fixa zoom de alta ampliação sobre o **`0` do nônio** (leitura dos mm inteiros), enquanto o **Visor 2** foca na região de coincidência — ou obedece a um controle manual de varredura (`manualFocusFraction`) durante exercícios, impedindo qualquer vazamento de resposta antes da avaliação.
2. **`computeLinearScaleLoupeViewport`**: centraliza borda de leitura (Régua/Trena), linha de fé + bainha (Micrômetro) ou menisco completo da bolha (Nível DIN 877) com margem de proteção mesmo nos limites exatos `min` e `max`.
3. **`computeRadialLoupeViewport`**: mantém a ponta do ponteiro e as divisões adjacentes sempre centralizadas (Relógio Comparador, Apalpador, Súbito e Transferidor), pareadas ao sub-mostrador de voltas na Lupa Dupla.
4. **Revelação Pós-Exercício**: durante o exercício (`hideAnswerHints = true`), o gabarito e o retículo verde ficam ocultos. Ao submeter a leitura, o cartão de feedback libera o botão **"Ver leitura correta na Lupa"** e o palco exibe o indicador **`Gabarito na Lupa`**, iluminando o retículo verde de coincidência para correção visual imediata.

---

## 5. Modelagem de Peças Virtuais e Defeitos Geométricos (`src/domain/workpieces.ts`)

Ao acoplar uma peça virtual (`coupledToWorkpiece`), a dimensão física efetiva entregue ao instrumento varia continuamente conforme a rotação angular $\theta \in [0^\circ, 360^\circ]$ e a posição axial $z \in [0, L]$:

- **Ovalização (`ovality`):** $\Delta d(\theta) = \frac{A}{2}\cos(2\theta)$ — dois picos (0°/180°) e dois vales (90°/270°), amplitude pico-a-vale igual a $A$.
- **Conicidade (`taper`):** $\Delta d(z) = A \left(\frac{z}{L} - 0{,}5\right)$ — variação linear de diâmetro/espessura ao longo do comprimento $L$.
- **Planicidade (`flatness`):** ondulação multi-harmônica normalizada ao longo de $z$ com desvio total pico-a-vale igual a $A$.
- **Batimento Radial / TIR (`runout`):** $\Delta r(\theta) = \frac{A}{2}\sin(\theta)$ — leitura total do indicador $\text{TIR} = \text{máx} - \text{mín} = A$ em uma volta completa.
- **Rugosidade (`roughness`):** variação localizada de `Ra` e razão `Rz/Ra` ao longo do percurso de medição.

---

## 6. Avaliação, Geração de Exercícios, Pedagogia e Histórico Resiliente

- **Parser e Diagnóstico (`src/domain/evaluation.ts`):** aceita vírgula ou ponto decimal, sufixos (`mm`, `"`, `°`, `µm`, `mm/m`, `%`), polegadas fracionárias (`1 15/128`, `3/16`, `1-1/8`) e `GMS` (`37° 25'`, `37° 25' 30"`, `37 25`). Rejeita entradas vazias, texto inválido, denominador zero e minutos/segundos fora de `0–59`. Em caso de erro, diagnostica automaticamente provável **erro de paralaxe**, **deslize de `0,50 mm` na bainha do micrômetro**, **erro no contador de voltas**, **erro de cosseno**, **balanço fora do ponto de inversão** ou **inversão de sinal**.
- **Gerador de Exercícios (`src/domain/exercises.ts`):** utiliza PRNG determinístico (`mulberry32`) com suporte a *seed*, respeitando faixa, resolução e unidade em 3 níveis (**Iniciante**, **Intermediário**, **Avançado**) — incluindo defeitos geométricos e julgamento **Passa / Não-Passa** no nível avançado.
- **Autoaprendizagem (`src/domain/lessons.ts`):** lições estruturadas em português técnico para todos os 12 instrumentos (Princípio, Passo a Passo, Fontes de Erro e **Demonstração Guiada** interativa que aciona o instrumento etapa a etapa).
- **Histórico Resiliente (`src/domain/history.ts`):** salvo em `localStorage` com versionamento de schema (`v1`) e *type-guard* por registro (`isValidPerformanceRecord`). Recupera automaticamente payloads corrompidos ou parcialmente inválidos (preservando registros íntegros e exibindo aviso transparente), trata `QuotaExceededError` com compactação automática, agrega estatísticas por categoria e por instrumento e permite exportação JSON.

---

## 7. Verificação, Testes Automatizados e Build

| Verificação | Comando | Resultado |
| --- | --- | --- |
| **Testes Unitários e de Integração (Vitest)** | `npm test` | **6/6 arquivos · 82/82 testes aprovados** (`units`, `loupe`, `instruments-linear`, `instruments-comparison-angular-level`, `workpieces-evaluation`, `exercises-history-lessons`) |
| **Verificação de Tipos (TypeScript Strict)** | `npm run typecheck` | **0 erros** |
| **Análise Estática (ESLint Next/React)** | `npm run lint` | **0 erros · 0 avisos** |
| **Build de Produção Next.js (Vercel)** | `npm run build` | **Sucesso** (`4/4` rotas estáticas, First Load JS `211 kB`) |
| **Build Estático (Firebase Hosting)** | `npm run build:firebase` | **Sucesso** (`21` arquivos em `out/`, publicado em `metrologia-simulador-well.web.app`) |
| **Validação Visual & Funcional em Navegador** | Edge/Chromium live + vídeo validado | **0 erros de console · 0 erros de página**, temas Claro e Escuro, todos os 12 instrumentos, lupas, peças virtuais, exercícios, demo guiada e histórico validados |

---

## 8. Roteiro de Validação em Vídeo

O vídeo de validação com legendas embutidas (`metrologia-validacao.webm`) e o arquivo de legendas sincronizadas (`metrologia-validacao.srt`) percorrem sequencialmente:
1. Interface principal em Tema Claro, navegação por categorias e decomposição em tempo real;
2. Paquímetro `0,05 mm` em `27,00 mm` (traço `0`) com Lupa Panorâmica completa + simulação de paralaxe;
3. Paquímetro `0,02 mm` (Lupa Dupla Sincronizada) e Paquímetro Digital (`mm/in`, `ZERO`, `HOLD`);
4. Micrômetro Externo `0,001 mm` (com nônio na bainha) e Micrômetro de Profundidade (escala invertida);
5. Traçador de Altura `0,02 mm` (Lupa Dupla vertical), Trena Metálica (gancho externo/interno) e Súbito (ponto de inversão);
6. Relógio Comparador (Analógico c/ Lupa Dupla + Digital Passa/Não-Passa), Relógio Apalpador (erro de cosseno) e Rugosímetro (`Ra/Rz` + padrões `N4–N10`);
7. Transferidor `1°`, Goniômetro Universal `5'`, Nível de Bolha `0,02 mm/m` e Inclinômetro Digital (`° / mm/m / %`);
8. Peça virtual acoplada com defeito de **Ovalização** em rotação (`0° → 90° → 180°`);
9. Modo **Autoaprendizagem** com **Demonstração Guiada** passo a passo;
10. Modo **Exercícios** (gabarito oculto → envio de leitura → diagnóstico → **"Ver leitura correta na Lupa"**);
11. Painel de **Histórico de Desempenho**, simulação de **Recuperação de Dados Corrompidos** e alternância para o **Modo Escuro Técnico**.
