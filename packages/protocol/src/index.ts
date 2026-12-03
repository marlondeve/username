import { z } from 'zod';
export {
  SERVER_ACCESS_CODES_192,
  SERVER_ACCESS_CODE_SET,
  normalizeServerAccessCode,
} from './serverCodes.js';
export {
  PRODUCT_ACTIVATION_CODES_48,
  PRODUCT_ACTIVATION_CODE_SET,
  normalizeProductActivationCode,
} from './productCodes.js';

export const COMPANY_IDS = [
  'OPENAI',
  'NVIDIA',
  'TESLA',
  'SPACEX',
  'AWS',
  'ANDURIL',
  'MODERNA',
  'BYD',
  'CROWDSTRIKE',
  'STRIPE',
  'SIEMENS',
  'IBM',
] as const;

export type CompanyId = (typeof COMPANY_IDS)[number];
export const CompanyIdSchema = z.enum(COMPANY_IDS);
export type ActorId = CompanyId | 'BANK' | 'ADMIN' | 'POLICE' | 'SYSTEM';
export type RoleType = 'TEAM' | 'BANK' | 'ADMIN' | 'DISPLAY' | 'POLICE';

export function createCompanyRecord<T>(factory: (companyId: CompanyId) => T): Record<CompanyId, T> {
  const result = {} as Record<CompanyId, T>;
  for (const cid of COMPANY_IDS) {
    result[cid] = factory(cid);
  }
  return result;
}

export type GamePhase =
  | 'LOBBY'
  | 'ROUND_OPEN'
  | 'ROLL'
  | 'MOVE_SETTLE'
  | 'INVEST'
  | 'ROUND_CLOSE'
  | 'FINISHED';

export type DisplayMode =
  | 'INTRO'
  | 'LOBBY_QR'
  | 'BOARD_3D'
  | 'RANKING'
  | 'PAUSE'
  | 'ANNOUNCEMENT'
  | 'PODIUM';

export type DisplayCameraMode = 'OVERVIEW' | 'FOLLOW_COMPANY';
/** Maximum active controlling operator (captain) per team; subsequent joiners enter as read-only spectators */
export const MAX_OPERATORS_PER_TEAM = 1;
export const MAX_PARTICIPANTS_PER_TEAM = MAX_OPERATORS_PER_TEAM;
export const PRODUCT_PITY_ROLL_THRESHOLD = 3;
/** Official global game countdown duration: 1 hour 30 minutes (5400 seconds) */
export const GAME_DURATION_SECONDS = 90 * 60;

