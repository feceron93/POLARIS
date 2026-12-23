import {
  AppNotification,
  ConfirmationReason,
  PurchaseOrder,
  PurchaseOrderSku,
  SalesChannel,
  Shipment,
  TechnicalReviewStatus,
} from '../types/planning';
import { INITIAL_FACTORIES } from './registries';

export const FACTORIES = INITIAL_FACTORIES;

// Deterministic PRNG (Mulberry32) so seeded 250,000-pair portfolio stays stable
function createRng(seed: number) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addDaysISO(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

interface WarehouseSpec {
  hub: string;
  country: string;
  segment: string;
  currency: 'BRL' | 'USD' | 'EUR';
  customers: string[];
}

const WAREHOUSE_SPECS: WarehouseSpec[] = [
  {
    hub: 'CLOG',
    country: 'FRANÇA (LE HAVRE)',
    segment: 'WHEU',
    currency: 'EUR',
    customers: ['Galeries Atlantique', 'Maison Nord', 'Atelier Seine'],
  },
  {
    hub: 'LOGIN',
    country: 'FRANÇA (LE HAVRE)',
    segment: 'ECRT',
    currency: 'EUR',
    customers: ['Boutique Lumière', 'E-Com Europa', 'Passarela Paris'],
  },
  {
    hub: 'SDB US',
    country: 'EUA (PHILADELPHIA)',
    segment: 'WHUS',
    currency: 'USD',
    customers: ['East Coast Urban', 'Liberty Footwear', 'Keystone Retail'],
  },
  {
    hub: 'SDB UK',
    country: 'REINO UNIDO (LONDON)',
    segment: 'WHUK',
    currency: 'EUR',
    customers: ['Thames Collective', 'Camden Studio', 'Albion Footwear'],
  },
  {
    hub: 'SDB AUS',
    country: 'AUSTRÁLIA (SYDNEY)',
    segment: 'WHAU',
    currency: 'USD',
    customers: ['Harbour Walk', 'Pacific Steps', 'Southern Cross'],
  },
  {
    hub: 'SDB CAN',
    country: 'CANADÁ (TORONTO)',
    segment: 'WHCA',
    currency: 'USD',
    customers: ['Maple Urban', 'Ontario Select', 'North Trail'],
  },
  {
    hub: 'SDB MEX',
    country: 'MÉXICO (VERA CRUZ)',
    segment: 'WHMX',
    currency: 'USD',
    customers: ['Casa Reforma', 'Veracruz Moda', 'Altamira Steps'],
  },
  {
    hub: 'SDB KO',
    country: 'COREIA DO SUL (BUSAN)',
    segment: 'WHKR',
    currency: 'USD',
    customers: ['Seoul Concept', 'Busan Harbor Store', 'Han River Co'],
  },
  {
    hub: 'CHINA',
    country: 'CHINA (SHANGHAI)',
    segment: 'WHCN',
    currency: 'USD',
    customers: ['Bund Gallery', 'Huangpu Retail', 'Lotus Concept'],
  },
  {
    hub: 'FM BRASIL',
    country: 'BRASIL (ITAPOÁ / RG)',
    segment: 'WHBR',
    currency: 'BRL',
    customers: ['Passo Brasil Loja', 'Flagship Jardins', 'E-Com Nacional'],
  },
];

interface FactorySkuPriceSpec {
  sapReference: string;
  genericRef: string;
  target: 'WOMAN' | 'MAN' | 'KID' | 'JUNIOR';
  department: PurchaseOrderSku['department'];
  unitPrice: number;
  fabric: string;
}

type FactoryCodeKey =
  | 'PORSCHE'
  | 'LIGEIRINHO'
  | 'BORRACHUDA'
  | 'PLANKTON'
  | 'LUSITANA';

// Catálogo exato da Lista de Preços Oficial (somente referências precificadas por fábrica)
const FACTORY_PRICE_CATALOG: Record<FactoryCodeKey, FactorySkuPriceSpec[]> = {
  PORSCHE: [
    {
      sapReference: 'CP0321435A',
      genericRef: 'CP0321435A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 149.78,
      fabric: 'COURO ECOLÓGICO',
    },
    {
      sapReference: 'CP0321435B',
      genericRef: 'CP0321435B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 166.42,
      fabric: 'COURO ECOLÓGICO',
    },
    {
      sapReference: 'RC0322451A',
      genericRef: 'RC0322451A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 163.77,
      fabric: 'COURO ECOLÓGICO',
    },
    {
      sapReference: 'RC0322451B',
      genericRef: 'RC0322451B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 181.97,
      fabric: 'COURO ECOLÓGICO',
    },
    {
      sapReference: 'VO0320888A',
      genericRef: 'VO0320888A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 155.77,
      fabric: 'CAMURÇA / COURO',
    },
    {
      sapReference: 'VO0320888B',
      genericRef: 'VO0320888B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 173.08,
      fabric: 'CAMURÇA / COURO',
    },
  ],
  LIGEIRINHO: [
    ...['210', '220', '230', '240', '250', '260', '270'].map(
      (sz): FactorySkuPriceSpec => ({
        sapReference: `AE0222610C${sz}`,
        genericRef: 'AE0222610C',
        target: 'KID',
        department: 'Kids',
        unitPrice: 135.55,
        fabric: 'COURO / VELCRO',
      })
    ),
    ...['280', '290', '300', '310', '320', '330', '340', '350'].map(
      (sz): FactorySkuPriceSpec => ({
        sapReference: `AE0222610C${sz}`,
        genericRef: 'AE0222610C',
        target: 'JUNIOR',
        department: 'Kids',
        unitPrice: 150.61,
        fabric: 'COURO / VELCRO',
      })
    ),
    ...['210', '220', '230', '240', '250', '260', '270'].map(
      (sz): FactorySkuPriceSpec => ({
        sapReference: `AE0322615C${sz}`,
        genericRef: 'AE0322615C',
        target: 'KID',
        department: 'Kids',
        unitPrice: 130.38,
        fabric: 'LONA / CAMURÇA',
      })
    ),
    ...['280', '290', '300', '310', '320', '330', '340', '350'].map(
      (sz): FactorySkuPriceSpec => ({
        sapReference: `AE0322615C${sz}`,
        genericRef: 'AE0322615C',
        target: 'JUNIOR',
        department: 'Kids',
        unitPrice: 144.87,
        fabric: 'LONA / CAMURÇA',
      })
    ),
  ],
  BORRACHUDA: [
    {
      sapReference: 'MO3921636A',
      genericRef: 'MO3921636A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 52.66,
      fabric: 'BORRACHA VULCANIZADA',
    },
    {
      sapReference: 'MO3921636B',
      genericRef: 'MO3921636B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 70.95,
      fabric: 'BORRACHA VULCANIZADA',
    },
    {
      sapReference: 'MO3921638A',
      genericRef: 'MO3921638A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 52.66,
      fabric: 'BORRACHA VULCANIZADA',
    },
    {
      sapReference: 'MO3921638B',
      genericRef: 'MO3921638B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 70.95,
      fabric: 'BORRACHA VULCANIZADA',
    },
    {
      sapReference: 'MO3921639A',
      genericRef: 'MO3921639A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 52.66,
      fabric: 'BORRACHA VULCANIZADA',
    },
    {
      sapReference: 'MO3921639B',
      genericRef: 'MO3921639B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 70.95,
      fabric: 'BORRACHA VULCANIZADA',
    },
    {
      sapReference: 'MO3922539A',
      genericRef: 'MO3922539A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 52.66,
      fabric: 'BORRACHA VULCANIZADA',
    },
    {
      sapReference: 'MO3922539B',
      genericRef: 'MO3922539B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 70.95,
      fabric: 'BORRACHA VULCANIZADA',
    },
  ],
  PLANKTON: [
    {
      sapReference: 'CP0321435A',
      genericRef: 'CP0321435A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 172.5,
      fabric: 'COURO ECOLÓGICO',
    },
    {
      sapReference: 'CP0321435B',
      genericRef: 'CP0321435B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 183.03,
      fabric: 'COURO ECOLÓGICO',
    },
    {
      sapReference: 'RC0322451A',
      genericRef: 'RC0322451A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 178.02,
      fabric: 'COURO ECOLÓGICO',
    },
    {
      sapReference: 'RC0322451B',
      genericRef: 'RC0322451B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 188.08,
      fabric: 'COURO ECOLÓGICO',
    },
    {
      sapReference: 'VO0320888A',
      genericRef: 'VO0320888A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 174.02,
      fabric: 'CAMURÇA / COURO',
    },
    {
      sapReference: 'VO0320888B',
      genericRef: 'VO0320888B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 183.07,
      fabric: 'CAMURÇA / COURO',
    },
  ],
  LUSITANA: [
    {
      sapReference: 'DH0322659A',
      genericRef: 'DH0322659A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 32.79,
      fabric: 'COURO EUROPEU',
    },
    {
      sapReference: 'DH0322659B',
      genericRef: 'DH0322659B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 34.66,
      fabric: 'COURO EUROPEU',
    },
    {
      sapReference: 'DH0322660A',
      genericRef: 'DH0322660A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 33.03,
      fabric: 'COURO EUROPEU',
    },
    {
      sapReference: 'DH0322660B',
      genericRef: 'DH0322660B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 34.36,
      fabric: 'COURO EUROPEU',
    },
    {
      sapReference: 'DH0322663A',
      genericRef: 'DH0322663A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 32.97,
      fabric: 'COURO EUROPEU',
    },
    {
      sapReference: 'DH0322663B',
      genericRef: 'DH0322663B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 34.88,
      fabric: 'COURO EUROPEU',
    },
    {
      sapReference: 'GW0222696A',
      genericRef: 'GW0222696A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 39.96,
      fabric: 'CAMURÇA / MALHA',
    },
    {
      sapReference: 'NS3421942A',
      genericRef: 'NS3421942A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 30.58,
      fabric: 'MALHA / CAMURÇA',
    },
    {
      sapReference: 'NS3421942B',
      genericRef: 'NS3421942B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 31.32,
      fabric: 'MALHA / CAMURÇA',
    },
    {
      sapReference: 'NS3422505A',
      genericRef: 'NS3422505A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 30.58,
      fabric: 'MALHA / CAMURÇA',
    },
    {
      sapReference: 'NS3422505B',
      genericRef: 'NS3422505B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 31.32,
      fabric: 'MALHA / CAMURÇA',
    },
    {
      sapReference: 'NS3422508A',
      genericRef: 'NS3422508A',
      target: 'WOMAN',
      department: 'Women',
      unitPrice: 30.99,
      fabric: 'MALHA / CAMURÇA',
    },
    {
      sapReference: 'NS3422508B',
      genericRef: 'NS3422508B',
      target: 'MAN',
      department: 'Men',
      unitPrice: 31.77,
      fabric: 'MALHA / CAMURÇA',
    },
  ],
};

const COLORS = [
  'BRANCO-GELO',
  'BRANCO_PRETO',
  'AREIA_GELO',
  'GELO_MARINHO',
  'TERRACOTA_CREME',
  'PRETO_TOTAL',
  'CARVÃO_GELO',
  'CASCALHO_OLIVA',
  'AZUL_CINZA',
  'BRANCO_GRAFITE',
  'DUNA_MEL',
  'CRU_CHUMBO',
];

const CHANNELS: SalesChannel[] = [
  'Wholesale',
  'E-commerce',
  'Retail',
  'Distribuidor',
];

const DROPS = ['D01', 'D02', 'D03', 'D04'] as const;

const DROP_BASE_OFFSETS: Record<(typeof DROPS)[number], [number, number]> = {
  D01: [2, 20],
  D02: [24, 46],
  D03: [50, 72],
  D04: [76, 98],
};

const REVIEWERS = [
  'Ana Paula (Eng. Produto)',
  'Lucas Ferreira (Eng. Produto)',
  'Patrícia Nogueira (Eng. Produto)',
];

const DELAY_REASONS: ConfirmationReason[] = [
  'Material',
  'Operacional',
  'Qualidade',
  'Desenvolvimento',
];

function splitPairsAcrossSkus(
  totalPairs: number,
  skuCount: number,
  minPerSku: number,
  rng: () => number
): number[] {
  const safeMin = Math.min(minPerSku, Math.floor(totalPairs / skuCount));
  const remaining = totalPairs - safeMin * skuCount;
  const weights = Array.from({ length: skuCount }, () => 0.4 + rng() * 1.4);
  const weightSum = weights.reduce((s, w) => s + w, 0);

  const allocations = weights.map(
    (w) => safeMin + Math.floor((remaining * w) / weightSum)
  );
  let diff = totalPairs - allocations.reduce((s, v) => s + v, 0);
  let idx = 0;
  while (diff > 0) {
    allocations[idx % skuCount] += 1;
    diff -= 1;
    idx += 1;
  }
  return allocations;
}

const SIMULATED_PRICE_OVERRIDES: Record<
  string,
  { drop: string; sapReference: string; fakePrice: number }
> = {
  PORSCHE: {
    drop: 'D01',
    sapReference: 'CP0321435A', // Lista: 149.78
    fakePrice: 156.4,
  },
  LIGEIRINHO: {
    drop: 'D02',
    sapReference: 'AE0222610C310', // Lista: 150.61
    fakePrice: 158.9,
  },
  BORRACHUDA: {
    drop: 'D03',
    sapReference: 'MO3921636A', // Lista: 52.66
    fakePrice: 56.1,
  },
  PLANKTON: {
    drop: 'D04',
    sapReference: 'RC0322451B', // Lista: 188.08
    fakePrice: 179.5,
  },
  LUSITANA: {
    drop: 'D03',
    sapReference: 'DH0322659A', // Lista: 32.79
    fakePrice: 35.2,
  },
};

function buildInitialDataset(): {
  orders: PurchaseOrder[];
  shipments: Shipment[];
  notifications: AppNotification[];
} {
  const rng = createRng(20270315);
  const TARGET_TOTAL_PAIRS = 250000;

  interface OrderBlueprint {
    vendor: FactoryCodeKey;
    drop: (typeof DROPS)[number];
    whSpec: WarehouseSpec;
    channel: SalesChannel;
    targetPairs: number;
  }

  // Distribuição de POs para somar exatamente 250.000 pares:
  // - BORRACHUDA: 48 POs de 250..500 pares (~18.000 pares)
  // - LUSITANA:   56 POs de 250..500 pares (~21.000 pares)
  // - PORSCHE:    16 POs de 1.500..7.000 pares (~69.000 pares)
  // - LIGEIRINHO: 18 POs de 1.500..7.000 pares (~72.000 pares)
  // - PLANKTON:   16 POs de 1.500..7.000 pares (~70.000 pares)
  const factoryCounts: { vendor: FactoryCodeKey; count: number; small: boolean }[] = [
    { vendor: 'PORSCHE', count: 16, small: false },
    { vendor: 'LIGEIRINHO', count: 18, small: false },
    { vendor: 'PLANKTON', count: 16, small: false },
    { vendor: 'BORRACHUDA', count: 48, small: true },
    { vendor: 'LUSITANA', count: 56, small: true },
  ];

  // Cria blueprints com alternância de fábricas, DROPs e destinos
  const rawList: { vendor: FactoryCodeKey; small: boolean }[] = [];
  const remaining = new Map(factoryCounts.map((f) => [f.vendor, f.count]));
  const totalPos = factoryCounts.reduce((s, f) => s + f.count, 0);

  while (rawList.length < totalPos) {
    for (const fc of factoryCounts) {
      const rem = remaining.get(fc.vendor) || 0;
      if (rem > 0) {
        rawList.push({ vendor: fc.vendor, small: fc.small });
        remaining.set(fc.vendor, rem - 1);
      }
    }
  }

  const perFactoryIndex: Record<FactoryCodeKey, number> = {
    PORSCHE: 0,
    LIGEIRINHO: 0,
    BORRACHUDA: 0,
    PLANKTON: 0,
    LUSITANA: 0,
  };

  const blueprints: OrderBlueprint[] = rawList.map((item, idx) => {
    const fIdx = perFactoryIndex[item.vendor]++;
    const drop = DROPS[fIdx % DROPS.length];
    // Garante cobertura equilibrada de todos os 10 destinos por fábrica e globalmente
    const whSpec =
      WAREHOUSE_SPECS[(fIdx + idx * 3) % WAREHOUSE_SPECS.length];
    const channel = CHANNELS[(fIdx + idx) % CHANNELS.length];

    let targetPairs = 0;
    if (item.small) {
      // Estritamente entre 250 e 500 pares para LUSITANA e BORRACHUDA
      targetPairs = 260 + Math.floor(rng() * 231); // 260..490
    } else {
      // Pesos iniciais diversificados para pedidos grandes (1.500..7.000 pares)
      const band = fIdx % 3;
      if (band === 0) {
        targetPairs = 1650 + Math.floor(rng() * 1150); // 1.650..2.800
      } else if (band === 1) {
        targetPairs = 3400 + Math.floor(rng() * 1500); // 3.400..4.900
      } else {
        targetPairs = 5100 + Math.floor(rng() * 1650); // 5.100..6.750
      }
    }

    return {
      vendor: item.vendor,
      drop,
      whSpec,
      channel,
      targetPairs,
    };
  });

  // Ajusta exatamente os pedidos grandes para fechar 250.000 pares respeitando 1.500..7.000
  const smallTotal = blueprints
    .filter((b) => b.vendor === 'BORRACHUDA' || b.vendor === 'LUSITANA')
    .reduce((s, b) => s + b.targetPairs, 0);
  const targetLargeTotal = TARGET_TOTAL_PAIRS - smallTotal;

  const largeIndices = blueprints
    .map((b, i) =>
      b.vendor !== 'BORRACHUDA' && b.vendor !== 'LUSITANA' ? i : -1
    )
    .filter((i) => i >= 0);

  const currentLargeSum = largeIndices.reduce(
    (s, i) => s + blueprints[i].targetPairs,
    0
  );
  const scale = targetLargeTotal / currentLargeSum;

  largeIndices.forEach((i) => {
    const scaled = Math.round(blueprints[i].targetPairs * scale);
    blueprints[i].targetPairs = Math.min(6950, Math.max(1550, scaled));
  });

  let largeDelta =
    targetLargeTotal -
    largeIndices.reduce((s, i) => s + blueprints[i].targetPairs, 0);

  let cursor = 0;
  while (largeDelta !== 0) {
    const i = largeIndices[cursor % largeIndices.length];
    if (largeDelta > 0 && blueprints[i].targetPairs < 7000) {
      const step = Math.min(largeDelta, 7000 - blueprints[i].targetPairs, 25);
      blueprints[i].targetPairs += step;
      largeDelta -= step;
    } else if (largeDelta < 0 && blueprints[i].targetPairs > 1500) {
      const step = Math.min(-largeDelta, blueprints[i].targetPairs - 1500, 25);
      blueprints[i].targetPairs -= step;
      largeDelta += step;
    }
    cursor += 1;
  }

  // Controle de cursor por fábrica para garantir que 100% das referências da lista apareçam
  const catalogCursor: Record<FactoryCodeKey, number> = {
    PORSCHE: 0,
    LIGEIRINHO: 0,
    BORRACHUDA: 0,
    PLANKTON: 0,
    LUSITANA: 0,
  };

  const overrideOccurrenceCounter: Record<FactoryCodeKey, number> = {
    PORSCHE: 0,
    LIGEIRINHO: 0,
    BORRACHUDA: 0,
    PLANKTON: 0,
    LUSITANA: 0,
  };

  const orders: PurchaseOrder[] = blueprints.map((bp, i) => {
    const poNum = String(4500130000 + i);
    const poId = `po-${poNum}`;
    const catalog = FACTORY_PRICE_CATALOG[bp.vendor];
    const customer = bp.whSpec.customers[i % bp.whSpec.customers.length];
    const season = bp.drop === 'D01' || bp.drop === 'D02' ? 'SS27' : 'AW27';

    const [minOff, maxOff] = DROP_BASE_OFFSETS[bp.drop];
    const baseXfOffset =
      minOff + Math.floor(rng() * (maxOff - minOff + 1));
    const baseXfDate = addDaysISO('2026-12-08', baseXfOffset);
    const whDate = addDaysISO(baseXfDate, bp.vendor === 'LUSITANA' ? 14 : 42);

    const reviewStatus: TechnicalReviewStatus =
      rng() < 0.82 ? 'Liberada' : 'Pendente';

    // Quantidade de referências distintas no pedido
    let skuCount: number;
    if (bp.vendor === 'LIGEIRINHO') {
      skuCount = 6 + Math.floor(rng() * 7); // 6..12 tamanhos Kid/Junior
    } else if (bp.vendor === 'LUSITANA') {
      skuCount = 3 + Math.floor(rng() * 4); // 3..6 refs
    } else if (bp.vendor === 'BORRACHUDA') {
      skuCount = 2 + Math.floor(rng() * 4); // 2..5 refs
    } else {
      // PORSCHE & PLANKTON (6 refs disponíveis)
      skuCount = 3 + Math.floor(rng() * 4); // 3..6 refs
    }
    skuCount = Math.min(skuCount, catalog.length);

    // Seleciona SKUs exclusivos da fábrica garantindo cobertura rotativa de todo o catálogo
    const chosenSpecs: FactorySkuPriceSpec[] = [];
    const usedRefs = new Set<string>();
    const startIdx = catalogCursor[bp.vendor];
    for (let step = 0; step < catalog.length && chosenSpecs.length < skuCount; step++) {
      const candidate = catalog[(startIdx + step) % catalog.length];
      if (!usedRefs.has(candidate.sapReference)) {
        usedRefs.add(candidate.sapReference);
        chosenSpecs.push(candidate);
      }
    }
    catalogCursor[bp.vendor] = (startIdx + skuCount) % catalog.length;

    const minPerSku =
      bp.vendor === 'BORRACHUDA' || bp.vendor === 'LUSITANA' ? 35 : 180;
    const skuPairsList = splitPairsAcrossSkus(
      bp.targetPairs,
      chosenSpecs.length,
      minPerSku,
      rng
    );

    const skus: PurchaseOrderSku[] = chosenSpecs.map((spec, sIdx) => {
      const pairs = skuPairsList[sIdx];
      const override = SIMULATED_PRICE_OVERRIDES[bp.vendor];
      let useOverridePrice = false;
      if (
        override &&
        bp.drop === override.drop &&
        spec.sapReference === override.sapReference
      ) {
        const hitIndex = overrideOccurrenceCounter[bp.vendor]++;
        // Altera aleatoriamente apenas metade dos pedidos daquela referência/DROP
        useOverridePrice = hitIndex % 2 === 0;
      }
      const effectiveUnitPrice = useOverridePrice
        ? override.fakePrice
        : spec.unitPrice;
      const amount = Number((pairs * effectiveUnitPrice).toFixed(2));
      const cubageM3 = Number((pairs * 0.027).toFixed(2));

      const skuOffset = sIdx % 4 === 0 ? 2 : sIdx % 7 === 0 ? 4 : 0;
      const firstXfDate = addDaysISO(baseXfDate, skuOffset);
      const plannedXfDate = firstXfDate;

      const isDelayed = rng() < 0.11;
      const delayDays = isDelayed ? 3 + Math.floor(rng() * 8) : 0;
      const lastXfDate = addDaysISO(plannedXfDate, delayDays);
      const confirmationReason: ConfirmationReason = isDelayed
        ? DELAY_REASONS[(i + sIdx) % DELAY_REASONS.length]
        : 'On Time';

      const color = COLORS[(i * 3 + sIdx) % COLORS.length];
      const itemNo = String((sIdx + 1) * 10).padStart(5, '0');
      const modelLabel =
        spec.target === 'KID' || spec.target === 'JUNIOR'
          ? `${spec.genericRef} (${spec.target})`
          : `${spec.genericRef} (${spec.target})`;

      return {
        id: `s-${i}-${sIdx + 1}`,
        itemNumber: itemNo,
        materialCode: spec.sapReference,
        model: modelLabel,
        fabric: spec.fabric,
        color,
        department: spec.department,
        pairs,
        amount,
        cubageM3,
        firstXfDate,
        plannedXfDate,
        lastXfDate,
        confirmationReason,
      };
    });

    return {
      id: poId,
      productionSeason: season,
      seasonDrop: bp.drop,
      poNumber: poNum,
      segment: bp.whSpec.segment,
      vendor: bp.vendor,
      salesChannel: bp.channel,
      destinationHub: bp.whSpec.hub,
      country: bp.whSpec.country,
      customer,
      whDate,
      currency: bp.vendor === 'LUSITANA' ? 'EUR' : 'BRL',
      reviewStatus,
      reviewer:
        reviewStatus === 'Liberada'
          ? REVIEWERS[i % REVIEWERS.length]
          : undefined,
      reviewedAt:
        reviewStatus === 'Liberada' ? addDaysISO(baseXfDate, -25) : undefined,
      qualityControlReq: i % 4 === 0 ? 'Inspeção 100%' : 'Inspeção AQL 2.5',
      shoeBoxSeal: i % 3 === 0 ? 'Lacre Anti-Violação' : 'Selo Padrão A',
      specialLabelling:
        bp.whSpec.hub === 'FM BRASIL'
          ? 'Etiqueta Nacional'
          : `Etiqueta Exportação ${bp.whSpec.hub}`,
      skus,
    };
  });

  const shipments = buildSimulatedShipments(orders, rng);
  const notifications = buildInitialNotifications(shipments);
  return { orders, shipments, notifications };
}

interface ShipmentBlueprint {
  vejaReference: string;
  modalType: Shipment['modalType'];
  originCode: string;
  originName: string;
  destinationFacility: string;
  destinationCity: string;
  destinationPortCode: string;
  destinationPortName: string;
  destinationWarehouseAddress: string;
  drop: 'D01' | 'D02';
  vendors: FactoryCodeKey[];
  status: Shipment['status'];
  etdDate: string;
  etaDate: string;
  departureActualDate?: string;
  actualEtaDate?: string;
  arrivalWarehouseDate?: string;
  freightForwarder: string;
  carrierName?: string;
  customsBroker: string;
  shippingLine?: string;
  vessel?: string;
  voyage?: string;
  equipmentType: Shipment['equipmentType'];
  equipmentCount: number;
  freightUsd: number;
  freightBooking?: string;
  carrierBooking?: string;
  containerNumbers?: string;
  transportDocNumber?: string;
  invoiceNumbers?: Record<string, string>;
}

const DESTINATION_HUB_META: Record<
  string,
  { city: string; portCode: string; portName: string; address: string }
> = {
  CLOG: {
    city: 'Le Havre, França',
    portCode: 'FR/LEH',
    portName: 'Porto de Le Havre',
    address:
      'Parc Logistique du Pont de Normandie, Bâtiment B2, 76430 Sandouville, Le Havre, França',
  },
  LOGIN: {
    city: 'Le Havre, França',
    portCode: 'FR/LEH',
    portName: 'Porto de Le Havre',
    address:
      'Zone Industrielle Portuaire — Route du Canal de Tancarville, 76700 Rogerville, França',
  },
  'SDB US': {
    city: 'Philadelphia, EUA',
    portCode: 'US/PHL',
    portName: 'Port of Philadelphia',
    address:
      '2800 Red Lion Road, Suite 120, Philadelphia, PA 19114, Estados Unidos',
  },
  'SDB UK': {
    city: 'London, Reino Unido',
    portCode: 'GB/FXT',
    portName: 'Port of Felixstowe',
    address:
      'Unit 14 Thameside Logistics Park, Ferry Lane South, Rainham, RM13 9FJ, Reino Unido',
  },
  'SDB AUS': {
    city: 'Sydney, Austrália',
    portCode: 'AU/SYD',
    portName: 'Port Botany (Sydney)',
    address:
      '45 Logistics Drive, Port Botany Industrial Estate, NSW 2036 Sydney, Austrália',
  },
  'SDB CAN': {
    city: 'Toronto, Canadá',
    portCode: 'CA/TOR',
    portName: 'Port of Montreal / Toronto Rail',
    address:
      '7100 Kennedy Road, Unit 8, Mississauga, ON L5S 1Z2, Canadá',
  },
  'SDB MEX': {
    city: 'Vera Cruz, México',
    portCode: 'MX/VER',
    portName: 'Puerto de Veracruz',
    address:
      'Parque Industrial Bruno Pagliai, Av. Framboyanes Lote 18, Veracruz 91697, México',
  },
  'SDB KO': {
    city: 'Busan, Coreia do Sul',
    portCode: 'KR/PUS',
    portName: 'Port of Busan',
    address:
      '142 Sinhang-ro, Jinhae-gu, Busan New Port Logistics Complex, 51618, Coreia do Sul',
  },
  CHINA: {
    city: 'Shanghai, China',
    portCode: 'CN/SHA',
    portName: 'Port of Shanghai',
    address:
      'No. 889 Pudong Airport Free Trade Logistics Avenue, Pudong New Area, Shanghai 201323, China',
  },
  'FM BRASIL': {
    city: 'Itapoá / Rio Grande, Brasil',
    portCode: 'BR/ITP',
    portName: 'Porto / Terminal Itapoá-RG',
    address:
      'Rodovia SC-417, Km 12 — Galpão C3, Distrito Industrial de Itapoá, SC 89249-000, Brasil',
  },
};

function buildSimulatedShipments(
  orders: PurchaseOrder[],
  rng: () => number
): Shipment[] {
  const allocatedBySku = new Map<string, number>();

  // Consolidação estritamente regional:
  // - Ceará (CE): PLANKTON (exclusivo)
  // - Rio Grande do Sul (RS): PORSCHE, LIGEIRINHO, BORRACHUDA (exclusivos ou consolidados entre si)
  // - Portugal (PT): LUSITANA (exclusivo)
  const specs: Omit<
    ShipmentBlueprint,
    'destinationCity' | 'destinationPortCode' | 'destinationPortName' | 'destinationWarehouseAddress'
  >[] = [
    // 1. CLOG · Consolidado RS (PORSCHE + BORRACHUDA · D01)
    {
      vejaReference: 'SM CLO-1',
      modalType: 'Marítimo',
      originCode: 'BR/RIG',
      originName: 'Rio Grande',
      destinationFacility: 'CLOG',
      drop: 'D01',
      vendors: ['PORSCHE', 'BORRACHUDA'],
      status: 'Em Trânsito',
      etdDate: '2026-12-10',
      departureActualDate: '2026-12-10',
      etaDate: '2026-12-29',
      freightForwarder: 'Meridiano Global Cargo',
      customsBroker: 'Horizonte Comex Despachos',
      shippingLine: 'CMA CGM',
      vessel: 'CMA CGM BRAZIL',
      voyage: '0EG42N1MA',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 6420,
      freightBooking: '6200004101',
      carrierBooking: 'CMABRG049182',
      containerNumbers: 'CMAU4819204, CMAU4820118',
      transportDocNumber: 'HBL-RIGLEH-2601',
      invoiceNumbers: { PORSCHE: 'INV-POR-2601', BORRACHUDA: 'INV-BOR-2601' },
    },
    // 2. CLOG · Exclusivo Ceará (PLANKTON · D01)
    {
      vejaReference: 'NM CLO-1',
      modalType: 'Marítimo',
      originCode: 'BR/PEC',
      originName: 'Pecém',
      destinationFacility: 'CLOG',
      drop: 'D01',
      vendors: ['PLANKTON'],
      status: 'Booking Confirmado',
      etdDate: '2026-12-20',
      etaDate: '2027-01-05',
      freightForwarder: 'Oceânica Express Logistics',
      customsBroker: 'Âncora Aduaneira Ltda',
      shippingLine: 'MSC',
      vessel: 'MSC ANNA',
      voyage: 'NE650A',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 5980,
      freightBooking: '6200004102',
      carrierBooking: 'EBKG88412091',
      containerNumbers: 'MSCU9102441, MSCU9102488',
      transportDocNumber: 'HBL-PECLEH-2602',
      invoiceNumbers: { PLANKTON: 'INV-PLA-2602' },
    },
    // 3. CLOG · Exclusivo Portugal (LUSITANA · D01)
    {
      vejaReference: 'PR CLO-1',
      modalType: 'Rodoviário',
      originCode: 'PT/LEI',
      originName: 'Porto / Leixões',
      destinationFacility: 'CLOG',
      drop: 'D01',
      vendors: ['LUSITANA'],
      status: 'Entregue no CD',
      etdDate: '2026-12-08',
      departureActualDate: '2026-12-08',
      etaDate: '2026-12-12',
      actualEtaDate: '2026-12-12',
      arrivalWarehouseDate: '2026-12-13',
      freightForwarder: '',
      carrierName: 'TransIbéria Rodoviária',
      customsBroker: 'Atlântico Despachos PT',
      equipmentType: 'Carreta Baú',
      equipmentCount: 1,
      freightUsd: 1850,
      freightBooking: '6200004103',
      containerNumbers: 'PT-44-XT-92',
      transportDocNumber: 'CRT-PTLEH-2603',
      invoiceNumbers: { LUSITANA: 'FT-LUS-2603' },
    },
    // 4. LOGIN · Consolidado RS (LIGEIRINHO + BORRACHUDA · D01)
    {
      vejaReference: 'SM LOG-1',
      modalType: 'Marítimo',
      originCode: 'BR/RIG',
      originName: 'Rio Grande',
      destinationFacility: 'LOGIN',
      drop: 'D01',
      vendors: ['LIGEIRINHO', 'BORRACHUDA'],
      status: 'Em Trânsito',
      etdDate: '2026-12-12',
      departureActualDate: '2026-12-12',
      etaDate: '2026-12-31',
      freightForwarder: 'Vento Sul Freight',
      customsBroker: 'Horizonte Comex Despachos',
      shippingLine: 'Maersk',
      vessel: 'MAERSK LABERINTO',
      voyage: '649N',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 6350,
      freightBooking: '6200004104',
      carrierBooking: 'MAE99482104',
      containerNumbers: 'MRKU5548120, MRKU5548195',
      transportDocNumber: 'HBL-RIGLOG-2604',
      invoiceNumbers: { LIGEIRINHO: 'INV-LIG-2604', BORRACHUDA: 'INV-BOR-2604' },
    },
    // 5. LOGIN · Exclusivo Portugal (LUSITANA · D01)
    {
      vejaReference: 'PR LOG-1',
      modalType: 'Rodoviário',
      originCode: 'PT/LEI',
      originName: 'Porto / Leixões',
      destinationFacility: 'LOGIN',
      drop: 'D01',
      vendors: ['LUSITANA'],
      status: 'No Destino',
      etdDate: '2026-12-12',
      departureActualDate: '2026-12-12',
      etaDate: '2026-12-16',
      actualEtaDate: '2026-12-16',
      freightForwarder: '',
      carrierName: 'TransIbéria Rodoviária',
      customsBroker: 'Atlântico Despachos PT',
      equipmentType: 'Carreta Baú',
      equipmentCount: 1,
      freightUsd: 1790,
      freightBooking: '6200004105',
      containerNumbers: 'PT-78-ZB-14',
      transportDocNumber: 'CRT-PTLOG-2605',
      invoiceNumbers: { LUSITANA: 'FT-LUS-2605' },
    },
    // 6. SDB US · Consolidado RS (PORSCHE + BORRACHUDA · D01)
    {
      vejaReference: 'SM US-1',
      modalType: 'Marítimo',
      originCode: 'BR/ITP',
      originName: 'Itapoá',
      destinationFacility: 'SDB US',
      drop: 'D01',
      vendors: ['PORSCHE', 'BORRACHUDA'],
      status: 'Em Trânsito',
      etdDate: '2026-12-14',
      departureActualDate: '2026-12-14',
      etaDate: '2027-01-02',
      freightForwarder: 'Meridiano Global Cargo',
      customsBroker: 'Âncora Aduaneira Ltda',
      shippingLine: 'Hapag-Lloyd',
      vessel: 'VALPARAISO EXPRESS',
      voyage: '450N',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 7150,
      freightBooking: '6200004106',
      carrierBooking: 'HLCL22940182',
      containerNumbers: 'HLXU7739102, HLXU7739155',
      transportDocNumber: 'HBL-ITPPHL-2606',
      invoiceNumbers: { PORSCHE: 'INV-POR-2606', BORRACHUDA: 'INV-BOR-2606' },
    },
    // 7. SDB US · Exclusivo Ceará (PLANKTON · D02 · Aéreo)
    {
      vejaReference: 'NA US-1',
      modalType: 'Aéreo',
      originCode: 'BR/FOR',
      originName: 'Fortaleza',
      destinationFacility: 'SDB US',
      drop: 'D02',
      vendors: ['PLANKTON'],
      status: 'Planejado',
      etdDate: '2027-01-12',
      etaDate: '2027-01-15',
      freightForwarder: 'Oceânica Express Logistics',
      customsBroker: 'Horizonte Comex Despachos',
      shippingLine: 'LATAM Cargo',
      voyage: 'LA8104',
      equipmentType: 'Aéreo ULD',
      equipmentCount: 3,
      freightUsd: 11400,
      freightBooking: '6200004107',
    },
    // 8. SDB UK · Consolidado RS (LIGEIRINHO + BORRACHUDA · D02)
    {
      vejaReference: 'SM UK-1',
      modalType: 'Marítimo',
      originCode: 'BR/RIG',
      originName: 'Rio Grande',
      destinationFacility: 'SDB UK',
      drop: 'D02',
      vendors: ['LIGEIRINHO', 'BORRACHUDA'],
      status: 'Booking Confirmado',
      etdDate: '2027-01-08',
      etaDate: '2027-01-28',
      freightForwarder: 'Vento Sul Freight',
      customsBroker: 'Horizonte Comex Despachos',
      shippingLine: 'MSC',
      vessel: 'MSC LETIZIA',
      voyage: 'NX702R',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 6680,
      freightBooking: '6200004108',
      carrierBooking: 'EBKG77102933',
      containerNumbers: 'MSCU4401928, MSCU4401975',
      invoiceNumbers: { LIGEIRINHO: 'INV-LIG-2608', BORRACHUDA: 'INV-BOR-2608' },
    },
    // 9. SDB UK · Exclusivo Portugal (LUSITANA · D01)
    {
      vejaReference: 'PR UK-1',
      modalType: 'Rodoviário',
      originCode: 'PT/LEI',
      originName: 'Porto / Leixões',
      destinationFacility: 'SDB UK',
      drop: 'D01',
      vendors: ['LUSITANA'],
      status: 'Em Trânsito',
      etdDate: '2026-12-14',
      departureActualDate: '2026-12-14',
      etaDate: '2026-12-19',
      freightForwarder: '',
      carrierName: 'TransIbéria Rodoviária',
      customsBroker: 'Atlântico Despachos PT',
      equipmentType: 'Carreta Baú',
      equipmentCount: 1,
      freightUsd: 2240,
      freightBooking: '6200004109',
      containerNumbers: 'PT-91-KL-33',
      transportDocNumber: 'CRT-PTUK-2609',
      invoiceNumbers: { LUSITANA: 'FT-LUS-2609' },
    },
    // 10. SDB AUS · Exclusivo RS (PORSCHE · D01)
    {
      vejaReference: 'SM AUS-1',
      modalType: 'Marítimo',
      originCode: 'BR/RIG',
      originName: 'Rio Grande',
      destinationFacility: 'SDB AUS',
      drop: 'D01',
      vendors: ['PORSCHE'],
      status: 'Em Trânsito',
      etdDate: '2026-12-09',
      departureActualDate: '2026-12-09',
      etaDate: '2027-01-14',
      freightForwarder: 'Meridiano Global Cargo',
      customsBroker: 'Âncora Aduaneira Ltda',
      shippingLine: 'ONE',
      vessel: 'ONE CONTINUITY',
      voyage: '042E',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 8950,
      freightBooking: '6200004110',
      carrierBooking: 'ONEYRIG992014',
      containerNumbers: 'ONEU8120394, ONEU8120411',
      transportDocNumber: 'HBL-RIGSYD-2610',
      invoiceNumbers: { PORSCHE: 'INV-POR-2610' },
    },
    // 11. SDB AUS · Exclusivo Ceará (PLANKTON · D02)
    {
      vejaReference: 'NM AUS-1',
      modalType: 'Marítimo',
      originCode: 'BR/PEC',
      originName: 'Pecém',
      destinationFacility: 'SDB AUS',
      drop: 'D02',
      vendors: ['PLANKTON'],
      status: 'Instrução Enviada',
      etdDate: '2027-01-13',
      etaDate: '2027-02-16',
      freightForwarder: 'Oceânica Express Logistics',
      customsBroker: 'Âncora Aduaneira Ltda',
      shippingLine: 'Maersk',
      vessel: 'MAERSK SELETAN',
      voyage: '703E',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 8600,
      freightBooking: '6200004111',
    },
    // 12. SDB CAN · Exclusivo RS (LIGEIRINHO · D01)
    {
      vejaReference: 'SM CAN-1',
      modalType: 'Marítimo',
      originCode: 'BR/ITP',
      originName: 'Itapoá',
      destinationFacility: 'SDB CAN',
      drop: 'D01',
      vendors: ['LIGEIRINHO'],
      status: 'No Destino',
      etdDate: '2026-11-28',
      departureActualDate: '2026-11-28',
      etaDate: '2026-12-15',
      actualEtaDate: '2026-12-15',
      freightForwarder: 'Vento Sul Freight',
      customsBroker: 'Horizonte Comex Despachos',
      shippingLine: 'ZIM',
      vessel: 'ZIM VANCOUVER',
      voyage: '18N',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 6900,
      freightBooking: '6200004112',
      carrierBooking: 'ZIMU84729104',
      containerNumbers: 'ZIMU3104829, ZIMU3104887',
      transportDocNumber: 'HBL-ITPTOR-2612',
      invoiceNumbers: { LIGEIRINHO: 'INV-LIG-2612' },
    },
    // 13. SDB CAN · Exclusivo Portugal (LUSITANA · D02)
    {
      vejaReference: 'PM CAN-1',
      modalType: 'Marítimo',
      originCode: 'PT/LEI',
      originName: 'Porto / Leixões',
      destinationFacility: 'SDB CAN',
      drop: 'D02',
      vendors: ['LUSITANA'],
      status: 'Planejado',
      etdDate: '2027-01-16',
      etaDate: '2027-01-29',
      freightForwarder: 'Meridiano Global Cargo',
      customsBroker: 'Atlântico Despachos PT',
      equipmentType: 'LCL Consolidado',
      equipmentCount: 1,
      freightUsd: 2450,
      freightBooking: '6200004113',
    },
    // 14. SDB MEX · Consolidado RS (PORSCHE + LIGEIRINHO · D02)
    {
      vejaReference: 'SM MEX-1',
      modalType: 'Marítimo',
      originCode: 'BR/RIG',
      originName: 'Rio Grande',
      destinationFacility: 'SDB MEX',
      drop: 'D02',
      vendors: ['PORSCHE', 'LIGEIRINHO'],
      status: 'Instrução Enviada',
      etdDate: '2027-01-10',
      etaDate: '2027-01-30',
      freightForwarder: 'Vento Sul Freight',
      customsBroker: 'Horizonte Comex Despachos',
      shippingLine: 'Hapag-Lloyd',
      vessel: 'MEXICO EXPRESS',
      voyage: '702N',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 6780,
      freightBooking: '6200004114',
    },
    // 15. SDB MEX · Exclusivo Ceará (PLANKTON · D01)
    {
      vejaReference: 'NM MEX-1',
      modalType: 'Marítimo',
      originCode: 'BR/PEC',
      originName: 'Pecém',
      destinationFacility: 'SDB MEX',
      drop: 'D01',
      vendors: ['PLANKTON'],
      status: 'Em Trânsito',
      etdDate: '2026-12-15',
      departureActualDate: '2026-12-15',
      etaDate: '2026-12-28',
      freightForwarder: 'Oceânica Express Logistics',
      customsBroker: 'Âncora Aduaneira Ltda',
      shippingLine: 'CMA CGM',
      vessel: 'CMA CGM VERACRUZ',
      voyage: '0MX19N1MA',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 6150,
      freightBooking: '6200004115',
      carrierBooking: 'CMAPEC773019',
      containerNumbers: 'CMAU6610294, CMAU6610308',
      transportDocNumber: 'HBL-PECVER-2615',
      invoiceNumbers: { PLANKTON: 'INV-PLA-2615' },
    },
    // 16. SDB KO · Consolidado RS (LIGEIRINHO + BORRACHUDA · D01)
    {
      vejaReference: 'SM KO-1',
      modalType: 'Marítimo',
      originCode: 'BR/RIG',
      originName: 'Rio Grande',
      destinationFacility: 'SDB KO',
      drop: 'D01',
      vendors: ['LIGEIRINHO', 'BORRACHUDA'],
      status: 'Booking Confirmado',
      etdDate: '2026-12-18',
      etaDate: '2027-01-23',
      freightForwarder: 'Meridiano Global Cargo',
      customsBroker: 'Horizonte Comex Despachos',
      shippingLine: 'COSCO',
      vessel: 'COSCO SHIPPING BRAZIL',
      voyage: '084E',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 8240,
      freightBooking: '6200004116',
      carrierBooking: 'COSU63918274',
      containerNumbers: 'CSNU7482910, CSNU7482965',
      invoiceNumbers: { LIGEIRINHO: 'INV-LIG-2616', BORRACHUDA: 'INV-BOR-2616' },
    },
    // 17. CHINA · Exclusivo Ceará (PLANKTON · D01)
    {
      vejaReference: 'NM CHN-1',
      modalType: 'Marítimo',
      originCode: 'BR/PEC',
      originName: 'Pecém',
      destinationFacility: 'CHINA',
      drop: 'D01',
      vendors: ['PLANKTON'],
      status: 'Em Trânsito',
      etdDate: '2026-12-08',
      departureActualDate: '2026-12-08',
      etaDate: '2027-01-12',
      freightForwarder: 'Oceânica Express Logistics',
      customsBroker: 'Âncora Aduaneira Ltda',
      shippingLine: 'COSCO',
      vessel: 'COSCO SHANGHAI',
      voyage: '119E',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 7850,
      freightBooking: '6200004117',
      carrierBooking: 'COSU55102938',
      containerNumbers: 'CSNU8849102, CSNU8849159',
      transportDocNumber: 'HBL-PECSHA-2617',
      invoiceNumbers: { PLANKTON: 'INV-PLA-2617' },
    },
    // 18. CHINA · Exclusivo RS (PORSCHE · D02)
    {
      vejaReference: 'SM CHN-1',
      modalType: 'Marítimo',
      originCode: 'BR/ITP',
      originName: 'Itapoá',
      destinationFacility: 'CHINA',
      drop: 'D02',
      vendors: ['PORSCHE'],
      status: 'Planejado',
      etdDate: '2027-01-19',
      etaDate: '2027-02-24',
      freightForwarder: 'Vento Sul Freight',
      customsBroker: 'Horizonte Comex Despachos',
      equipmentType: "40' High Cube",
      equipmentCount: 2,
      freightUsd: 8100,
      freightBooking: '6200004118',
    },
    // 19. FM BRASIL · Consolidado RS (LIGEIRINHO + BORRACHUDA · D02)
    {
      vejaReference: 'SR FMB-1',
      modalType: 'Rodoviário',
      originCode: 'BR/RIG',
      originName: 'Rio Grande',
      destinationFacility: 'FM BRASIL',
      drop: 'D02',
      vendors: ['LIGEIRINHO', 'BORRACHUDA'],
      status: 'Booking Confirmado',
      etdDate: '2027-01-11',
      etaDate: '2027-01-13',
      freightForwarder: '',
      carrierName: 'Rodoviário Pampa Sul',
      customsBroker: 'Horizonte Comex Despachos',
      equipmentType: 'Carreta Baú',
      equipmentCount: 1,
      freightUsd: 1120,
      freightBooking: '6200004119',
      containerNumbers: 'RS-IXB4E91',
      invoiceNumbers: { LIGEIRINHO: 'NF-LIG-2619', BORRACHUDA: 'NF-BOR-2619' },
    },
    // 20. FM BRASIL · Exclusivo RS (BORRACHUDA · D01)
    {
      vejaReference: 'SR FMB-2',
      modalType: 'Rodoviário',
      originCode: 'BR/RIG',
      originName: 'Rio Grande',
      destinationFacility: 'FM BRASIL',
      drop: 'D01',
      vendors: ['BORRACHUDA'],
      status: 'Entregue no CD',
      etdDate: '2026-12-10',
      departureActualDate: '2026-12-10',
      etaDate: '2026-12-13',
      actualEtaDate: '2026-12-13',
      arrivalWarehouseDate: '2026-12-14',
      freightForwarder: '',
      carrierName: 'Rodoviário Pampa Sul',
      customsBroker: 'Horizonte Comex Despachos',
      equipmentType: 'Carreta Baú',
      equipmentCount: 1,
      freightUsd: 980,
      freightBooking: '6200004120',
      containerNumbers: 'RS-JKL9A22',
      transportDocNumber: 'CRT-FMB-2620',
      invoiceNumbers: { BORRACHUDA: 'NF-BOR-2620' },
    },
  ];

  const result: Shipment[] = [];

  specs.forEach((sp, idx) => {
    const destMeta = DESTINATION_HUB_META[sp.destinationFacility];
    const allocations: Shipment['allocations'] = [];

    sp.vendors.forEach((vendor) => {
      // Seleciona pedidos reais do mesmo Drop, Destino e Fábrica com saldo disponível
      const candidateOrders = orders.filter(
        (o) =>
          o.vendor === vendor &&
          o.seasonDrop === sp.drop &&
          o.destinationHub === sp.destinationFacility
      );

      // Para manter saldo livre no Saldo a Embarcar, aloca 1 PO por fábrica neste embarque
      for (const po of candidateOrders) {
        const freeSkus = po.skus
          .map((sku) => ({
            sku,
            free: sku.pairs - (allocatedBySku.get(sku.id) || 0),
          }))
          .filter((x) => x.free > 0);
        if (freeSkus.length === 0) continue;

        freeSkus.forEach(({ sku, free }, sIdx) => {
          allocatedBySku.set(sku.id, (allocatedBySku.get(sku.id) || 0) + free);
          allocations.push({
            id: `alloc-sim-${idx + 1}-${vendor}-${sIdx + 1}`,
            poId: po.id,
            skuId: sku.id,
            allocatedPairs: free,
            allocatedAt: addDaysISO(sp.etdDate, -7),
          });
        });
        break;
      }
    });

    if (allocations.length === 0) return;

    const cargoDeadline = addDaysISO(sp.etdDate, -4);
    const sailingDate =
      sp.modalType === 'Marítimo' ? addDaysISO(sp.etdDate, 1) : sp.etdDate;
    const isInstructed = sp.status !== 'Planejado';
    const isBooked =
      sp.status === 'Booking Confirmado' ||
      sp.status === 'Em Trânsito' ||
      sp.status === 'No Destino' ||
      sp.status === 'Entregue no CD';

    const factoryInvoices: Shipment['factoryInvoices'] = {};
    if (sp.invoiceNumbers) {
      Object.entries(sp.invoiceNumbers).forEach(([v, invNo]) => {
        const curr: 'USD' | 'EUR' =
          sp.destinationFacility === 'CLOG' ||
          sp.destinationFacility === 'LOGIN' ||
          sp.destinationFacility === 'SDB UK' ||
          v === 'LUSITANA'
            ? 'EUR'
            : 'USD';
        factoryInvoices[v] = {
          factoryCode: v,
          invoiceNumber: invNo,
          ptaxRate: curr === 'EUR' ? 6.12 : 5.75,
          invoiceCurrency: curr,
        };
      });
    }

    const primaryVendor = sp.vendors[0];
    const primaryInvoice = factoryInvoices[primaryVendor];
    const createdIso = `${addDaysISO(sp.etdDate, -10)}T10:30:00.000Z`;
    const updatedIso = `${addDaysISO(sp.etdDate, -1)}T15:00:00.000Z`;
    const ptaxSample = 1 + Math.round(rng() * 10) * 0; // keep deterministic seed usage

    void ptaxSample;

    result.push({
      id: `ship-sim-${idx + 1}`,
      vejaReference: sp.vejaReference,
      modalType: sp.modalType,
      freightBooking: sp.freightBooking,
      carrierBooking: sp.carrierBooking,
      shippingLine: sp.shippingLine,
      invoiceNumber: primaryInvoice?.invoiceNumber,
      ptaxRate: primaryInvoice?.ptaxRate,
      invoiceCurrency: primaryInvoice?.invoiceCurrency,
      factoryInvoices:
        Object.keys(factoryInvoices).length > 0 ? factoryInvoices : undefined,
      bookingState: isBooked
        ? 'Confirmado'
        : sp.status === 'Instrução Enviada'
        ? 'Solicitado'
        : 'Pendente',
      draftStatus: isBooked
        ? 'Aprovado'
        : isInstructed
        ? 'Enviado'
        : 'Pendente',
      instructionStatus: isInstructed ? 'Enviada' : 'Pendente',
      instructionQuoting: sp.status === 'Planejado',
      instructionSentAt: isInstructed
        ? `${addDaysISO(sp.etdDate, -6)}T14:20:00.000Z`
        : undefined,
      originCode: sp.originCode,
      originName: sp.originName,
      destinationPortCode: destMeta.portCode,
      destinationPortName: destMeta.portName,
      destinationFacility: sp.destinationFacility,
      destinationCity: destMeta.city,
      destinationWarehouseAddress: destMeta.address,
      vessel: sp.vessel,
      voyage: sp.voyage,
      freightForwarder: sp.freightForwarder,
      carrierName: sp.carrierName,
      customsBroker: sp.customsBroker,
      equipmentType: sp.equipmentType,
      equipmentCount: sp.equipmentCount,
      containerNumbers: sp.containerNumbers,
      containerList: sp.containerNumbers
        ? sp.containerNumbers.split(',').map((s) => s.trim())
        : undefined,
      transportDocNumber: sp.transportDocNumber,
      cargoDeadline,
      sailingDate,
      etdDate: sp.etdDate,
      etaDate: sp.etaDate,
      plannedDeliveryDate: addDaysISO(sp.etaDate, 2),
      departureActualDate: sp.departureActualDate,
      actualEtaDate: sp.actualEtaDate,
      arrivalWarehouseDate: sp.arrivalWarehouseDate,
      status: sp.status,
      allocations,
      freightQuote: {
        id: `fq-sim-${idx + 1}`,
        quoteReference: sp.vejaReference,
        forwarder:
          sp.freightForwarder || sp.carrierName || 'Cotação Referência',
        currency: 'USD',
        exchangeRateToBrl: 1,
        oceanOrAirFreight: sp.freightUsd,
        originCharges: 0,
        destinationCharges: 0,
        insuranceCost: 0,
        validUntil: sp.etdDate,
      },
      createdAt: createdIso,
      updatedAt: updatedIso,
    });
  });

  return result;
}

function buildInitialNotifications(shipments: Shipment[]): AppNotification[] {
  const notifs: AppNotification[] = [];
  const inTransit = shipments.find((s) => s.vejaReference === 'SM CLO-1');
  if (inTransit) {
    notifs.push({
      id: 'notif-sim-1',
      title: `Embarque em Trânsito — ${inTransit.vejaReference}`,
      message: `Consolidado RS (PORSCHE + BORRACHUDA) zarpou de ${inTransit.originCode} rumo a ${inTransit.destinationFacility} no navio ${inTransit.vessel}.`,
      severity: 'info',
      audience: 'Ambas Equipes',
      createdAt: '2026-12-10T18:00:00.000Z',
      read: false,
      relatedBooking: inTransit.freightBooking || inTransit.vejaReference,
      category: 'Embarque',
    });
  }
  const delivered = shipments.find((s) => s.vejaReference === 'PR CLO-1');
  if (delivered) {
    notifs.push({
      id: 'notif-sim-2',
      title: `Entregue no CD — ${delivered.vejaReference}`,
      message: `Carga exclusiva LUSITANA (${delivered.originCode} → ${delivered.destinationFacility}) recebida no CD em 13/12/2026 e pronta para arquivamento.`,
      severity: 'success',
      audience: 'Embarque Internacional',
      createdAt: '2026-12-13T16:30:00.000Z',
      read: false,
      relatedBooking: delivered.freightBooking || delivered.vejaReference,
      category: 'Embarque',
    });
  }
  const bookedCe = shipments.find((s) => s.vejaReference === 'NM CLO-1');
  if (bookedCe) {
    notifs.push({
      id: 'notif-sim-3',
      title: `Booking Confirmado — ${bookedCe.vejaReference}`,
      message: `Reserva ${bookedCe.carrierBooking} (${bookedCe.shippingLine}) confirmada para PLANKTON via ${bookedCe.originCode} → ${bookedCe.destinationFacility}.`,
      severity: 'info',
      audience: 'Embarque Internacional',
      createdAt: '2026-12-15T11:15:00.000Z',
      read: false,
      relatedBooking: bookedCe.freightBooking || bookedCe.vejaReference,
      category: 'Embarque',
    });
  }
  return notifs;
}

const DATASET = buildInitialDataset();

export const INITIAL_ORDERS: PurchaseOrder[] = DATASET.orders;
export const INITIAL_SHIPMENTS: Shipment[] = DATASET.shipments;

export const INITIAL_NOTIFICATIONS: AppNotification[] = DATASET.notifications;

