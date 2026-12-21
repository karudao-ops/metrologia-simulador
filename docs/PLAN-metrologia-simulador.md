# PLAN — Simulador Interativo de Metrologia (Next.js App Router)

## 1. Visão Geral e Arquitetura
- **Tipo de projeto:** Aplicação Web educacional de precisão em **React + Next.js (App Router)** com TypeScript estrito, Tailwind CSS v4 e Vitest.
- **Diretório raiz do projeto:** `metrologia-simulador/` (projeto independente, preservando o workspace `PE-Generator`).
- **Separação de responsabilidades:**
  - `src/domain/`: 100% puro, testável e sem dependência de React ou DOM. Contém tipos, conversões, catálogo de instrumentos, motores matemáticos de leitura/resolução/paralaxe de cada instrumento, peças virtuais com defeitos geométricos, motor de avaliação, gerador de exercícios, módulos pedagógicos e persistência resiliente de histórico.
  - `src/components/instruments/`: Renderizadores SVG interativos e fiéis ao instrumento real (aço escovado, escalas gravadas, nônios, tambores, ponteiros, contadores de voltas, bolha graduada e visores LCD com botões físicos), consumindo exclusivamente `InstrumentReading` e disparando mudanças de estado.
  - `src/components/layout/` & `src/components/panels/`: Shell de laboratório metrológico claro (com alternância para modo escuro técnico, sem cores roxas/violetas), navegação por categoria, palco central, painel de instruções/autoaprendizagem com demonstração guiada, painel de autoavaliação/resultados e painel de histórico de desempenho.
  - `tests/domain/`: Suíte Vitest cobrindo leitura, conversão, limites de faixa, resolução, paralaxe, erro de cosseno, defeitos geométricos, avaliação, geração de exercícios e recuperação de histórico corrompido.

## 2. Cobertura de Instrumentos (12 famílias, 4 categorias)
1. **Medição Linear (`linear`)**: Paquímetro (0,05 mm, 0,02 mm, 1/128", 0,001", Digital 0,01 mm/0,0005"), Micrômetros (Externo, Interno e Profundidade — 0,01 mm, 0,001 mm c/ nônio e Digital 0,001 mm c/ ORIGIN), Traçador de Altura (0,02 mm analógico e 0,01 mm digital c/ PRESET), Régua de Aço (0,5 mm / 1 mm) e Trena (1 mm c/ gancho compensado), Súbito 2 pontos com relógio comparador (0,01 / 0,001 mm + ponto de inversão).
2. **Comparação, Desvio e Geometria (`comparison`)**: Relógio Comparador (analógico 0,01 mm c/ contador de voltas; digital 0,001 mm c/ barra gráfica e Passa/Não-Passa), Relógio Apalpador (alavanca analógica/digital + erro de cosseno), Rugosímetro (Ra, Rz, perfil SVG e comparação a padrões N4–N10).
3. **Medição Angular (`angular`)**: Transferidor de Graus (1°), Goniômetro Universal (nônio 5' e digital 0,05°/0,01° em decimal e GMS).
4. **Nível de Precisão (`level`)**: Nível de Bolha Graduada (0,02 e 0,05 mm/m), Inclinômetro Digital (graus, mm/m e %).

## 3. Critérios de Aceite
- `npm run test` (Vitest) 100% verde.
- `npm run typecheck` (`tsc --noEmit`) sem erros.
- `npm run lint` sem erros.
- `npm run build` (Next.js production build) verde.
- Inspeção visual e funcional no navegador (tema claro e tema escuro, troca de instrumentos, interação, avaliação e histórico).