export function formatGameCountdown(totalSeconds: number | null): string {
  const safe = Math.max(0, Math.floor(totalSeconds ?? GAME_DURATION_SECONDS));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export type GraphicsQuality = 'HIGH' | 'MEDIUM' | 'LOW';

export type TileType =
  | 'START'
  | 'PRODUCT'
  | 'INNOVATION_RISK'
  | 'CAPITAL_MARKET'
  | 'FISCAL_AUDIT';

export type AppLanguage = 'es' | 'en';

export const CENTS_PER_MC = 100;

export function toCents(mc: number): number {
  return Math.round(mc * CENTS_PER_MC);
}

export function toMC(cents: number): number {
  return cents / CENTS_PER_MC;
}

export function formatMC(cents: number, includeUnit = true, lang: AppLanguage = 'es'): string {
  const value = cents / CENTS_PER_MC;
  const isWhole = cents % CENTS_PER_MC === 0;
  const formatted = value.toLocaleString(lang === 'en' ? 'en-US' : 'es-ES', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return includeUnit ? `${formatted} MC` : formatted;
}

export function splitIntoFourBlocksCents(totalCents: number): [number, number, number, number] {
  const base = Math.floor(totalCents / 4);
  const rem = totalCents - base * 4;
  return [
    base + (rem > 0 ? 1 : 0),
    base + (rem > 1 ? 1 : 0),
    base + (rem > 2 ? 1 : 0),
    base,
  ];
}

export type TokenShape =
  | 'HEX'
  | 'OCTA'
  | 'CONE'
  | 'ROCKET'
  | 'PRISM'
  | 'SHIELD'
  | 'HELIX'
  | 'DODECA'
  | 'TALON'
  | 'CRYSTAL'
  | 'TURBINE'
  | 'MONOLITH';

export interface CompanyMeta {
  id: CompanyId;
  name: string;
  shortName: string;
  badge: string;
  shapeLabel: string;
  tokenShape: TokenShape;
  logoUrl: string;
  color: string;
  accentColor: string;
  tileIndices: number[];
}

export const COMPANIES: Record<CompanyId, CompanyMeta> = {
  OPENAI: {
    id: 'OPENAI',
    name: 'OpenAI',
    shortName: 'OpenAI',
    badge: 'OAI',
    shapeLabel: '⬢ HEX',
    tokenShape: 'HEX',
    logoUrl: '/logos/openai.png',
    color: '#10A37F',
    accentColor: '#5EEAD4',
    tileIndices: [2, 18, 30, 43],
  },
  NVIDIA: {
    id: 'NVIDIA',
    name: 'NVIDIA',
    shortName: 'NVIDIA',
    badge: 'NVDA',
    shapeLabel: '◆ CORE',
    tokenShape: 'OCTA',
    logoUrl: '/logos/nvidia.png',
    color: '#76B900',
    accentColor: '#A3E635',
    tileIndices: [3, 24, 32, 40],
  },
  TESLA: {
    id: 'TESLA',
    name: 'Tesla',
    shortName: 'Tesla',
    badge: 'TSLA',
    shapeLabel: '▲ VOLT',
    tokenShape: 'CONE',
    logoUrl: '/logos/tesla.png',
    color: '#E31937',
    accentColor: '#FB7185',
    tileIndices: [5, 21, 27, 49],
  },
  SPACEX: {
    id: 'SPACEX',
    name: 'SpaceX',
    shortName: 'SpaceX',
    badge: 'SPX',
    shapeLabel: '✦ ORBIT',
    tokenShape: 'ROCKET',
    logoUrl: '/logos/spacex.png',
    color: '#38BDF8',
    accentColor: '#7DD3FC',
    tileIndices: [7, 14, 37, 47],
  },
  AWS: {
    id: 'AWS',
    name: 'AWS',
    shortName: 'AWS',
    badge: 'AWS',
    shapeLabel: '◢ CLOUD',
    tokenShape: 'PRISM',
    logoUrl: '/logos/aws.png',
    color: '#FF9900',
    accentColor: '#FDBA74',
    tileIndices: [10, 16, 33, 44],
  },
  ANDURIL: {
    id: 'ANDURIL',
    name: 'Anduril',
    shortName: 'Anduril',
    badge: 'ANDR',
    shapeLabel: '⛨ AEGIS',
    tokenShape: 'SHIELD',
    logoUrl: '/logos/anduril.png',
    color: '#CBD5E1',
    accentColor: '#F8FAFC',
    tileIndices: [12, 23, 29, 51],
  },
  MODERNA: {
    id: 'MODERNA',
    name: 'Moderna',
    shortName: 'Moderna',
    badge: 'MRNA',
    shapeLabel: '◉ BIO',
    tokenShape: 'HELIX',
    logoUrl: '/logos/moderna.png',
    color: '#EC4899',
    accentColor: '#F9A8D4',
    tileIndices: [6, 15, 35, 50],
  },
  BYD: {
    id: 'BYD',
    name: 'BYD',
    shortName: 'BYD',
    badge: 'BYD',
    shapeLabel: '● CELL',
    tokenShape: 'DODECA',
    logoUrl: '/logos/byd.png',
    color: '#FACC15',
    accentColor: '#FEF08A',
    tileIndices: [9, 17, 38, 42],
  },
  CROWDSTRIKE: {
    id: 'CROWDSTRIKE',
    name: 'CrowdStrike',
    shortName: 'CrowdStrike',
    badge: 'CRWD',
    shapeLabel: '❖ FALCON',
    tokenShape: 'TALON',
    logoUrl: '/logos/crowdstrike.png',
    color: '#FF5722',
    accentColor: '#FF8A65',
    tileIndices: [8, 19, 36, 46],
  },
  STRIPE: {
    id: 'STRIPE',
    name: 'Stripe',
    shortName: 'Stripe',
    badge: 'STRP',
    shapeLabel: '◈ FLOW',
    tokenShape: 'CRYSTAL',
    logoUrl: '/logos/stripe.png',
    color: '#7C5CFF',
    accentColor: '#A78BFA',
    tileIndices: [4, 22, 28, 45],
  },
  SIEMENS: {
    id: 'SIEMENS',
    name: 'Siemens',
    shortName: 'Siemens',
    badge: 'SIE',
    shapeLabel: '⚙ GRID',
    tokenShape: 'TURBINE',
    logoUrl: '/logos/siemens.png',
    color: '#00B8C4',
    accentColor: '#67E8F9',
    tileIndices: [11, 25, 31, 41],
  },
  IBM: {
    id: 'IBM',
    name: 'IBM',
    shortName: 'IBM',
    badge: 'IBM',
    shapeLabel: '▮ QUANTUM',
    tokenShape: 'MONOLITH',
    logoUrl: '/logos/ibm.png',
    color: '#2563EB',
    accentColor: '#60A5FA',
    tileIndices: [1, 20, 34, 48],
  },
};

export type BoardVersion = 'v1_28' | 'v2_52';
export const DEFAULT_BOARD_VERSION: BoardVersion = 'v2_52';
export const BOARD_SIZE_V1 = 28;
export const BOARD_SIZE_V2 = 52;
export const BOARD_SIZE = BOARD_SIZE_V2;
export const MAX_BOARD_TILES = BOARD_SIZE_V2;

export interface BoardLayoutMetrics {
  tileCount: number;
  sideSteps: number;
  propertiesPerSide: number;
  gridSize: number;
  cornerIndices: [number, number, number, number];
}

/**
 * Centralized single source of truth for square 1:1 closed-perimeter board metrics.
 * Works dynamically for both legacy 28-tile (v1_28 -> 8x8 grid, 6 props/side)
 * and official 52-tile (v2_52 -> 14x14 grid, 12 props/side) boards.
 */
export function getBoardLayoutMetrics(tileCount: number = BOARD_SIZE): BoardLayoutMetrics {
  const safeCount = tileCount >= 8 && tileCount % 4 === 0 ? tileCount : BOARD_SIZE;
  const sideSteps = safeCount / 4;
  return {
    tileCount: safeCount,
    sideSteps,
    propertiesPerSide: sideSteps - 1,
    gridSize: sideSteps + 1,
    cornerIndices: [0, sideSteps, sideSteps * 2, sideSteps * 3],
  };
}

export function getTileSideIndex(
  tileIndex: number,
  tileCount: number = BOARD_SIZE
): 0 | 1 | 2 | 3 | 'CORNER' {
  const { sideSteps } = getBoardLayoutMetrics(tileCount);
  if (tileIndex % sideSteps === 0) return 'CORNER';
  return Math.floor(tileIndex / sideSteps) as 0 | 1 | 2 | 3;
}

export function inferBoardVersion(tileCount: number): BoardVersion {
  return tileCount === BOARD_SIZE_V1 ? 'v1_28' : 'v2_52';
}

export interface BoardTile {
  index: number;
  name: string;
  type: TileType;
  companyId: CompanyId | null;
  priceCents: number;
  baseRentCents: number;
  descriptionEs: string;
  descriptionEn: string;
}

export function getLocalizedTileName(
  tile: Pick<BoardTile, 'type' | 'name'>,
  lang: AppLanguage = 'es'
): string {
  if (tile.type === 'START') {
    return lang === 'en' ? 'START / Annual Results' : 'INICIO / Resultados Anuales';
  }
  if (tile.type === 'INNOVATION_RISK') {
    return 'Market';
  }
  if (tile.type === 'CAPITAL_MARKET') {
    return lang === 'en' ? 'Bank' : 'Banca';
  }
  if (tile.type === 'FISCAL_AUDIT') {
    return lang === 'en' ? 'Government' : 'Gobierno';
  }
  return tile.name;
}

export function getLocalizedTileDescription(
  tile: Pick<BoardTile, 'descriptionEs' | 'descriptionEn'>,
  lang: AppLanguage = 'es'
): string {
  return lang === 'en' ? tile.descriptionEn || tile.descriptionEs : tile.descriptionEs || tile.descriptionEn;
}

/**
 * Returns the 1-based ordinal product number (1..4) of a tile within its founder company's
 * product portfolio (ordered along the board perimeter), or null if not a commercial product.
 */
export function getCompanyProductNumber(
  companyId: CompanyId | null | undefined,
  tileIndex: number,
  tiles?: readonly BoardTile[]
): number | null {
  if (!companyId) return null;
  if (tiles && tiles.length > 0) {
    const companyTiles = tiles
      .filter((t) => t.type === 'PRODUCT' && t.companyId === companyId)
      .map((t) => t.index)
      .sort((a, b) => a - b);
    const idx = companyTiles.indexOf(tileIndex);
    if (idx !== -1) return idx + 1;
  }
  const fallbackIdx = COMPANIES[companyId]?.tileIndices.indexOf(tileIndex) ?? -1;
  return fallbackIdx !== -1 ? fallbackIdx + 1 : null;
}

/**
 * Legacy v1_28 board (24 commercial products + 4 special corners) preserved verbatim
 * strictly for backward compatibility with persisted historical sessions.
 */
export const BOARD_TILES_V1_28: BoardTile[] = [
  {
    index: 0,
    name: 'START / Annual Results',
    type: 'START',
    companyId: null,
    priceCents: 0,
    baseRentCents: 0,
    descriptionEs: '+200 MC al cruzar o caer en cierre anual',
    descriptionEn: '+200 MC when passing or landing on Annual Results',
  },
  {
    index: 1,
    name: 'ChatGPT',
    type: 'PRODUCT',
    companyId: 'OPENAI',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Asistente conversacional multimodal',
    descriptionEn: 'Multimodal conversational assistant',
  },
  {
    index: 2,
    name: 'OpenAI API',
    type: 'PRODUCT',
    companyId: 'OPENAI',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Plataforma de modelos de IA para empresas',
    descriptionEn: 'Enterprise AI foundation model platform',
  },
  {
    index: 3,
    name: 'CUDA',
    type: 'PRODUCT',
    companyId: 'NVIDIA',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Ecosistema de cómputo paralelo GPU',
    descriptionEn: 'Parallel GPU computing platform & API',
  },
  {
    index: 4,
    name: 'DGX AI',
    type: 'PRODUCT',
    companyId: 'NVIDIA',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Supercomputación dedicada a IA',
    descriptionEn: 'Dedicated AI supercomputing systems',
  },
  {
    index: 5,
    name: 'Model Y',
    type: 'PRODUCT',
    companyId: 'TESLA',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Vehículo eléctrico autónomo líder',
    descriptionEn: 'Leading autonomous electric vehicle',
  },
  {
    index: 6,
    name: 'Megapack',
    type: 'PRODUCT',
    companyId: 'TESLA',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Almacenamiento energético a escala de red',
    descriptionEn: 'Grid-scale energy storage systems',
  },
  {
    index: 7,
    name: 'Innovation & Risk',
    type: 'INNOVATION_RISK',
    companyId: null,
    priceCents: 0,
    baseRentCents: 0,
    descriptionEs: 'Evento tecnológico o regulatorio del mazo oficial',
    descriptionEn: 'Tech or regulatory event from official deck',
  },
  {
    index: 8,
    name: 'Falcon 9',
    type: 'PRODUCT',
    companyId: 'SPACEX',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Cohetes orbitales reutilizables',
    descriptionEn: 'Reusable orbital launch rockets',
  },
  {
    index: 9,
    name: 'Starlink',
    type: 'PRODUCT',
    companyId: 'SPACEX',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Constelación global de internet satelital',
    descriptionEn: 'Global satellite broadband constellation',
  },
  {
    index: 10,
    name: 'EC2 Cloud',
    type: 'PRODUCT',
    companyId: 'AWS',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Cómputo elástico en la nube global',
    descriptionEn: 'Global elastic cloud computing infrastructure',
  },
  {
    index: 11,
    name: 'Bedrock AI',
    type: 'PRODUCT',
    companyId: 'AWS',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Infraestructura cloud para IA empresarial',
    descriptionEn: 'Enterprise cloud generative AI platform',
  },
  {
    index: 12,
    name: 'Lattice OS',
    type: 'PRODUCT',
    companyId: 'ANDURIL',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Sistema autónomo de comando y sensores',
    descriptionEn: 'Autonomous command & sensor fusion OS',
  },
  {
    index: 13,
    name: 'Fury Drone',
    type: 'PRODUCT',
    companyId: 'ANDURIL',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Vehículo aéreo autónomo de defensa',
    descriptionEn: 'Autonomous aerial defense vehicle',
  },
  {
    index: 14,
    name: 'Bank',
    type: 'CAPITAL_MARKET',
    companyId: null,
    priceCents: 0,
    baseRentCents: 0,
    descriptionEs: 'Banca Corporativa: decisión ética ante factura pendiente según la economía actual',
    descriptionEn: 'Corporate Bank: invoice payment ethics dilemma scaled to current economy',
  },
  {
    index: 15,
    name: 'mRNA Platform',
    type: 'PRODUCT',
    companyId: 'MODERNA',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Plataforma terapéutica de ARN mensajero',
    descriptionEn: 'Messenger RNA therapeutic platform',
  },
  {
    index: 16,
    name: 'Oncology Lab',
    type: 'PRODUCT',
    companyId: 'MODERNA',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Inmunoterapia personalizada contra el cáncer',
    descriptionEn: 'Personalized cancer immunotherapy suite',
  },
  {
    index: 17,
    name: 'Blade Battery',
    type: 'PRODUCT',
    companyId: 'BYD',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Batería LFP de ultra seguridad y densidad',
    descriptionEn: 'Ultra-safe high-density LFP battery',
  },
  {
    index: 18,
    name: 'Seal EV',
    type: 'PRODUCT',
    companyId: 'BYD',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Flota global de movilidad eléctrica',
    descriptionEn: 'Global electric mobility platform',
  },
  {
    index: 19,
    name: 'Falcon XDR',
    type: 'PRODUCT',
    companyId: 'CROWDSTRIKE',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Protección de endpoints en tiempo real',
    descriptionEn: 'Real-time endpoint & cloud threat defense',
  },
  {
    index: 20,
    name: 'Charlotte AI',
    type: 'PRODUCT',
    companyId: 'CROWDSTRIKE',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Analista autónomo de ciberseguridad',
    descriptionEn: 'Autonomous AI cybersecurity analyst',
  },
  {
    index: 21,
    name: 'Fiscal Audit',
    type: 'FISCAL_AUDIT',
    companyId: null,
    priceCents: 0,
    baseRentCents: 0,
    descriptionEs: 'Auditoría fiscal: pago obligatorio de 150 MC a la Banca',
    descriptionEn: 'Fiscal Audit: mandatory 150 MC payment to Bank',
  },
  {
    index: 22,
    name: 'Stripe Payments',
    type: 'PRODUCT',
    companyId: 'STRIPE',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Infraestructura global de pagos en línea',
    descriptionEn: 'Global online payment processing infrastructure',
  },
  {
    index: 23,
    name: 'Stripe Billing',
    type: 'PRODUCT',
    companyId: 'STRIPE',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Facturación recurrente y tesorería API',
    descriptionEn: 'Recurring billing & programmable treasury API',
  },
  {
    index: 24,
    name: 'Xcelerator',
    type: 'PRODUCT',
    companyId: 'SIEMENS',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Automatización industrial y gemelos digitales',
    descriptionEn: 'Industrial automation & digital twins',
  },
  {
    index: 25,
    name: 'Smart Grid',
    type: 'PRODUCT',
    companyId: 'SIEMENS',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Redes eléctricas inteligentes de alta eficiencia',
    descriptionEn: 'High-efficiency intelligent power grids',
  },
  {
    index: 26,
    name: 'watsonx',
    type: 'PRODUCT',
    companyId: 'IBM',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Plataforma empresarial de IA y datos',
    descriptionEn: 'Enterprise AI & governed data platform',
  },
  {
    index: 27,
    name: 'IBM Quantum',
    type: 'PRODUCT',
    companyId: 'IBM',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Computación cuántica comercial en la nube',
    descriptionEn: 'Commercial cloud quantum computing',
  },
];

/**
 * Official v2_52 board (52 tiles = 48 commercial products + 4 special corners):
 * - 12 corporations x 4 distinct products each = 48 properties
 * - 12 properties per side, 1 appearance per corporation on every side
 * - 4 distinct non-repetitive side permutations, zero consecutive same-company tiles (incl. across corners)
 * - Original 24 products retain exact original prices/rents (200/50 MC & 300/80 MC)
 * - New 24 products use symmetric balanced tiers (160/40 MC & 240/60 MC), cleanly divisible by 4 blocks
 * - Every side totals 2,700 MC across 3x160, 3x200, 3x240, 3x300 MC
 */
export const BOARD_TILES_V2_52: BoardTile[] = [
  // Corner 0 — Bottom-Left
  {
    index: 0,
    name: 'START / Annual Results',
    type: 'START',
    companyId: null,
    priceCents: 0,
    baseRentCents: 0,
    descriptionEs: '+200 MC al cruzar o caer en cierre anual',
    descriptionEn: '+200 MC when passing or landing on Annual Results',
  },
  // Side 1 (Bottom): indices 1..12
  {
    index: 1,
    name: 'IBM Cloud',
    type: 'PRODUCT',
    companyId: 'IBM',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Nube híbrida empresarial y seguridad regulada',
    descriptionEn: 'Enterprise hybrid cloud & regulated workloads',
  },
  {
    index: 2,
    name: 'OpenAI API',
    type: 'PRODUCT',
    companyId: 'OPENAI',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Plataforma de modelos de IA para empresas',
    descriptionEn: 'Enterprise AI foundation model platform',
  },
  {
    index: 3,
    name: 'CUDA',
    type: 'PRODUCT',
    companyId: 'NVIDIA',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Ecosistema de cómputo paralelo GPU',
    descriptionEn: 'Parallel GPU computing platform & API',
  },
  {
    index: 4,
    name: 'Stripe Connect',
    type: 'PRODUCT',
    companyId: 'STRIPE',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Pagos multiparte para marketplaces y plataformas',
    descriptionEn: 'Multi-party payments for marketplaces & platforms',
  },
  {
    index: 5,
    name: 'Model Y',
    type: 'PRODUCT',
    companyId: 'TESLA',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Vehículo eléctrico autónomo líder',
    descriptionEn: 'Leading autonomous electric vehicle',
  },
  {
    index: 6,
    name: 'Vaccine Research',
    type: 'PRODUCT',
    companyId: 'MODERNA',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Desarrollo clínico de vacunas de nueva generación',
    descriptionEn: 'Next-generation clinical vaccine pipeline',
  },
  {
    index: 7,
    name: 'Starlink',
    type: 'PRODUCT',
    companyId: 'SPACEX',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Constelación global de internet satelital',
    descriptionEn: 'Global satellite broadband constellation',
  },
  {
    index: 8,
    name: 'Falcon Cloud Security',
    type: 'PRODUCT',
    companyId: 'CROWDSTRIKE',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Protección nativa de cargas y contenedores en la nube',
    descriptionEn: 'Cloud-native workload & container protection',
  },
  {
    index: 9,
    name: 'Dolphin EV',
    type: 'PRODUCT',
    companyId: 'BYD',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Vehículo eléctrico urbano de alta eficiencia',
    descriptionEn: 'High-efficiency urban electric hatchback',
  },
  {
    index: 10,
    name: 'EC2 Cloud',
    type: 'PRODUCT',
    companyId: 'AWS',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Cómputo elástico en la nube global',
    descriptionEn: 'Global elastic cloud computing infrastructure',
  },
  {
    index: 11,
    name: 'Smart Grid',
    type: 'PRODUCT',
    companyId: 'SIEMENS',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Redes eléctricas inteligentes de alta eficiencia',
    descriptionEn: 'High-efficiency intelligent power grids',
  },
  {
    index: 12,
    name: 'Altius',
    type: 'PRODUCT',
    companyId: 'ANDURIL',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Sistemas aéreos autónomos lanzables multimisión',
    descriptionEn: 'Multi-mission tube-launched autonomous aircraft',
  },
  // Corner 13 — Bottom-Right
  {
    index: 13,
    name: 'Market',
    type: 'INNOVATION_RISK',
    companyId: null,
    priceCents: 0,
    baseRentCents: 0,
    descriptionEs: 'Carta de Market: decisión ética o no ética (ganar o perder MC)',
    descriptionEn: 'Market Card: ethical vs unethical decision (gain or lose MC)',
  },
  // Side 2 (Right): indices 14..25
  {
    index: 14,
    name: 'Dragon',
    type: 'PRODUCT',
    companyId: 'SPACEX',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Cápsula espacial reutilizable de carga y tripulación',
    descriptionEn: 'Reusable orbital cargo and crew spacecraft',
  },
  {
    index: 15,
    name: 'mRNA Platform',
    type: 'PRODUCT',
    companyId: 'MODERNA',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Plataforma terapéutica de ARN mensajero',
    descriptionEn: 'Messenger RNA therapeutic platform',
  },
  {
    index: 16,
    name: 'Bedrock AI',
    type: 'PRODUCT',
    companyId: 'AWS',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Infraestructura cloud para IA empresarial',
    descriptionEn: 'Enterprise cloud generative AI platform',
  },
  {
    index: 17,
    name: 'Blade Battery',
    type: 'PRODUCT',
    companyId: 'BYD',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Batería LFP de ultra seguridad y densidad',
    descriptionEn: 'Ultra-safe high-density LFP battery',
  },
  {
    index: 18,
    name: 'Sora',
    type: 'PRODUCT',
    companyId: 'OPENAI',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Motor generativo de video y simulación física',
    descriptionEn: 'Generative video and world simulation model',
  },
  {
    index: 19,
    name: 'Falcon XDR',
    type: 'PRODUCT',
    companyId: 'CROWDSTRIKE',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Protección de endpoints en tiempo real',
    descriptionEn: 'Real-time endpoint & cloud threat defense',
  },
  {
    index: 20,
    name: 'IBM Quantum',
    type: 'PRODUCT',
    companyId: 'IBM',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Computación cuántica comercial en la nube',
    descriptionEn: 'Commercial cloud quantum computing',
  },
  {
    index: 21,
    name: 'Powerwall',
    type: 'PRODUCT',
    companyId: 'TESLA',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Batería doméstica inteligente e integración solar',
    descriptionEn: 'Smart residential energy storage & solar backup',
  },
  {
    index: 22,
    name: 'Stripe Billing',
    type: 'PRODUCT',
    companyId: 'STRIPE',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Facturación recurrente y tesorería API',
    descriptionEn: 'Recurring billing & programmable treasury API',
  },
  {
    index: 23,
    name: 'Ghost',
    type: 'PRODUCT',
    companyId: 'ANDURIL',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Dron táctico autónomo silencioso de reconocimiento',
    descriptionEn: 'Quiet autonomous tactical reconnaissance drone',
  },
  {
    index: 24,
    name: 'NVIDIA Omniverse',
    type: 'PRODUCT',
    companyId: 'NVIDIA',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Plataforma de simulación 3D y gemelos digitales industriales',
    descriptionEn: 'Industrial 3D simulation & digital twin platform',
  },
  {
    index: 25,
    name: 'SIMATIC',
    type: 'PRODUCT',
    companyId: 'SIEMENS',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Controladores industriales y automatización de plantas',
    descriptionEn: 'Industrial controllers & plant automation suite',
  },
  // Corner 26 — Top-Right
  {
    index: 26,
    name: 'Bank',
    type: 'CAPITAL_MARKET',
    companyId: null,
    priceCents: 0,
    baseRentCents: 0,
    descriptionEs: 'Banca Corporativa: decisión ética ante factura pendiente según la economía actual',
    descriptionEn: 'Corporate Bank: invoice payment ethics dilemma scaled to current economy',
  },
  // Side 3 (Top): indices 27..38
  {
    index: 27,
    name: 'Cybertruck',
    type: 'PRODUCT',
    companyId: 'TESLA',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Pickup eléctrica blindada de exoesqueleto de acero',
    descriptionEn: 'Stainless-steel exoskeleton electric utility truck',
  },
  {
    index: 28,
    name: 'Stripe Payments',
    type: 'PRODUCT',
    companyId: 'STRIPE',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Infraestructura global de pagos en línea',
    descriptionEn: 'Global online payment processing infrastructure',
  },
  {
    index: 29,
    name: 'Fury Drone',
    type: 'PRODUCT',
    companyId: 'ANDURIL',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Vehículo aéreo autónomo de defensa',
    descriptionEn: 'Autonomous aerial defense vehicle',
  },
  {
    index: 30,
    name: 'Codex',
    type: 'PRODUCT',
    companyId: 'OPENAI',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Agente autónomo de ingeniería de software',
    descriptionEn: 'Autonomous software engineering agent',
  },
  {
    index: 31,
    name: 'Xcelerator',
    type: 'PRODUCT',
    companyId: 'SIEMENS',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Automatización industrial y gemelos digitales',
    descriptionEn: 'Industrial automation & digital twins',
  },
  {
    index: 32,
    name: 'DGX AI',
    type: 'PRODUCT',
    companyId: 'NVIDIA',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Supercomputación dedicada a IA',
    descriptionEn: 'Dedicated AI supercomputing systems',
  },
  {
    index: 33,
    name: 'AWS Lambda',
    type: 'PRODUCT',
    companyId: 'AWS',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Cómputo serverless orientado a eventos a escala global',
    descriptionEn: 'Global event-driven serverless computing',
  },
  {
    index: 34,
    name: 'watsonx',
    type: 'PRODUCT',
    companyId: 'IBM',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Plataforma empresarial de IA y datos',
    descriptionEn: 'Enterprise AI & governed data platform',
  },
  {
    index: 35,
    name: 'Oncology Lab',
    type: 'PRODUCT',
    companyId: 'MODERNA',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Inmunoterapia personalizada contra el cáncer',
    descriptionEn: 'Personalized cancer immunotherapy suite',
  },
  {
    index: 36,
    name: 'Falcon Identity',
    type: 'PRODUCT',
    companyId: 'CROWDSTRIKE',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Protección zero-trust de identidades corporativas',
    descriptionEn: 'Zero-trust enterprise identity threat protection',
  },
  {
    index: 37,
    name: 'Starship',
    type: 'PRODUCT',
    companyId: 'SPACEX',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Sistema de lanzamiento superpesado totalmente reutilizable',
    descriptionEn: 'Fully reusable super-heavy launch system',
  },
  {
    index: 38,
    name: 'Yangwang U8',
    type: 'PRODUCT',
    companyId: 'BYD',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'SUV eléctrico de lujo con tracción independiente de cuatro motores',
    descriptionEn: 'Flagship quad-motor luxury electric SUV',
  },
  // Corner 39 — Top-Left
  {
    index: 39,
    name: 'Gobierno',
    type: 'FISCAL_AUDIT',
    companyId: null,
    priceCents: 0,
    baseRentCents: 0,
    descriptionEs: 'Carta de Gobierno: decisión ética o no ética (ganar o perder MC)',
    descriptionEn: 'Government Card: ethical vs unethical decision (gain or lose MC)',
  },
  // Side 4 (Left): indices 40..51
  {
    index: 40,
    name: 'GeForce RTX',
    type: 'PRODUCT',
    companyId: 'NVIDIA',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Tarjetas gráficas con trazado de rayos e IA acelerada',
    descriptionEn: 'Ray-tracing & AI-accelerated consumer GPUs',
  },
  {
    index: 41,
    name: 'SINAMICS',
    type: 'PRODUCT',
    companyId: 'SIEMENS',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Accionamientos eléctricos de precisión industrial',
    descriptionEn: 'Precision industrial electric drive systems',
  },
  {
    index: 42,
    name: 'Seal EV',
    type: 'PRODUCT',
    companyId: 'BYD',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Flota global de movilidad eléctrica',
    descriptionEn: 'Global electric mobility platform',
  },
  {
    index: 43,
    name: 'ChatGPT',
    type: 'PRODUCT',
    companyId: 'OPENAI',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Asistente conversacional multimodal',
    descriptionEn: 'Multimodal conversational assistant',
  },
  {
    index: 44,
    name: 'Amazon S3',
    type: 'PRODUCT',
    companyId: 'AWS',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Almacenamiento de objetos global de durabilidad extrema',
    descriptionEn: 'Global extreme-durability object storage',
  },
  {
    index: 45,
    name: 'Stripe Radar',
    type: 'PRODUCT',
    companyId: 'STRIPE',
    priceCents: toCents(160),
    baseRentCents: toCents(40),
    descriptionEs: 'Detección de fraude en pagos con machine learning',
    descriptionEn: 'Machine-learning payment fraud prevention',
  },
  {
    index: 46,
    name: 'Charlotte AI',
    type: 'PRODUCT',
    companyId: 'CROWDSTRIKE',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Analista autónomo de ciberseguridad',
    descriptionEn: 'Autonomous AI cybersecurity analyst',
  },
  {
    index: 47,
    name: 'Falcon 9',
    type: 'PRODUCT',
    companyId: 'SPACEX',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Cohetes orbitales reutilizables',
    descriptionEn: 'Reusable orbital launch rockets',
  },
  {
    index: 48,
    name: 'IBM zSystems',
    type: 'PRODUCT',
    companyId: 'IBM',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Mainframes de misión crítica para banca y transacciones',
    descriptionEn: 'Mission-critical enterprise transaction mainframes',
  },
  {
    index: 49,
    name: 'Megapack',
    type: 'PRODUCT',
    companyId: 'TESLA',
    priceCents: toCents(300),
    baseRentCents: toCents(80),
    descriptionEs: 'Almacenamiento energético a escala de red',
    descriptionEn: 'Grid-scale energy storage systems',
  },
  {
    index: 50,
    name: 'Therapeutics Lab',
    type: 'PRODUCT',
    companyId: 'MODERNA',
    priceCents: toCents(240),
    baseRentCents: toCents(60),
    descriptionEs: 'Terapias avanzadas para enfermedades raras y autoinmunes',
    descriptionEn: 'Advanced therapies for rare & autoimmune diseases',
  },
  {
    index: 51,
    name: 'Lattice OS',
    type: 'PRODUCT',
    companyId: 'ANDURIL',
    priceCents: toCents(200),
    baseRentCents: toCents(50),
    descriptionEs: 'Sistema autónomo de comando y sensores',
    descriptionEn: 'Autonomous command & sensor fusion OS',
  },
];

export const DEFAULT_BOARD_TILES: BoardTile[] = BOARD_TILES_V2_52;

export function getBoardTilesByVersion(version: BoardVersion): BoardTile[] {
  return version === 'v1_28' ? BOARD_TILES_V1_28 : BOARD_TILES_V2_52;
}

export interface InnovationEventCard {
  id: string;
  titleEs: string;
  titleEn: string;
  descriptionEs: string;
  descriptionEn: string;
  deltaCents: number;
}

export const DEFAULT_INNOVATION_DECK: InnovationEventCard[] = [
  {
    id: 'EVT_GRANT_100',
    titleEs: 'Subvención de I+D',
    titleEn: 'R&D Innovation Grant',
    descriptionEs: 'Fondo de impulso tecnológico acredita +100 MC.',
    descriptionEn: 'Tech innovation fund credits +100 MC.',
    deltaCents: toCents(100),
  },
  {
    id: 'EVT_OUTAGE_75',
    titleEs: 'Fallo de Infraestructura',
    titleEn: 'Infrastructure Outage',
    descriptionEs: 'Contingencia operativa requiere desembolso de 75 MC.',
    descriptionEn: 'Operational contingency requires 75 MC outlay.',
    deltaCents: -toCents(75),
  },
  {
    id: 'EVT_ALLIANCE_50',
    titleEs: 'Alianza Estratégica B2B',
    titleEn: 'Strategic B2B Alliance',
    descriptionEs: 'Contrato corporativo genera ingreso extraordinario de +50 MC.',
    descriptionEn: 'Corporate contract generates +50 MC extraordinary income.',
    deltaCents: toCents(50),
  },
  {
    id: 'EVT_CYBER_100',
    titleEs: 'Ciberincidente de Seguridad',
    titleEn: 'Cybersecurity Incident',
    descriptionEs: 'Respuesta forense y mitigación cuestan 100 MC.',
    descriptionEn: 'Forensic response and mitigation cost 100 MC.',
    deltaCents: -toCents(100),
  },
  {
    id: 'EVT_PATENT_75',
    titleEs: 'Licencia de Patente Global',
    titleEn: 'Global Patent Licensing',
    descriptionEs: 'Regalías tecnológicas aportan +75 MC.',
    descriptionEn: 'Technology royalties contribute +75 MC.',
    deltaCents: toCents(75),
  },
  {
    id: 'EVT_REGULATORY_50',
    titleEs: 'Ajuste de Cumplimiento Normativo',
    titleEn: 'Regulatory Compliance Adjustment',
    descriptionEs: 'Adecuación regulatoria cuesta 50 MC.',
    descriptionEn: 'Regulatory compliance costs 50 MC.',
    deltaCents: -toCents(50),
  },
];

export interface RuleConfig {
  version: number;
  frozenAtRound: number | null;
  language: 'es' | 'en';
  initialTeamCapitalCents: number;
  initialBankReserveCents: number;
  lapBonusCents: number;
  fiscalAuditPenaltyCents: number;
  serverPriceCents: number;
  serverRecoveryCostCents?: number;
  capitalMarketDiscountCents: number;
  serverRentMultiplierHalfSteps: number;
  maxServersPerProduct: number;
  blocksPerProduct: number;
  allowSecondaryResale: boolean;
  allowServerHacking?: boolean;
  autoApproveServerPurchases: boolean;
  enableInnovationDeck: boolean;
  captainOnlyControls: boolean;
  maxRounds: number;
  loanMinPrincipalCents: number;
  loanMaxPrincipalCents: number;
  loanFeeBps: number;
  loanTermRounds: number;
  rollPhaseSeconds: number;
  moveSettlePhaseSeconds: number;
  investPhaseSeconds: number;
  roundClosePhaseSeconds: number;
  obligationPriority: ('BANK_PENALTY' | 'PRODUCT_RENT' | 'LOAN_MATURITY')[];
  innovationDeck: InnovationEventCard[];
}

export const DEFAULT_RULE_CONFIG: RuleConfig = {
  version: 1,
  frozenAtRound: null,
  language: 'es',
  initialTeamCapitalCents: toCents(1000),
  initialBankReserveCents: toCents(30000),
  lapBonusCents: toCents(200),
  fiscalAuditPenaltyCents: toCents(150),
  serverPriceCents: toCents(100),
  serverRecoveryCostCents: toCents(75),
  capitalMarketDiscountCents: toCents(25),
  serverRentMultiplierHalfSteps: 1,
  maxServersPerProduct: 4,
  blocksPerProduct: 4,
  allowSecondaryResale: false,
  allowServerHacking: true,
  autoApproveServerPurchases: true,
  enableInnovationDeck: true,
  captainOnlyControls: true,
  maxRounds: 12,
  loanMinPrincipalCents: toCents(100),
  loanMaxPrincipalCents: toCents(500),
  loanFeeBps: 1000,
  loanTermRounds: 5,
  rollPhaseSeconds: 120,
  moveSettlePhaseSeconds: 120,
  investPhaseSeconds: 120,
  roundClosePhaseSeconds: 120,
  obligationPriority: ['BANK_PENALTY', 'PRODUCT_RENT', 'LOAN_MATURITY'],
  innovationDeck: DEFAULT_INNOVATION_DECK,
};

export interface ShareBlock {
  id: string;
  sessionId: string;
  tileIndex: number;
  blockIndex: 0 | 1 | 2 | 3;
  ownerCompanyId: CompanyId;
  effectiveFromRound: number;
  acquiredPriceCents: number;
  transferType: 'FOUNDER_INITIAL' | 'PRIMARY_SALE' | 'SECONDARY_SALE';
  updatedAt: string;
}

export interface Product {
  tileIndex: number;
  sessionId: string;
  name: string;
  founderCompanyId: CompanyId;
  priceCents: number;
  baseRentCents: number;
  active: boolean;
  activatedAtRound: number | null;
  servers: number;
  pendingServersNextRound: number;
  blocks: ShareBlock[];
  historicalRentCollectedCents: number;
  lastMarketBlockPriceCents: number | null;
}

export interface ServerUpgrade {
  id: string;
  sessionId: string;
  roundId: number;
  tileIndex: number;
  companyId: CompanyId;
  costCents: number;
  discountAppliedCents: number;
  status: 'PENDING_BANK' | 'APPROVED' | 'REJECTED' | 'HACKED' | 'RECOVERED_SHIELDED';
  effectiveFromRound: number;
  requestedAt: string;
  decidedAt: string | null;
  codeUsed?: string;
  reason?: string;
  hackedByCompanyId?: CompanyId;
  hackedToTileIndex?: number | null;
  hackedAtRound?: number;
  hackedAt?: string;
  recoveredAtRound?: number;
  recoveredAt?: string;
  recoveryCostCents?: number;
  shielded?: boolean;
}

export interface ServerQuizChallenge {
  id: string;
  sessionId: string;
  roundId: number;
  tileIndex: number;
  productName: string;
  companyId: CompanyId;
  questionId: string;
  question: string;
  options: [string, string, string, string];
  correctOptionIndex: number;
  explanation: string;
  selectedOptionIndex: number | null;
  status: 'PENDING' | 'WON_AWAITING_CODE' | 'WON' | 'FAILED';
  codeUsed?: string;
  createdAt: string;
  answeredAt: string | null;
}

export interface PublicServerQuizChallenge {
  id: string;
  sessionId: string;
  roundId: number;
  tileIndex: number;
  productName: string;
  companyId: CompanyId;
  questionId: string;
  question: string;
  options: [string, string, string, string];
  selectedOptionIndex: number | null;
  status: 'PENDING' | 'WON_AWAITING_CODE' | 'WON' | 'FAILED';
  codeUsed?: string;
  explanation?: string;
  createdAt: string;
  answeredAt: string | null;
}

export type CornerDilemmaTheme = 'BANK' | 'GOVERNMENT' | 'MARKET';
export type CornerDilemmaOutcomeKind = 'PAY' | 'GAIN';
export type BankInvoiceDecision = 'PAY_ETHICAL' | 'EVADE_UNETHICAL';

export type BankInvoiceStatus =
  | 'PENDING'
  | 'PAID_ETHICAL'
  | 'EVADED_SUCCESS'
  | 'EVADED_CAUGHT';

export interface BankInvoiceDilemma {
  id: string;
  sessionId: string;
  roundId: number;
  companyId: CompanyId;
  tileIndex: number;
  /** Template identifier for live ES/EN localization */
  scenarioId?: string;
  /** Corner card theme: BANK (top-right), GOVERNMENT (top-left), MARKET (bottom-right) */
  cornerTheme?: CornerDilemmaTheme;
  /** PAY = obligation/cost card; GAIN = opportunity/revenue card */
  outcomeKind?: CornerDilemmaOutcomeKind;
  invoiceTitle: string;
  prompt: string;
  ethicalOptionLabel: string;
  unethicalOptionLabel: string;
  /** Ethical baseline amount (cost for PAY cards, guaranteed reward for GAIN cards) */
  reasonableAmountCents: number;
  /** Server-side increased penalty (2x reasonableAmountCents) applied if PAY unethical fails (20%) */
  penaltyAmountCents: number;
  /** Tempting higher reward for GAIN unethical option when undetected (80%) */
  unethicalGainCents?: number;
  /** Server-side reduced reward applied if GAIN unethical fails (20%) */
  reducedGainCents?: number;
  decision: BankInvoiceDecision | null;
  status: BankInvoiceStatus;
  /** Positive cash paid out by company (for PAY cards) or 0 */
  paidAmountCents: number;
  /** Signed final MC delta for the company (+gain or -cost) once resolved */
  netDeltaCents?: number;
  outcomeMessage: string | null;
  outcomeMessageEn?: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface PublicBankInvoiceDilemma
  extends Omit<BankInvoiceDilemma, 'penaltyAmountCents' | 'reducedGainCents'> {}

export type PoliceAlertKind = 'UNETHICAL_CAUGHT' | 'SERVER_HACK_DETECTED' | 'DIRECT_FINE';
export type PoliceAlertStatus = 'OPEN' | 'IGNORED' | 'FINED';

export interface PoliceAlert {
  id: string;
  sessionId: string;
  roundId: number;
  companyId: CompanyId;
  kind: PoliceAlertKind;
  sourceCorner?: CornerDilemmaTheme;
  victimCompanyId?: CompanyId;
  codeUsed?: string;
  tileIndex?: number;
  title: string;
  titleEn?: string;
  detail: string;
  detailEn?: string;
  status: PoliceAlertStatus;
  finedAmountCents: number | null;
  paidCashCents: number;
  unpaidReceivableCents: number;
  fineReason: string | null;
  finedAtRound: number | null;
  finedAt: string | null;
  dismissedAt: string | null;
  createdAt: string;
}

export interface Offer {
  id: string;
  sessionId: string;
  roundCreated: number;
  expiresAtRound: number;
  tileIndex: number;
  blockIndex: 0 | 1 | 2 | 3 | null;
  buyerCompanyId: CompanyId;
  sellerCompanyId: CompanyId;
  priceCents: number;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'COUNTERED' | 'EXPIRED';
  counterOfferPriceCents: number | null;
  effectiveFromRound: number | null;
  transferType: 'PRIMARY_SALE' | 'SECONDARY_SALE';
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Loan {
  id: string;
  sessionId: string;
  borrowerCompanyId: CompanyId;
  principalCents: number;
  feeCents: number;
  totalDueCents: number;
  remainingDueCents: number;
  roundRequested: number;
  roundApproved: number | null;
  dueRound: number | null;
  status: 'PENDING' | 'ACTIVE' | 'REJECTED' | 'EXPIRED' | 'REPAID' | 'DEFAULTED_TO_RECEIVABLE';
  reason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Receivable {
  id: string;
  sessionId: string;
  roundCreated: number;
  debtorCompanyId: CompanyId;
  beneficiaryId: ActorId;
  category: 'BANK_PENALTY' | 'PRODUCT_RENT' | 'LOAN_MATURITY';
  originalAmountCents: number;
  remainingAmountCents: number;
  status: 'OPEN' | 'PAID';
  referenceKey: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export type LedgerAccountType =
  | 'CASH'
  | 'EQUITY'
  | 'REVENUE'
  | 'EXPENSE'
  | 'RECEIVABLE'
  | 'PAYABLE'
  | 'LOAN_RECEIVABLE'
  | 'LOAN_PAYABLE';

export interface LedgerAccount {
  id: string;
  sessionId: string;
  ownerId: ActorId;
  type: LedgerAccountType;
  name: string;
}

export interface JournalLine {
  id: string;
  entryId: string;
  accountId: string;
  ownerId: ActorId;
  accountType: LedgerAccountType;
  debitCents: number;
  creditCents: number;
  memo: string;
}

export interface JournalEntry {
  id: string;
  sessionId: string;
  sequence: number;
  roundId: number;
  phase: GamePhase;
  idempotencyKey: string;
  actorId: ActorId;
  kind:
    | 'OPENING_CAPITAL'
    | 'BANK_INJECTION'
    | 'LAP_BONUS'
    | 'PRODUCT_RENT'
    | 'FISCAL_AUDIT'
    | 'BANK_INVOICE_PAYMENT'
    | 'BANK_INVOICE_PENALTY'
    | 'CORNER_CARD_GAIN'
    | 'INNOVATION_EVENT'
    | 'PRODUCT_PURCHASE'
    | 'SERVER_PURCHASE'
    | 'SERVER_RECOVERY'
    | 'SHARE_SALE'
    | 'LOAN_DISBURSEMENT'
    | 'LOAN_REPAYMENT'
    | 'RECEIVABLE_CREATED'
    | 'RECEIVABLE_SETTLED'
    | 'POLICE_FINE'
    | 'ADMIN_COMPENSATION';
  description: string;
  lines: JournalLine[];
  createdAt: string;
}

export interface TeamState {
  companyId: CompanyId;
  position: number;
  cashCents: number;
  reservedCashCents: number;
  cumulativeRentEarnedCents: number;
  cumulativeRentPaidCents: number;
  hasCapitalMarketDiscountThisRound: boolean;
  landedTileThisRound: number | null;
  /** Consecutive dice rolls without landing on an own unactivated product (unlocks 1 remote choice at >= 3) */
  rollsWithoutOwnProduct: number;
  inDefault: boolean;
  captainParticipantId: string | null;
}

export interface Participant {
  id: string;
  sessionId: string;
  name: string;
  companyId: CompanyId;
  isCaptain: boolean;
  connected: boolean;
  joinedAt: string;
  lastSeenAt: string;
}

export interface RoleSession {
  token: string;
  sessionId: string;
  role: RoleType;
  companyId?: CompanyId;
  participantId?: string;
}

export interface Roll {
  id: string;
  sessionId: string;
  roundId: number;
  companyId: CompanyId;
  die1: number;
  die2: number;
  total: number;
  autoRolled: boolean;
  fromPosition: number;
  toPosition: number;
  trajectory: number[];
  crossedStart: boolean;
  rolledAt: string;
}

export interface ProductSnapshot {
  tileIndex: number;
  founderCompanyId: CompanyId;
  active: boolean;
  servers: number;
  baseRentCents: number;
  effectiveRentCents: number;
  priceCents: number;
  blockOwners: [CompanyId, CompanyId, CompanyId, CompanyId] | null;
}

export interface RoundSnapshot {
  sessionId: string;
  roundId: number;
  version: number;
  createdAt: string;
  rulesVersion: number;
  positions: Record<CompanyId, number>;
  cashAtStart: Record<CompanyId, number>;
  bankCashAtStart: number;
  products: Record<number, ProductSnapshot>;
  eventDeckCursor: number;
}

export interface SettlementTransfer {
  fromId: ActorId;
  toId: ActorId;
  grossAmountCents: number;
  paidCashCents: number;
  unpaidReceivableCents: number;
  kind: 'LAP_BONUS' | 'PRODUCT_RENT' | 'FISCAL_AUDIT' | 'INNOVATION_EVENT';
  tileIndex: number;
  description: string;
}

export interface Round {
  roundId: number;
  sessionId: string;
  phase: GamePhase;
  snapshot: RoundSnapshot;
  rolls: Record<CompanyId, Roll | null>;
  settlementExecuted: boolean;
  settlementTransfers: SettlementTransfer[];
  innovationEventsTriggered: {
    companyId: CompanyId;
    card: InnovationEventCard;
  }[];
  startedAt: string;
  closedAt: string | null;
}

export interface RankingEntry {
  rank: number;
  tied: boolean;
  companyId: CompanyId;
  cashCents: number;
  productRightsBookValueCents: number;
  recoverableReceivablesCents: number;
  pendingDebtsAndLoansCents: number;
  netWorthCents: number;
  cumulativeNetRentCents: number;
  activeProductsCount: number;
  ownServersCount: number;
  shareBlocksCount: number;
  inDefault: boolean;
}

export type QrErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';
export type QrDisplaySize = 'SM' | 'MD' | 'LG';

export interface QrConfig {
  /** Optional base URL override (e.g. https://meritum.meritumtalks.com). Empty = auto-detect / PUBLIC_BASE_URL */
  customBaseUrl: string;
  /** Optional full custom URL encoded in the QR. Empty = {baseUrl}/play?join={joinCode} */
  customFullUrl: string;
  /** Heading displayed above QR on /display LOBBY_QR */
  title: string;
  /** Subtitle / instructions displayed under heading on /display LOBBY_QR */
  subtitle: string;
  /** QR foreground (modules) hex color (#RRGGBB) */
  darkColor: string;
  /** QR background hex color (#RRGGBB) */
  lightColor: string;
  /** QR visual size on /display (SM | MD | LG) */
  displaySize: QrDisplaySize;
  /** QR error correction level */
  errorCorrectionLevel: QrErrorCorrectionLevel;
  /** Quiet zone margin in modules (1..6) */
  margin: number;
  /** Show join URL text below QR on /display */
  showUrlText: boolean;
  /** Show join code badge below QR on /display */
  showJoinCode: boolean;
}

export const DEFAULT_QR_CONFIG: QrConfig = {
  customBaseUrl: '',
  customFullUrl: '',
  title: 'ÚNETE A TU CORPORACIÓN',
  subtitle: 'Escanea el código QR desde tu móvil para elegir uno de los 12 equipos',
  darkColor: '#0A0F1D',
  lightColor: '#FFFFFF',
  displaySize: 'MD',
  errorCorrectionLevel: 'H',
  margin: 2,
  showUrlText: true,
  showJoinCode: true,
};

export const DEFAULT_QR_TITLE_EN = 'JOIN YOUR CORPORATION';
export const DEFAULT_QR_SUBTITLE_EN =
  'Scan the QR code from your phone to choose one of the 12 teams';

export function normalizeQrConfig(raw?: Partial<QrConfig> | null): QrConfig {
  const hexRe = /^#[0-9a-fA-F]{6}$/;
  const validEc: QrErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H'];
  const validSizes: QrDisplaySize[] = ['SM', 'MD', 'LG'];
  const trimStr = (v: unknown, maxLen: number, fallback: string) =>
    typeof v === 'string' ? v.trim().slice(0, maxLen) : fallback;
  const rawMargin =
    typeof raw?.margin === 'number' && Number.isFinite(raw.margin)
      ? Math.round(raw.margin)
      : DEFAULT_QR_CONFIG.margin;
  const parsedTitle = trimStr(raw?.title, 120, DEFAULT_QR_CONFIG.title);
  return {
    customBaseUrl: trimStr(raw?.customBaseUrl, 300, DEFAULT_QR_CONFIG.customBaseUrl).replace(
      /\/+$/,
      ''
    ),
    customFullUrl: trimStr(raw?.customFullUrl, 500, DEFAULT_QR_CONFIG.customFullUrl),
    title: parsedTitle || DEFAULT_QR_CONFIG.title,
    subtitle: trimStr(raw?.subtitle, 240, DEFAULT_QR_CONFIG.subtitle),
    darkColor:
      typeof raw?.darkColor === 'string' && hexRe.test(raw.darkColor.trim())
        ? raw.darkColor.trim().toUpperCase()
        : DEFAULT_QR_CONFIG.darkColor,
    lightColor:
      typeof raw?.lightColor === 'string' && hexRe.test(raw.lightColor.trim())
        ? raw.lightColor.trim().toUpperCase()
        : DEFAULT_QR_CONFIG.lightColor,
    displaySize: validSizes.includes(raw?.displaySize as QrDisplaySize)
      ? (raw!.displaySize as QrDisplaySize)
      : DEFAULT_QR_CONFIG.displaySize,
    errorCorrectionLevel: validEc.includes(raw?.errorCorrectionLevel as QrErrorCorrectionLevel)
      ? (raw!.errorCorrectionLevel as QrErrorCorrectionLevel)
      : DEFAULT_QR_CONFIG.errorCorrectionLevel,
    margin: Math.min(6, Math.max(1, rawMargin)),
    showUrlText:
      typeof raw?.showUrlText === 'boolean' ? raw.showUrlText : DEFAULT_QR_CONFIG.showUrlText,
    showJoinCode:
      typeof raw?.showJoinCode === 'boolean' ? raw.showJoinCode : DEFAULT_QR_CONFIG.showJoinCode,
  };
}

export interface DisplayState {
  mode: DisplayMode;
  cameraMode: DisplayCameraMode;
  cameraFocusCompanyId: CompanyId | null;
  announcementTitle: string;
  announcementBody: string;
  quality: GraphicsQuality;
  fallback2D: boolean;
  reduceMotion: boolean;
  muted: boolean;
  qr?: QrConfig;
  updatedAt: string;
}

export interface GameEvent {
  id: string;
  sessionId: string;
  sequence: number;
  roundId: number;
  type: string;
  title: string;
  titleEn?: string;
  detail: string;
  detailEn?: string;
  actorId: ActorId;
  public: boolean;
  payload?: Record<string, unknown>;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  sessionId: string;
  actorId: ActorId;
  role: RoleType;
  action: string;
  reason: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface GameSession {
  id: string;
  joinCode: string;
  name: string;
  isDemo: boolean;
  boardVersion: BoardVersion;
  version: number;
  phase: GamePhase;
  paused: boolean;
  phaseStartedAt: string;
  phaseDeadlineAt: string | null;
  pausedRemainingMs: number | null;
  /** Authoritative 1h30m global game timer (starts when Round 1 opens) */
  gameStartedAt: string | null;
  gameDeadlineAt: string | null;
  gamePausedRemainingMs: number | null;
  currentRoundId: number;
  finishScheduledAfterRound: boolean;
  rules: RuleConfig;
  pendingRulesNextRound: Partial<RuleConfig> | null;
  tiles: BoardTile[];
  teams: Record<CompanyId, TeamState>;
  bankCashCents: number;
  bankInitialCapitalCents: number;
  products: Record<number, Product>;
  serverUpgrades: ServerUpgrade[];
  serverQuizChallenges: ServerQuizChallenge[];
  usedServerCodes: string[];
  usedProductCodes: string[];
  bankInvoiceDilemmas: BankInvoiceDilemma[];
  policeAlerts: PoliceAlert[];
  offers: Offer[];
  loans: Loan[];
  receivables: Receivable[];
  rounds: Record<number, Round>;
  participants: Participant[];
  ledgerAccounts: LedgerAccount[];
  journalEntries: JournalEntry[];
  ranking: RankingEntry[];
  display: DisplayState;
  events: GameEvent[];
  auditLogs: AuditLog[];
  eventDeckCursor: number;
  processedIdempotencyKeys: Record<string, { ack: boolean; timestamp: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface PublicSessionView {
  id: string;
  joinCode: string;
  name: string;
  isDemo: boolean;
  boardVersion: BoardVersion;
  version: number;
  serverNow: string;
  phase: GamePhase;
  paused: boolean;
  phaseStartedAt: string;
  phaseDeadlineAt: string | null;
  pausedRemainingMs: number | null;
  /** Authoritative 1h30m global game timer (starts when Round 1 opens) */
  gameStartedAt: string | null;
  gameDeadlineAt: string | null;
  gamePausedRemainingMs: number | null;
  currentRoundId: number;
  finishScheduledAfterRound: boolean;
  rules: RuleConfig;
  tiles: BoardTile[];
  teams: Record<CompanyId, TeamState>;
  bankCashCents: number;
  products: Record<number, Product>;
  currentRound: {
    roundId: number;
    snapshot: RoundSnapshot;
    rolledCompanies: CompanyId[];
    revealedRolls: Record<CompanyId, Roll | null> | null;
    settlementExecuted: boolean;
    settlementTransfers: SettlementTransfer[];
    innovationEventsTriggered: {
      companyId: CompanyId;
      card: InnovationEventCard;
    }[];
  } | null;
  participants: Participant[];
  ranking: RankingEntry[];
  display: DisplayState;
  recentEvents: GameEvent[];
  myRole: RoleType;
  myCompanyId?: CompanyId;
  myParticipantId?: string;
  /** True when the viewing TEAM participant is a read-only spectator (not the team's 1st operator/captain) */
  myIsSpectator?: boolean;
  teamOffers?: Offer[];
  teamLoans?: Loan[];
  teamReceivables?: Receivable[];
  teamServerUpgrades?: ServerUpgrade[];
  teamServerQuizzes?: PublicServerQuizChallenge[];
  teamBankDilemmas?: PublicBankInvoiceDilemma[];
  /** Fines actually issued by the Police to this TEAM (never exposes un-fined open detections!) */
  teamPoliceFines?: PoliceAlert[];
  /** All police detection alerts (visible strictly to POLICE and ADMIN roles) */
  policeAlerts?: PoliceAlert[];
  usedServerCodesCount?: number;
  usedProductCodesCount?: number;
  bankLoans?: Loan[];
  bankReceivables?: Receivable[];
  bankServerUpgrades?: ServerUpgrade[];
  journalEntries?: JournalEntry[];
  auditLogs?: AuditLog[];
}

export const ActionEnvelopeSchema = z.object({
  sessionId: z.string().min(1),
  roundId: z.number().int().min(0),
  version: z.number().int().min(0).optional(),
  requestId: z.string().min(1),
});

export const RollRequestSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
});

export const ProductPurchaseSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  tileIndex: z.number().int().min(0).max(MAX_BOARD_TILES - 1),
});

export const ServerPurchaseRequestSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  tileIndex: z.number().int().min(0).max(MAX_BOARD_TILES - 1),
  code: z.string().trim().min(4).max(8),
});

export const ServerReassignSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  fromTileIndex: z.number().int().min(0).max(MAX_BOARD_TILES - 1),
  toTileIndex: z.number().int().min(0).max(MAX_BOARD_TILES - 1),
});

export const ServerHackSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  targetTileIndex: z.number().int().min(0).max(MAX_BOARD_TILES - 1).nullable().optional(),
  code: z.string().trim().min(4).max(8),
});

