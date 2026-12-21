import type { InstrumentId, InstrumentLesson } from './types';

/**
 * Comprehensive pedagogical lessons and interactive guided demonstrations
 * for all 12 industrial metrology instruments in technical Portuguese.
 */
export const INSTRUMENT_LESSONS: Record<InstrumentId, InstrumentLesson> = {
  caliper: {
    instrumentId: 'caliper',
    principle:
      'O paquímetro universal combina uma escala principal fixa com uma escala auxiliar móvel chamada nônio (ou vernier). A resolução resulta da diferença entre o espaçamento da escala principal e o do nônio (por exemplo, 1 mm / 20 divisões = 0,05 mm ou 1 mm / 50 divisões = 0,02 mm), permitindo medições externas, internas, de profundidade e de ressaltos com um único instrumento.',
    readingSteps: [
      'Verifique se as faces de medição estão limpas e se o zero do nônio coincide com o zero da escala fixa quando fechado.',
      'Posicione a peça perpendicularmente aos bicos ou orelhas com força de medição leve e constante.',
      'Leia na escala principal o último traço inteiro imediatamente à esquerda do traço "0" do nônio.',
      'Identifique qual traço do nônio coincide exatamente com qualquer traço da escala principal e multiplique o índice pela resolução (0,05 mm, 0,02 mm, 1/128" ou 0,001").',
      'Some o valor da escala principal com o valor do nônio para obter a medida final.',
    ],
    errorSources: [
      {
        title: 'Erro de paralaxe',
        detail:
          'Observar o nônio de forma inclinada desloca visualmente o traço coincidente. Posicione os olhos perpendicularmente (0°) à escala.',
      },
      {
        title: 'Força excessiva de medição',
        detail:
          'Pressionar o cursor com força deforma os bicos e viola o princípio de Abbe, gerando leituras menores em medidas externas e maiores em internas.',
      },
      {
        title: 'Desalinhamento ou sujeira nas faces',
        detail:
          'Cavacos, óleo espesso ou inclinação dos bicos em relação ao eixo da peça introduzem erros sistemáticos diretos na medida.',
      },
    ],
    guidedDemo: {
      intro:
        'Acompanhe passo a passo como decompor uma leitura de 24,65 mm em um paquímetro analógico de 0,05 mm e observe o efeito real da paralaxe.',
      demoVariantId: 'analog-005',
      demoRawValue: 24.65,
      steps: [
        {
          title: '1. Leitura da escala principal',
          description:
            'Observe onde está o traço "0" do nônio: ele ultrapassou o traço de 24 mm na régua fixa, mas ainda não alcançou 25 mm. Portanto, a parte inteira é 24 mm.',
          highlightPart: 'main-scale',
          targetStatePatch: {
            variantId: 'analog-005',
            rawValue: 24.65,
            unit: 'mm',
            parallaxAngleDeg: 0,
            magnifierOpen: false,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Coincidência no nônio com lupa',
          description:
            'Com a lupa ativada, verifique qual traço do nônio alinha-se exatamente a um traço da régua: é a 13ª divisão (6,5 na marcação), que equivale a 0,65 mm. Total: 24 + 0,65 = 24,65 mm.',
          highlightPart: 'vernier-scale',
          targetStatePatch: {
            rawValue: 24.65,
            parallaxAngleDeg: 0,
            magnifierOpen: true,
          },
        },
        {
          title: '3. Demonstração do erro de paralaxe',
          description:
            'Inclinando a visão em +15°, a coincidência aparente desloca-se para outro traço do nônio, induzindo um erro de leitura mesmo com a peça imóvel.',
          highlightPart: 'parallax-view',
          targetStatePatch: {
            rawValue: 24.65,
            parallaxAngleDeg: 15,
            magnifierOpen: true,
          },
        },
        {
          title: '4. Alinhamento correto a 0°',
          description:
            'Ao retornar o ângulo de visão para 0°, a leitura aparente volta a coincidir exatamente com o valor verdadeiro (24,65 mm).',
          highlightPart: 'vernier-scale',
          targetStatePatch: {
            rawValue: 24.65,
            parallaxAngleDeg: 0,
            magnifierOpen: false,
          },
        },
      ],
    },
  },

  micrometer: {
    instrumentId: 'micrometer',
    principle:
      'O micrômetro baseia-se no princípio do parafuso micrométrico de passo preciso (normalmente 0,50 mm por volta). Com o tambor dividido em 50 partes iguais, cada divisão representa 0,50 / 50 = 0,01 mm. Modelos com nônio na bainha subdividem ainda mais para 0,001 mm, respeitando o princípio de Abbe para máxima exatidão.',
    readingSteps: [
      'Limpe as faces do batente e do fuso e verifique o zero (ou o padrão de referência para faixas acima de 25 mm).',
      'Encoste o fuso na peça utilizando exclusivamente a catraca ou tambor de fricção (2 a 3 cliques) para padronizar a força.',
      'Leia os milímetros inteiros visíveis na escala superior da bainha (no micrômetro de profundidade, observe que a escala é invertida).',
      'Verifique se o traço inferior de meio milímetro (0,50 mm) após o último inteiro está visível antes da borda do tambor.',
      'Leia os centésimos na linha de referência do tambor (e os milésimos no nônio da bainha, quando presente) e some todos os termos.',
    ],
    errorSources: [
      {
        title: 'Erro de 0,50 mm na bainha',
        detail:
          'Esquecer de somar ou somar indevidamente o traço inferior de meio milímetro é o erro mais frequente na leitura analógica.',
      },
      {
        title: 'Uso incorreto da catraca',
        detail:
          'Apertar pelo tambor principal em vez da catraca deforma o arco do micrômetro e comprime a peça, gerando erros de vários centésimos.',
      },
      {
        title: 'Dilatação térmica',
        detail:
          'Segurar diretamente o arco metálico sem usar os isolantes térmicos transfere calor das mãos e dilata o instrumento acima dos 20 °C de referência.',
      },
    ],
    guidedDemo: {
      intro:
        'Explore a diferença crítica entre uma leitura abaixo e acima do traço de 0,50 mm na bainha do micrômetro externo.',
      demoVariantId: 'external-analog-001',
      demoRawValue: 12.23,
      steps: [
        {
          title: '1. Sem o traço de 0,50 mm visível (12,23 mm)',
          description:
            'A borda do tambor passou o traço de 12 mm na escala superior, mas ainda não expôs o traço inferior de 0,50 mm. Com o tambor em 23, temos 12,00 + 0,23 = 12,23 mm.',
          highlightPart: 'sleeve-scale',
          targetStatePatch: {
            variantId: 'external-analog-001',
            rawValue: 12.23,
            unit: 'mm',
            parallaxAngleDeg: 0,
            magnifierOpen: true,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Com o traço de 0,50 mm exposto (12,73 mm)',
          description:
            'Avançando meia volta, o tambor volta a marcar 23, porém o traço inferior de 0,50 mm após o 12 agora está visível! A leitura correta passa a ser 12,00 + 0,50 + 0,23 = 12,73 mm.',
          highlightPart: 'half-mm-mark',
          targetStatePatch: {
            variantId: 'external-analog-001',
            rawValue: 12.73,
            parallaxAngleDeg: 0,
            magnifierOpen: true,
          },
        },
        {
          title: '3. Resolução milesimal com nônio (0,001 mm)',
          description:
            'No micrômetro com nônio, após ler 12,50 + 0,23 = 12,73 mm, observamos qual traço horizontal do nônio coincide com um traço do tambor para somar os milésimos (12,734 mm).',
          highlightPart: 'vernier-sleeve',
          targetStatePatch: {
            variantId: 'external-vernier-0001',
            rawValue: 12.734,
            parallaxAngleDeg: 0,
            magnifierOpen: true,
          },
        },
        {
          title: '4. Atenção à escala invertida de profundidade',
          description:
            'No micrômetro de profundidade, o tambor encobre a bainha conforme a haste avança; leia o último número ainda encoberto pela borda.',
          highlightPart: 'depth-sleeve',
          targetStatePatch: {
            variantId: 'depth-analog-001',
            rawValue: 14.62,
            parallaxAngleDeg: 0,
            magnifierOpen: false,
          },
        },
      ],
    },
  },

  'height-gauge': {
    instrumentId: 'height-gauge',
    principle:
      'O traçador de altura (altímetro de coluna) realiza medições verticais e traçagens tomando como plano de referência (datum) um desempeno de granito ou ferro fundido. Sua coluna vertical graduada trabalha com nônio de 0,02 mm ou sistema eletrônico digital com funções ZERO e PRESET.',
    readingSteps: [
      'Limpe cuidadosamente o desempeno de granito e a base do traçador para eliminar poeira ou rebarbas.',
      'Abaixe o riscador até encostar suavemente no desempeno e verifique o zero da escala (ou pressione ZERO no modelo digital).',
      'Eleve o carro até apoiar a face inferior do riscador sobre o degrau ou face da peça a medir.',
      'Trave o cursor, leia os milímetros inteiros na coluna e some o traço coincidente do nônio (0,02 mm) ou leia o visor digital.',
    ],
    errorSources: [
      {
        title: 'Sujeira sob a base ou no desempeno',
        detail:
          'Qualquer partícula sob a base inclina a coluna vertical e multiplica o erro angular pela altura medida (erro de Abbe).',
      },
      {
        title: 'Flexão excessiva do riscador',
        detail:
          'Forçar o riscador contra a superfície flexiona a haste em balanço e distorce a leitura de altura.',
      },
      {
        title: 'Erro de paralaxe na coluna analógica',
        detail:
          'Ler o nônio de cima para baixo ou de baixo para cima desloca a coincidência aparente dos traços.',
      },
    ],
    guidedDemo: {
      intro:
        'Veja como referenciar o traçador sobre o desempeno, medir um bloco escalonado e usar o modo digital com PRESET.',
      demoVariantId: 'analog-002',
      demoRawValue: 78.46,
      steps: [
        {
          title: '1. Referência no desempeno (0,00 mm)',
          description:
            'Todo ciclo de inspeção começa com o riscador apoiado sobre o desempeno de granito para garantir que a origem mecânica está em 0,00 mm.',
          highlightPart: 'base-datum',
          targetStatePatch: {
            variantId: 'analog-002',
            rawValue: 0,
            unit: 'mm',
            parallaxAngleDeg: 0,
            magnifierOpen: false,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Posicionamento sobre o degrau (78,46 mm)',
          description:
            'O carro sobe até encostar suavemente no degrau da peça. Na escala principal da coluna, o zero do nônio ultrapassa 78 mm.',
          highlightPart: 'column-scale',
          targetStatePatch: {
            variantId: 'analog-002',
            rawValue: 78.46,
            parallaxAngleDeg: 0,
            magnifierOpen: false,
          },
        },
        {
          title: '3. Leitura fina no nônio de 0,02 mm',
          description:
            'Com a lupa aberta, a 23ª divisão do nônio (0,46 mm) coincide exatamente com a escala fixa: 78,00 + 0,46 = 78,46 mm.',
          highlightPart: 'vernier-scale',
          targetStatePatch: {
            variantId: 'analog-002',
            rawValue: 78.46,
            parallaxAngleDeg: 0,
            magnifierOpen: true,
          },
        },
      ],
    },
  },

  'ruler-tape': {
    instrumentId: 'ruler-tape',
    principle:
      'A régua de aço e a trena metálica são instrumentos de medição linear direta por comparação visual com uma escala graduada (0,5 mm ou 1 mm). Na trena, o gancho metálico da ponta possui folga calibrada igual à sua própria espessura para compensar automaticamente medições internas (empurrando) e externas (puxando).',
    readingSteps: [
      'Apoie o encosto zero da régua (ou o gancho da trena) firmemente na aresta de referência da peça.',
      'Mantenha a régua ou fita perfeitamente alinhada e esticada paralelamente à dimensão a ser medida.',
      'Posicione os olhos diretamente acima do traço de leitura (ângulo 0°) para evitar paralaxe.',
      'Leia a graduação mais próxima respeitando a resolução real da escala (0,5 mm ou 1 mm), sem inventar casas decimais além da resolução.',
    ],
    errorSources: [
      {
        title: 'Erro de paralaxe',
        detail:
          'Devido à espessura da régua ou da peça, olhar obliquamente desloca a borda da peça em relação aos traços em até 1 mm ou mais.',
      },
      {
        title: 'Desgaste da borda zero ou gancho empenado',
        detail:
          'Quedas entortam o gancho da trena ou desgastam o canto zero da régua; em réguas desgastadas, convém iniciar a medição a partir do traço de 10 mm e subtrair 10 mm no final.',
      },
      {
        title: 'Catenária ou inclinação da fita',
        detail:
          'Medir fora da linha reta ou com a fita frouxa sempre aumenta o valor lido em relação ao comprimento real.',
      },
    ],
    guidedDemo: {
      intro:
        'Compare a leitura direta na régua de 0,5 mm, o impacto da paralaxe e a compensação do gancho móvel na trena metálica.',
      demoVariantId: 'steel-ruler-05',
      demoRawValue: 64.5,
      steps: [
        {
          title: '1. Leitura direta em 0,5 mm (64,5 mm)',
          description:
            'A borda da peça alinha-se exatamente no traço intermediário entre 64 mm e 65 mm, indicando 64,5 mm.',
          highlightPart: 'ruler-scale',
          targetStatePatch: {
            variantId: 'steel-ruler-05',
            rawValue: 64.5,
            unit: 'mm',
            parallaxAngleDeg: 0,
            magnifierOpen: true,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Efeito da paralaxe (+18°)',
          description:
            'Olhando inclinado em 18°, a projeção visual desloca a leitura aparente sobre a escala. Sempre alinhe a vista na vertical.',
          highlightPart: 'parallax-view',
          targetStatePatch: {
            variantId: 'steel-ruler-05',
            rawValue: 64.5,
            parallaxAngleDeg: 18,
            magnifierOpen: true,
          },
        },
        {
          title: '3. Compensação do gancho na trena (modo interno)',
          description:
            'Na trena metálica, ao encostar o gancho em uma face interna, ele recua exatamente sua espessura (~1 mm) mantendo o zero real na face externa do gancho.',
          highlightPart: 'tape-hook',
          targetStatePatch: {
            variantId: 'tape-measure-1',
            rawValue: 245,
            tapeMode: 'internal',
            parallaxAngleDeg: 0,
            magnifierOpen: false,
          },
        },
      ],
    },
  },

  'bore-gauge': {
    instrumentId: 'bore-gauge',
    principle:
      'O súbito (medidor interno de dois pontos com guia autocentrante) mede diâmetros internos por comparação em relação a um anel-padrão (ou micrômetro calibrado). Como o instrumento precisa estar exatamente perpendicular ao eixo do furo, o operador realiza um suave movimento de balanço: o ponto de inversão (menor leitura do relógio) revela o diâmetro verdadeiro.',
    readingSteps: [
      'Ajuste o zero do relógio do súbito dentro do anel-padrão de referência (ex.: Ø 50,000 mm) localizando o ponto de inversão.',
      'Introduza o cabeçote no furo a ser inspecionado na profundidade desejada.',
      'Execute um movimento suave de balanço no plano axial do furo observando o ponteiro do relógio.',
      'Anote a leitura no ponto de inversão (menor valor de diâmetro); a diferença em relação ao zero indica o desvio frente ao anel-padrão.',
      'Repita a medição em 90° para detectar ovalização e em diferentes profundidades para detectar conicidade.',
    ],
    errorSources: [
      {
        title: 'Não localizar o ponto de inversão (erro de balanço)',
        detail:
          'Ler o súbito inclinado mede uma corda oblíqua sempre maior que o diâmetro real do furo (erro de cosseno geométrico).',
      },
      {
        title: 'Erro na calibração com o anel-padrão',
        detail:
          'Qualquer desvio ao zerar no anel-padrão (ou diferença de temperatura entre anel e peça) transfere-se integralmente para todas as medições.',
      },
      {
        title: 'Ponteira fixa inadequada ou folga na haste',
        detail:
          'Selecionar haste de extensão errada ou deixar a porca frouxa compromete a repetibilidade e desloca a pré-carga do relógio.',
      },
    ],
    guidedDemo: {
      intro:
        'Pratique a técnica do ponto de inversão no súbito e veja como detectar ovalização girando o instrumento em 90°.',
      demoVariantId: 'dial-001',
      demoRawValue: 50.04,
      steps: [
        {
          title: '1. Calibração no anel-padrão (50,00 mm)',
          description:
            'No anel-padrão de Ø 50,00 mm, o súbito alinhado a 0° marca desvio zero, servindo como referência absoluta.',
          highlightPart: 'master-ring',
          targetStatePatch: {
            variantId: 'dial-001',
            rawValue: 50.0,
            presetValue: 50,
            rockAngleDeg: 0,
            parallaxAngleDeg: 0,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Instrumento inclinado (+8° de balanço)',
          description:
            'Ao inserir no furo de Ø 50,04 mm com inclinação de 8°, a leitura aparente sobe artificialmente devido ao erro geométrico da corda inclinada.',
          highlightPart: 'rocking-axis',
          targetStatePatch: {
            variantId: 'dial-001',
            rawValue: 50.04,
            rockAngleDeg: 8,
            parallaxAngleDeg: 0,
          },
        },
        {
          title: '3. Ponto de inversão encontrado (0°)',
          description:
            'Balance o súbito até atingir 0°: o ponteiro inverte o sentido no valor mínimo, revelando o diâmetro verdadeiro de 50,04 mm (+0,04 mm sobre o padrão).',
          highlightPart: 'inversion-point',
          targetStatePatch: {
            variantId: 'dial-001',
            rawValue: 50.04,
            rockAngleDeg: 0,
            parallaxAngleDeg: 0,
          },
        },
      ],
    },
  },

  'dial-indicator': {
    instrumentId: 'dial-indicator',
    principle:
      'O relógio comparador amplifica pequenos deslocamentos lineares de um fuso apalpador por meio de um trem de engrenagens de precisão (ou transdutor digital). Cada volta completa do ponteiro principal equivale a 1,00 mm (100 divisões de 0,01 mm), enquanto o ponteiro menor contabiliza o número inteiro de voltas (mm).',
    readingSteps: [
      'Fixe o relógio rigidamente em uma base magnética ou suporte com o fuso perpendicular à superfície inspecionada.',
      'Aplique uma pré-carga de 1 a 2 voltas para permitir medições de desvios tanto positivos quanto negativos.',
      'Gire o aro externo (bezel) ou pressione ZERO para alinhar o zero com a posição inicial de referência.',
      'Ao deslocar ou girar a peça, leia primeiro o contador de voltas (mm inteiros) e some os centésimos do ponteiro principal.',
      'Para batimento (TIR) ou planicidade, subtraia a leitura mínima da leitura máxima observada durante a varredura.',
    ],
    errorSources: [
      {
        title: 'Erro no contador de voltas',
        detail:
          'Ler apenas o ponteiro grande e ignorar o ponteiro pequeno provoca erros exatos de 1,00 mm, 2,00 mm ou mais.',
      },
      {
        title: 'Desalinhamento do fuso (erro de cosseno)',
        detail:
          'Se o eixo do fuso não estiver perpendicular à superfície, o deslocamento medido não corresponde ao deslocamento normal real.',
      },
      {
        title: 'Folga mecânica (histerese) e rigidez do suporte',
        detail:
          'Braços longos mal travados flexionam durante o contato, mascarando variações de batimento e planicidade.',
      },
    ],
    guidedDemo: {
      intro:
        'Aprenda a combinar o contador de voltas com o ponteiro principal e a medir o batimento total (TIR) em um eixo.',
      demoVariantId: 'analog-001',
      demoRawValue: 2.34,
      steps: [
        {
          title: '1. Pré-carga inicial (2,00 mm)',
          description:
            'Aplicamos 2 voltas completas de pré-carga: o ponteiro menor marca "2" e o ponteiro principal está em "0".',
          highlightPart: 'revolution-counter',
          targetStatePatch: {
            variantId: 'analog-001',
            rawValue: 2.0,
            zeroOffset: 0,
            parallaxAngleDeg: 0,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Leitura combinada (2,34 mm)',
          description:
            'O ponteiro menor ultrapassou 2 voltas (2,00 mm) e o ponteiro grande aponta para 34 divisões (0,34 mm), totalizando 2,34 mm.',
          highlightPart: 'main-dial',
          targetStatePatch: {
            variantId: 'analog-001',
            rawValue: 2.34,
            parallaxAngleDeg: 0,
          },
        },
        {
          title: '3. Inspeção de batimento radial (90°)',
          description:
            'Com a peça acoplada, giramos o eixo até 90° (pico máximo do batimento) e observamos o desvio positivo em relação à pré-carga.',
          highlightPart: 'workpiece-runout',
          targetStatePatch: {
            variantId: 'analog-001',
            coupledToWorkpiece: true,
            workpieceAngleDeg: 90,
            parallaxAngleDeg: 0,
          },
        },
        {
          title: '4. Vale mínimo do batimento (270°)',
          description:
            'Em 270°, o ponteiro atinge o ponto mais baixo. A diferença total entre o pico em 90° e o vale em 270° é o TIR (batimento total).',
          highlightPart: 'workpiece-runout',
          targetStatePatch: {
            variantId: 'analog-001',
            coupledToWorkpiece: true,
            workpieceAngleDeg: 270,
            parallaxAngleDeg: 0,
          },
        },
      ],
    },
  },

  'dial-test-indicator': {
    instrumentId: 'dial-test-indicator',
    principle:
      'O relógio apalpador utiliza uma haste articulada bidirecional de pequeno curso (tipicamente ±0,40 mm) para centragem, alinhamento e verificação de batimento em locais de difícil acesso. Por operar com alavanca angular, sua exatidão depende criticamente do paralelismo da haste: inclinar a haste em ângulo θ introduz o erro de cosseno (leitura ampliada por 1 / cos θ).',
    readingSteps: [
      'Posicione a haste articulada quase paralela à superfície de medição (ângulo θ próximo de 0°, no máximo até 10°).',
      'Encoste a esfera apalpadora com leve pré-carga até centralizar o ponteiro no zero.',
      'Desloque a peça ou gire o eixo observando o sentido do ponteiro (+ ou −) no mostrador balanceado.',
      'Se não for possível manter θ = 0°, multiplique o valor lido por cos(θ) para obter o desvio verdadeiro.',
    ],
    errorSources: [
      {
        title: 'Erro de cosseno por inclinação da haste',
        detail:
          'A 20° de inclinação o erro já supera 6%; a 30° a leitura aparente fica mais de 15% maior do que o deslocamento real.',
      },
      {
        title: 'Troca de haste por comprimento diferente',
        detail:
          'Instalar uma ponta apalpadora mais longa ou mais curta que a especificada altera a relação de alavanca e descalibra a escala.',
      },
      {
        title: 'Sinal invertido no mostrador balanceado',
        detail:
          'Confundir o sentido horário/anti-horário do ponteiro inverte o diagnóstico de alinhamento em mesas e placas de torno.',
      },
    ],
    guidedDemo: {
      intro:
        'Observe na prática como a inclinação da haste do apalpador distorce a leitura pelo erro de cosseno e como eliminá-lo.',
      demoVariantId: 'analog-001',
      demoRawValue: 0.14,
      steps: [
        {
          title: '1. Alinhamento correto a 0° (+0,14 mm)',
          description:
            'Com a haste paralela à superfície (θ = 0°), cos(0°) = 1,000 e a leitura aparente é idêntica ao deslocamento real de +0,14 mm.',
          highlightPart: 'lever-alignment',
          targetStatePatch: {
            variantId: 'analog-001',
            rawValue: 0.14,
            cosineAngleDeg: 0,
            parallaxAngleDeg: 0,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Haste inclinada em 25° (erro de cosseno)',
          description:
            'Ao inclinar a haste em 25°, o fator 1/cos(25°) ≈ 1,103 amplia a indicação aparente para ~+0,15 mm, mesmo sem a peça ter se movido.',
          highlightPart: 'cosine-angle',
          targetStatePatch: {
            variantId: 'analog-001',
            rawValue: 0.14,
            cosineAngleDeg: 25,
            parallaxAngleDeg: 0,
          },
        },
        {
          title: '3. Correção do posicionamento e limite Passa/Não-Passa',
          description:
            'Retornando a haste a 0° e verificando um desvio de −0,03 mm dentro da tolerância ±0,05 mm, obtemos uma inspeção confiável e aprovada.',
          highlightPart: 'tolerance-band',
          targetStatePatch: {
            variantId: 'analog-001',
            rawValue: -0.03,
            cosineAngleDeg: 0,
            toleranceLower: -0.05,
            toleranceUpper: 0.05,
          },
        },
      ],
    },
  },

  'roughness-tester': {
    instrumentId: 'roughness-tester',
    principle:
      'O rugosímetro percorre a superfície com um apalpador de diamante de raio micrométrico e separa, por filtragem eletrônica (comprimento de amostragem ou cutoff λc), a rugosidade microgeométrica da ondulação macrogeométrica. Os parâmetros principais são Ra (desvio aritmético médio do perfil) e Rz (altura máxima média entre picos e vales), classificados segundo as classes ISO N4 a N10.',
    readingSteps: [
      'Selecione o comprimento de corte (cutoff λc: 0,25 mm, 0,8 mm ou 2,5 mm) compatível com a faixa de rugosidade esperada (ISO 4288).',
      'Posicione o rugosímetro perpendicularmente às marcas de avanço da ferramenta de usinagem.',
      'Acione o percurso de medição e aguarde o cálculo dos parâmetros Ra e Rz no perfil filtrado.',
      'Compare o valor de Ra obtido com o limite especificado no desenho técnico e sua respectiva classe ISO (ex.: N7 ≤ 1,6 µm).',
    ],
    errorSources: [
      {
        title: 'Seleção incorreta do cutoff (λc)',
        detail:
          'Um cutoff curto demais filtra irregularidades reais (subestimando Ra); um cutoff longo demais inclui ondulação da superfície (superestimando Ra).',
      },
      {
        title: 'Medição paralela às ranhuras de usinagem',
        detail:
          'Percorrer a peça na mesma direção dos sulcos da ferramenta gera valores artificialmente baixos; meça sempre transversalmente.',
      },
      {
        title: 'Vibrações externas ou superfície contaminada',
        detail:
          'Óleo, poeira abrasiva ou vibração da bancada introduzem picos falsos no perfil, elevando principalmente o parâmetro Rz.',
      },
    ],
    guidedDemo: {
      intro:
        'Compare três acabamentos industriais típicos (retificado, torneado e fresado) e observe a relação entre Ra, Rz, cutoff λc e classes ISO.',
      demoVariantId: 'standard-ra-rz',
      demoRawValue: 1.6,
      steps: [
        {
          title: '1. Torneamento de acabamento — ISO N7 (Ra 1,60 µm)',
          description:
            'Com cutoff λc = 0,8 mm, o perfil apresenta Ra = 1,60 µm (classe N7), típico de eixos torneados em acabamento.',
          highlightPart: 'profile-chart',
          targetStatePatch: {
            variantId: 'standard-ra-rz',
            rawValue: 1.6,
            cutoffMm: 0.8,
            toleranceLower: 0.4,
            toleranceUpper: 3.2,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Superfície retificada fina — ISO N5 (Ra 0,40 µm)',
          description:
            'Para superfícies retificadas abaixo de 0,4 µm, utiliza-se cutoff λc = 0,8 ou 0,25 mm; note a drástica redução da amplitude dos picos e vales.',
          highlightPart: 'cutoff-selector',
          targetStatePatch: {
            variantId: 'standard-ra-rz',
            rawValue: 0.4,
            cutoffMm: 0.25,
            toleranceLower: 0.1,
            toleranceUpper: 0.8,
          },
        },
        {
          title: '3. Acabamento fora de especificação (Ra 4,20 µm)',
          description:
            'Com Ra = 4,20 µm (classe N9) frente a um limite superior de 3,20 µm, o instrumento sinaliza reprovação (Não-Passa) e exige cutoff de 2,5 mm.',
          highlightPart: 'iso-grade',
          targetStatePatch: {
            variantId: 'standard-ra-rz',
            rawValue: 4.2,
            cutoffMm: 2.5,
            toleranceLower: 0.8,
            toleranceUpper: 3.2,
          },
        },
      ],
    },
  },

  protractor: {
    instrumentId: 'protractor',
    principle:
      'O transferidor de graus realiza medição angular direta sobre um arco semicircular graduado de 0° a 180° com resolução de 1°. É amplamente usado em caldeiraria, dobra de chapas e conferência rápida de chanfros.',
    readingSteps: [
      'Apoie firmemente a base de referência do transferidor em uma das faces que formam o ângulo.',
      'Gire a lâmina móvel até que ela assente completamente na segunda face sem frestas de luz.',
      'Trave o parafuso central e alinhe o olhar perpendicularmente ao ponteiro indicador (0°).',
      'Verifique se o ângulo medido é agudo (< 90°) ou obtuso (> 90°) para escolher corretamente a escala crescente ou decrescente do arco.',
    ],
    errorSources: [
      {
        title: 'Confusão entre ângulo e suplementar (180° − θ)',
        detail:
          'Ler a numeração oposta do semicírculo produz um erro grosseiro (por exemplo, ler 135° em um chanfro visualmente agudo de 45°).',
      },
      {
        title: 'Erro de paralaxe no indicador',
        detail:
          'Devido à folga entre o ponteiro e o disco graduado, olhar de lado desvia facilmente a leitura em 1° a 2°.',
      },
      {
        title: 'Assentamento incompleto da base ou lâmina',
        detail:
          'Rebarbas nos cantos ou folga no encosto alteram imediatamente o ângulo medido.',
      },
    ],
    guidedDemo: {
      intro:
        'Veja como identificar ângulos agudos e obtusos no transferidor de 1° e evitar o erro de paralaxe.',
      demoVariantId: 'analog-1deg',
      demoRawValue: 47,
      steps: [
        {
          title: '1. Leitura de ângulo agudo (47°)',
          description:
            'A lâmina forma um ângulo menor que 90°. O indicador aponta exatamente para 47° na escala principal.',
          highlightPart: 'protractor-arc',
          targetStatePatch: {
            variantId: 'analog-1deg',
            rawValue: 47,
            parallaxAngleDeg: 0,
            magnifierOpen: false,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Influência da paralaxe (+18°)',
          description:
            'Com a visão inclinada em 18°, o indicador aparenta estar deslocado sobre a graduação. Alinhe a vista sempre a 0°.',
          highlightPart: 'parallax-view',
          targetStatePatch: {
            variantId: 'analog-1deg',
            rawValue: 47,
            parallaxAngleDeg: 18,
          },
        },
        {
          title: '3. Leitura de ângulo obtuso (133°)',
          description:
            'Para peças com abertura maior que 90°, confirme visualmente que o ângulo é obtuso antes de registrar 133° (suplementar de 47°).',
          highlightPart: 'protractor-arc',
          targetStatePatch: {
            variantId: 'analog-1deg',
            rawValue: 133,
            parallaxAngleDeg: 0,
          },
        },
      ],
    },
  },

  'bevel-protractor': {
    instrumentId: 'bevel-protractor',
    principle:
      'O goniômetro universal emprega um disco graduado em quatro quadrantes de 0° a 90° combinado a um nônio circular duplo de 12 divisões para cada lado, abrangendo 23° do disco principal. Cada divisão do nônio corresponde a 5 minutos de arco (5\', ou 1/12 de grau), permitindo medições angulares de alta precisão.',
    readingSteps: [
      'Apoie o corpo e a lâmina ajustável nas superfícies da peça e trave o disco.',
      'Observe o sentido em que os graus crescem a partir do "0" da escala principal até o "0" do nônio (sentido horário ou anti-horário).',
      'Leia o número inteiro de graus imediatamente anterior ao traço "0" do nônio.',
      'Siga obrigatoriamente na MESMA direção de leitura do disco para localizar qual traço do nônio (0\', 5\', 10\'... 55\') coincide com um traço da escala fixa.',
      'Expresse o resultado em graus e minutos (ex.: 37° 25\').',
    ],
    errorSources: [
      {
        title: 'Ler o lado errado do nônio duplo',
        detail:
          'Ler os minutos no lado oposto ao sentido crescente dos graus produz o complemento (60\' − m), gerando erro de até 55\'.',
      },
      {
        title: 'Paralaxe na lupa integrada',
        detail:
          'Os traços do disco e do nônio circular são muito finos; olhar fora de eixo desloca a coincidência em 5\' a 10\'.',
      },
      {
        title: 'Confusão de quadrante (ângulo complementar)',
        detail:
          'Ao medir ângulos agudos ou obtusos conforme o lado de apoio da lâmina, é indispensável conferir se a leitura direta é θ ou 180° − θ.',
      },
    ],
    guidedDemo: {
      intro:
        'Domine a leitura em graus e minutos (5\') no nônio circular duplo do goniômetro universal.',
      demoVariantId: 'analog-5min',
      demoRawValue: 37 + 25 / 60,
      steps: [
        {
          title: '1. Graus inteiros no disco (37°)',
          description:
            'O zero do nônio ultrapassou 37° na escala do disco principal. A parte inteira da leitura é 37°.',
          highlightPart: 'main-disc',
          targetStatePatch: {
            variantId: 'analog-5min',
            rawValue: 37 + 25 / 60,
            unit: 'dms',
            parallaxAngleDeg: 0,
            magnifierOpen: false,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Minutos no nônio de 5\' com lupa (25\')',
          description:
            'Seguindo no mesmo sentido crescente dos graus, o 5º traço do nônio (25\') coincide perfeitamente com um traço do disco: resultado 37° 25\'.',
          highlightPart: 'vernier-arc',
          targetStatePatch: {
            variantId: 'analog-5min',
            rawValue: 37 + 25 / 60,
            parallaxAngleDeg: 0,
            magnifierOpen: true,
          },
        },
        {
          title: '3. Nova leitura de verificação (62° 40\')',
          description:
            'Em 62° 40\', o zero do nônio está próximo de 63°, mas ainda antes dele; o traço de 40\' alinha-se claramente na lupa.',
          highlightPart: 'vernier-arc',
          targetStatePatch: {
            variantId: 'analog-5min',
            rawValue: 62 + 40 / 60,
            parallaxAngleDeg: 0,
            magnifierOpen: true,
          },
        },
      ],
    },
  },

  'spirit-level': {
    instrumentId: 'spirit-level',
    principle:
      'O nível de bolha de precisão utiliza uma ampola de vidro retificada com curvatura interna de raio muito grande (dezenas de metros). Pequeníssimas inclinações deslocam a bolha de ar ao longo de graduações calibradas em mm/m (por exemplo, 0,02 mm/m ou 0,05 mm/m por divisão), equivalentes ao desnível em milímetros a cada 1 metro de comprimento.',
    readingSteps: [
      'Limpe cuidadosamente a superfície da máquina e a base prismática do nível de precisão.',
      'Aguarde alguns segundos após apoiar o nível para que a bolha estabilize completamente.',
      'Observe de cima (0° de paralaxe) quantas divisões a bolha se deslocou em relação à marcação central.',
      'Multiplique o número de divisões deslocadas pela sensibilidade do nível (0,02 ou 0,05 mm/m) para obter a inclinação em mm/m.',
      'Para obter o desnível real em mm sobre um comprimento L, multiplique a leitura (mm/m) por (L / 1000).',
    ],
    errorSources: [
      {
        title: 'Erro de zero da própria ampola',
        detail:
          'Sempre confirme a calibração invertendo o nível em 180° na mesma posição: se a bolha não marcar o mesmo valor em sentido oposto, há erro de zero.',
      },
      {
        title: 'Aquecimento pela mão ou iluminação próxima',
        detail:
          'O calor altera o tamanho da bolha e gera correntes de convecção na ampola, falseando o nivelamento de alta precisão.',
      },
      {
        title: 'Paralaxe ao ler as extremidades da bolha',
        detail:
          'Olhar obliquamente faz a borda da bolha parecer deslocada em até meia ou uma divisão inteira.',
      },
    ],
    guidedDemo: {
      intro:
        'Entenda como converter o deslocamento da bolha em inclinação (mm/m) e desnível real em milímetros ao longo de um barramento.',
      demoVariantId: 'precision-002',
      demoRawValue: 0.06,
      steps: [
        {
          title: '1. Superfície perfeitamente nivelada (0,00 mm/m)',
          description:
            'Quando a superfície está horizontal, a bolha fica perfeitamente centrada entre os traços de referência.',
          highlightPart: 'vial-center',
          targetStatePatch: {
            variantId: 'precision-002',
            rawValue: 0,
            levelBaseLengthMm: 1000,
            parallaxAngleDeg: 0,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Deslocamento de 3 divisões (+0,06 mm/m)',
          description:
            'No nível de 0,02 mm/m, 3 divisões para a direita significam +0,06 mm/m — ou seja, 0,06 mm de desnível a cada 1000 mm.',
          highlightPart: 'vial-graduations',
          targetStatePatch: {
            variantId: 'precision-002',
            rawValue: 0.06,
            levelBaseLengthMm: 1000,
            parallaxAngleDeg: 0,
          },
        },
        {
          title: '3. Cálculo de desnível em base de 500 mm',
          description:
            'Mantendo +0,06 mm/m sobre uma base de 500 mm (0,5 m), o desnível real entre as extremidades é metade: 0,030 mm.',
          highlightPart: 'height-diff',
          targetStatePatch: {
            variantId: 'precision-002',
            rawValue: 0.06,
            levelBaseLengthMm: 500,
            parallaxAngleDeg: 0,
          },
        },
        {
          title: '4. Inclinação negativa (−0,14 mm/m)',
          description:
            'Quando a bolha se desloca 7 divisões para a esquerda, o lado esquerdo está mais alto, indicando −0,14 mm/m.',
          highlightPart: 'vial-graduations',
          targetStatePatch: {
            variantId: 'precision-002',
            rawValue: -0.14,
            levelBaseLengthMm: 1000,
            parallaxAngleDeg: 0,
          },
        },
      ],
    },
  },

  'digital-inclinometer': {
    instrumentId: 'digital-inclinometer',
    principle:
      'O inclinômetro digital emprega um sensor acelerômetro/MEMS de gravidade para medir o ângulo em relação à horizontal (ou a uma referência zerada com a tecla ZERO). Ele converte instantaneamente o ângulo θ em inclinação linear (mm/m = 1000 · tan θ) e em porcentagem de declive (% = 100 · tan θ).',
    readingSteps: [
      'Apoie a base magnética sobre a superfície de referência; se desejar medir um ângulo relativo, pressione ZERO.',
      'Selecione a unidade exigida pelo projeto técnico: graus (°), mm/m ou porcentagem (%).',
      'Aguarde a estabilização do visor digital e observe o sinal (+ / −) e as setas de direção do declive.',
      'Use a função HOLD para congelar a leitura em locais de visualização difícil antes de retirar o instrumento.',
    ],
    errorSources: [
      {
        title: 'Esquecer um ZERO relativo ativo',
        detail:
          'Medir uma superfície esperando ângulo absoluto enquanto há um offset de ZERO memorizado desloca toda a leitura.',
      },
      {
        title: 'Erro de unidade (° vs % vs mm/m)',
        detail:
          'Para pequenos ângulos, 1° equivale a ~1,75% ou ~17,46 mm/m; confundir graus com porcentagem gera desvios severos em rampas e calhas.',
      },
      {
        title: 'Desalinhamento transversal (rolagem lateral)',
        detail:
          'Inclinar o inclinômetro lateralmente fora do plano de medição reduz a componente gravitacional medida e subestima o ângulo.',
      },
    ],
    guidedDemo: {
      intro:
        'Explore a conversão instantânea entre graus (°), mm/m e porcentagem (%) e o uso da tecla HOLD no inclinômetro digital.',
      demoVariantId: 'digital-005',
      demoRawValue: 2.35,
      steps: [
        {
          title: '1. Leitura em graus decimais (2,35°)',
          description:
            'Com o inclinômetro em referência absoluta (ZERO = 0), o visor indica uma inclinação de +2,35°.',
          highlightPart: 'lcd-display',
          targetStatePatch: {
            variantId: 'digital-005',
            rawValue: 2.35,
            unit: 'deg',
            zeroOffset: 0,
            isHeld: false,
            coupledToWorkpiece: false,
          },
        },
        {
          title: '2. Conversão para mm/m',
          description:
            'Alternando para mm/m, o instrumento calcula 1000 × tan(2,35°) ≈ 41,0 mm/m, facilitando o ajuste de calços em máquinas.',
          highlightPart: 'unit-button',
          targetStatePatch: {
            variantId: 'digital-005',
            rawValue: 2.35,
            unit: 'mm/m',
            isHeld: false,
          },
        },
        {
          title: '3. Conversão para porcentagem (%) e HOLD',
          description:
            'Em porcentagem, 100 × tan(2,35°) ≈ 4,10%. Ativando HOLD, a leitura fica travada no visor para registro seguro.',
          highlightPart: 'hold-button',
          targetStatePatch: {
            variantId: 'digital-005',
            rawValue: 2.35,
            unit: 'percent',
            isHeld: true,
          },
        },
      ],
    },
  },
};

/**
 * Returns the complete pedagogical lesson and interactive guided demo for an instrument.
 */
export function getInstrumentLesson(instrumentId: InstrumentId): InstrumentLesson {
  return INSTRUMENT_LESSONS[instrumentId];
}