export const ServerRecoverSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  upgradeId: z.string().min(1),
  targetTileIndex: z.number().int().min(0).max(MAX_BOARD_TILES - 1).optional(),
});

export const PoliceFineIssueSchema = z.object({
  sessionId: z.string().min(1),
  requestId: z.string().min(1),
  alertId: z.string().min(1),
  amountCents: z.number().int().positive().max(10000000),
  reason: z.string().trim().max(240).optional(),
});

export const PoliceDirectFineSchema = z.object({
  sessionId: z.string().min(1),
  requestId: z.string().min(1),
  companyId: CompanyIdSchema,
  amountCents: z.number().int().positive().max(10000000),
  reason: z.string().trim().max(240).optional(),
});

export const PoliceAlertArchiveSchema = z.object({
  sessionId: z.string().min(1),
  requestId: z.string().min(1),
  alertId: z.string().min(1),
  reopen: z.boolean().optional(),
});

export const ProductQuizStartSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  tileIndex: z.number().int().min(0).max(MAX_BOARD_TILES - 1),
});

export const ProductQuizAnswerSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  challengeId: z.string().min(1),
  selectedOptionIndex: z.number().int().min(0).max(3),
});

export const ProductQuizActivateSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  challengeId: z.string().min(1),
  code: z.string().trim().min(3).max(6),
});

export const ServerQuizStartSchema = ProductQuizStartSchema;
export const ServerQuizAnswerSchema = ProductQuizAnswerSchema;

export const BankDilemmaDecideSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  dilemmaId: z.string().min(1),
  decision: z.enum(['PAY_ETHICAL', 'EVADE_UNETHICAL']),
});

export const OfferCreateSchema = ActionEnvelopeSchema.extend({
  buyerCompanyId: CompanyIdSchema,
  sellerCompanyId: CompanyIdSchema,
  tileIndex: z.number().int().min(0).max(MAX_BOARD_TILES - 1),
  priceCents: z.number().int().positive(),
  expiresAtRound: z.number().int().positive().optional(),
});

export const OfferRespondSchema = ActionEnvelopeSchema.extend({
  offerId: z.string().min(1),
  actorCompanyId: CompanyIdSchema,
  decision: z.enum(['ACCEPT', 'REJECT', 'COUNTER']),
  counterPriceCents: z.number().int().positive().optional(),
});

export const LoanRequestSchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  principalCents: z.number().int().positive(),
});

export const LoanDecideSchema = ActionEnvelopeSchema.extend({
  loanId: z.string().min(1),
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().optional(),
});

export const ServerDecideSchema = ActionEnvelopeSchema.extend({
  upgradeId: z.string().min(1),
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().optional(),
});

export const LoanRepaySchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  loanId: z.string().min(1),
  amountCents: z.number().int().positive().optional(),
});

export const ReceivablePaySchema = ActionEnvelopeSchema.extend({
  companyId: CompanyIdSchema,
  receivableId: z.string().min(1),
});

const HexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color hexadecimal inválido (#RRGGBB).');

const OptionalHttpUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) => val === '' || /^https?:\/\/.+/i.test(val),
    'La URL debe comenzar con http:// o https://'
  );

export const QrConfigPatchSchema = z.object({
  customBaseUrl: OptionalHttpUrlSchema.optional(),
  customFullUrl: OptionalHttpUrlSchema.optional(),
  title: z.string().trim().max(120).optional(),
  subtitle: z.string().trim().max(240).optional(),
  darkColor: HexColorSchema.optional(),
  lightColor: HexColorSchema.optional(),
  displaySize: z.enum(['SM', 'MD', 'LG']).optional(),
  errorCorrectionLevel: z.enum(['L', 'M', 'Q', 'H']).optional(),
  margin: z.number().int().min(1).max(6).optional(),
  showUrlText: z.boolean().optional(),
  showJoinCode: z.boolean().optional(),
});

export const AdminUpdateQrConfigSchema = z.object({
  sessionId: z.string().min(1),
  requestId: z.string().min(1),
  patch: QrConfigPatchSchema,
  resetToDefaults: z.boolean().optional(),
});

export const DisplayModeChangeSchema = z.object({
  sessionId: z.string().min(1),
  requestId: z.string().min(1),
  mode: z.enum(['INTRO', 'LOBBY_QR', 'BOARD_3D', 'RANKING', 'PAUSE', 'ANNOUNCEMENT', 'PODIUM']),
  cameraMode: z.enum(['OVERVIEW', 'FOLLOW_COMPANY']).optional(),
  cameraFocusCompanyId: CompanyIdSchema.nullable().optional(),
  announcementTitle: z.string().optional(),
  announcementBody: z.string().optional(),
  quality: z.enum(['HIGH', 'MEDIUM', 'LOW']).optional(),
  fallback2D: z.boolean().optional(),
  reduceMotion: z.boolean().optional(),
  muted: z.boolean().optional(),
  qr: QrConfigPatchSchema.optional(),
});

export const AdminCompensatingEntrySchema = z.object({
  sessionId: z.string().min(1),
  requestId: z.string().min(1),
  fromActorId: z.union([CompanyIdSchema, z.literal('BANK')]),
  toActorId: z.union([CompanyIdSchema, z.literal('BANK')]),
  amountCents: z.number().int().positive(),
  reason: z.string().min(3),
});

export const AdminBankInjectionSchema = z.object({
  sessionId: z.string().min(1),
  requestId: z.string().min(1),
  amountCents: z.number().int().positive(),
  reason: z.string().min(3),
});

export interface ActionAck<T = unknown> {
  ok: boolean;
  requestId: string;
  code?: string;
  error?: string;
  data?: T;
  sessionVersion?: number;
}
