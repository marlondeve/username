import crypto from 'node:crypto';
import {
  ActionAck,
  ActorId,
  AppLanguage,
  AuditLog,
  BOARD_SIZE,
  BankInvoiceDecision,
  BankInvoiceDilemma,
  BoardTile,
  BoardVersion,
  COMPANIES,
  COMPANY_IDS,
  CompanyId,
  CornerDilemmaTheme,
  DEFAULT_BOARD_VERSION,
  DEFAULT_QR_CONFIG,
  DEFAULT_RULE_CONFIG,
  DisplayCameraMode,
  DisplayMode,
  GAME_DURATION_SECONDS,
  GameEvent,
  GamePhase,
  GameSession,
  GraphicsQuality,
  JournalEntry,
  JournalLine,
  LedgerAccount,
  LedgerAccountType,
  Loan,
  Offer,
  PRODUCT_ACTIVATION_CODES_48,
  PRODUCT_ACTIVATION_CODE_SET,
  PRODUCT_PITY_ROLL_THRESHOLD,
  Participant,
  PoliceAlert,
  Product,
  ProductSnapshot,
  PublicBankInvoiceDilemma,
  PublicServerQuizChallenge,
  PublicSessionView,
  QrConfig,
  RankingEntry,
  Receivable,
  RoleType,
  Roll,
  Round,
  RoundSnapshot,
  RuleConfig,
  SERVER_ACCESS_CODES_192,
  SERVER_ACCESS_CODE_SET,
  ServerQuizChallenge,
  ServerUpgrade,
  SettlementTransfer,
  TeamState,
  createCompanyRecord,
  formatMC,
  getBoardTilesByVersion,
  inferBoardVersion,
  normalizeProductActivationCode,
  normalizeQrConfig,
  normalizeServerAccessCode,
  splitIntoFourBlocksCents,
} from '@meritum/protocol';
import {
  SERVER_QUIZ_BANK,
  SERVER_QUIZ_BANK_EN,
  localizeQuizChallenge,
  selectServerQuizQuestion,
} from './serverQuizBank.js';
import {
  BANK_INVOICE_SCENARIOS,
  GOVERNMENT_DILEMMA_SCENARIOS,
  MARKET_DILEMMA_SCENARIOS,
  calculateReasonableBankInvoiceCents,
  calculateReducedGainCents,
  calculateUnethicalGainCents,
  findCornerDilemmaTemplate,
  formatBankDilemmaEthicalLabel,
  formatCornerDilemmaUnethicalLabel,
  selectBankInvoiceScenario,
  selectCornerDilemmaScenario,
} from './bankDilemmaBank.js';

export {
  SERVER_QUIZ_BANK,
  SERVER_QUIZ_BANK_EN,
  localizeQuizChallenge,
  selectServerQuizQuestion,
  BANK_INVOICE_SCENARIOS,
  GOVERNMENT_DILEMMA_SCENARIOS,
  MARKET_DILEMMA_SCENARIOS,
  calculateReasonableBankInvoiceCents,
  calculateUnethicalGainCents,
  calculateReducedGainCents,
  PRODUCT_PITY_ROLL_THRESHOLD,
};

function tEng(session: GameSession, es: string, en: string): string {
  return session.rules?.language === 'en' ? en : es;
}

export const BANK_EVASION_DETECTION_PROBABILITY = 0.2;
export const POLICE_HACK_DETECTION_PROBABILITY = 0.2;

export type DiceRng = () => [number, number];
export type UnitRng = () => number;

export const defaultCryptoDiceRng: DiceRng = () => [
  crypto.randomInt(1, 7),
  crypto.randomInt(1, 7),
];

export const defaultCryptoUnitRng: UnitRng = () =>
  crypto.randomInt(0, 1_000_000) / 1_000_000;

export interface EngineActionContext {
  role: RoleType;
  actorId: ActorId;
  participantId?: string;
  requestId: string;
  now?: Date;
  rng?: DiceRng;
  /** Optional unit RNG in [0, 1) for deterministic testing of 20% unethical detection */
  bankAuditRng?: UnitRng;
  /** Optional unit RNG in [0, 1) for deterministic testing of 20% Police detection on server hacks */
  policeHackDetectRng?: UnitRng;
}

function nowIso(ctx?: { now?: Date }): string {
  return (ctx?.now ?? new Date()).toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

export function calculateEffectiveRentCents(baseRentCents: number, servers: number): number {
  return Math.round(baseRentCents * (1 + 0.5 * servers));
}

function createInitialLedgerAccounts(sessionId: string): LedgerAccount[] {
  const actors: ActorId[] = ['BANK', ...COMPANY_IDS];
  const types: LedgerAccountType[] = [
    'CASH',
    'EQUITY',
    'REVENUE',
    'EXPENSE',
    'RECEIVABLE',
    'PAYABLE',
    'LOAN_RECEIVABLE',
    'LOAN_PAYABLE',
  ];
  const accounts: LedgerAccount[] = [];
  for (const ownerId of actors) {
    for (const type of types) {
      accounts.push({
        id: `acct_${sessionId}_${ownerId}_${type}`,
        sessionId,
        ownerId,
        type,
        name: `${ownerId} ${type}`,
      });
    }
  }
  return accounts;
}

function getAccountId(sessionId: string, ownerId: ActorId, type: LedgerAccountType): string {
  return `acct_${sessionId}_${ownerId}_${type}`;
}

export function postJournalEntry(
  session: GameSession,
  params: {
    roundId: number;
    phase: GamePhase;
    idempotencyKey: string;
    actorId: ActorId;
    kind: JournalEntry['kind'];
    description: string;
    lines: Omit<JournalLine, 'id' | 'entryId' | 'accountId'>[];
    createdAt: string;
  }
): JournalEntry {
  const existing = session.journalEntries.find((e) => e.idempotencyKey === params.idempotencyKey);
  if (existing) {
    return existing;
  }

  let totalDebit = 0;
  let totalCredit = 0;
  for (const l of params.lines) {
    if (l.debitCents < 0 || l.creditCents < 0) {
      throw new Error(`Negative journal line amount not allowed in ${params.idempotencyKey}`);
    }
    totalDebit += l.debitCents;
    totalCredit += l.creditCents;
  }
  if (totalDebit !== totalCredit) {
    throw new Error(
      `Unbalanced journal entry (${params.idempotencyKey}): debit=${totalDebit} !== credit=${totalCredit}`
    );
  }

  const entryId = makeId('je');
  const fullLines: JournalLine[] = params.lines.map((l, idx) => ({
    id: `${entryId}_L${idx + 1}`,
    entryId,
    accountId: getAccountId(session.id, l.ownerId, l.accountType),
    ownerId: l.ownerId,
    accountType: l.accountType,
    debitCents: l.debitCents,
    creditCents: l.creditCents,
    memo: l.memo,
  }));

  const entry: JournalEntry = {
    id: entryId,
    sessionId: session.id,
    sequence: session.journalEntries.length + 1,
    roundId: params.roundId,
    phase: params.phase,
    idempotencyKey: params.idempotencyKey,
    actorId: params.actorId,
    kind: params.kind,
    description: params.description,
    lines: fullLines,
    createdAt: params.createdAt,
  };

  for (const line of fullLines) {
    if (line.accountType === 'CASH') {
      const delta = line.debitCents - line.creditCents;
      if (line.ownerId === 'BANK') {
        session.bankCashCents += delta;
      } else if (COMPANY_IDS.includes(line.ownerId as CompanyId)) {
        const cid = line.ownerId as CompanyId;
        session.teams[cid].cashCents += delta;
      }
    }
  }

  session.journalEntries.push(entry);
  return entry;
}

export function appendEvent(
  session: GameSession,
  params: {
    type: string;
    title: string;
    titleEn?: string;
    detail: string;
    detailEn?: string;
    actorId: ActorId;
    public?: boolean;
    payload?: Record<string, unknown>;
    createdAt: string;
  }
): GameEvent {
  const evt: GameEvent = {
    id: makeId('evt'),
    sessionId: session.id,
    sequence: session.events.length + 1,
    roundId: session.currentRoundId,
    type: params.type,
    title: params.title,
    titleEn: params.titleEn,
    detail: params.detail,
    detailEn: params.detailEn,
    actorId: params.actorId,
    public: params.public ?? true,
    payload: params.payload,
    createdAt: params.createdAt,
  };
  session.events.push(evt);
  return evt;
}

export function appendAuditLog(
  session: GameSession,
  params: {
    actorId: ActorId;
    role: RoleType;
    action: string;
    reason: string;
    metadata?: Record<string, unknown>;
    createdAt: string;
  }
): AuditLog {
  const log: AuditLog = {
    id: makeId('aud'),
    sessionId: session.id,
    actorId: params.actorId,
    role: params.role,
    action: params.action,
    reason: params.reason,
    metadata: params.metadata ?? {},
    createdAt: params.createdAt,
  };
  session.auditLogs.push(log);
  return log;
}

export function updateInDefaultFlags(session: GameSession): void {
  for (const cid of COMPANY_IDS) {
    const hasOpenReceivable = session.receivables.some(
      (r) => r.debtorCompanyId === cid && r.status === 'OPEN' && r.remainingAmountCents > 0
    );
    session.teams[cid].inDefault = hasOpenReceivable;
  }
}

export function calculateRanking(session: GameSession): RankingEntry[] {
  updateInDefaultFlags(session);

  const entries: RankingEntry[] = COMPANY_IDS.map((companyId) => {
    const team = session.teams[companyId];

    let productRightsBookValueCents = 0;
    let activeProductsCount = 0;
    let ownServersCount = 0;
    let shareBlocksCount = 0;

    for (const product of Object.values(session.products)) {
      if (!product.active) continue;
      const totalServers = product.servers + product.pendingServersNextRound;
      if (product.founderCompanyId === companyId) {
        activeProductsCount += 1;
        ownServersCount += totalServers;
      }
      const totalProductBookValue =
        product.priceCents + totalServers * session.rules.serverPriceCents;
      const blockValues = splitIntoFourBlocksCents(totalProductBookValue);

      for (const block of product.blocks) {
        if (block.ownerCompanyId === companyId) {
          shareBlocksCount += 1;
          productRightsBookValueCents += blockValues[block.blockIndex];
        }
      }
    }

    const recoverableReceivablesCents = session.receivables
      .filter((r) => r.beneficiaryId === companyId && r.status === 'OPEN')
      .reduce((acc, r) => acc + r.remainingAmountCents, 0);

    const openPayablesCents = session.receivables
      .filter((r) => r.debtorCompanyId === companyId && r.status === 'OPEN')
      .reduce((acc, r) => acc + r.remainingAmountCents, 0);

    const activeLoansCents = session.loans
      .filter((l) => l.borrowerCompanyId === companyId && l.status === 'ACTIVE')
      .reduce((acc, l) => acc + l.remainingDueCents, 0);

    const pendingDebtsAndLoansCents = openPayablesCents + activeLoansCents;
    const netWorthCents =
      team.cashCents +
      productRightsBookValueCents +
      recoverableReceivablesCents -
      pendingDebtsAndLoansCents;

    const cumulativeNetRentCents =
      team.cumulativeRentEarnedCents - team.cumulativeRentPaidCents;

    return {
      rank: 1,
      tied: false,
      companyId,
      cashCents: team.cashCents,
      productRightsBookValueCents,
      recoverableReceivablesCents,
      pendingDebtsAndLoansCents,
      netWorthCents,
      cumulativeNetRentCents,
      activeProductsCount,
      ownServersCount,
      shareBlocksCount,
      inDefault: team.inDefault,
    };
  });

  entries.sort((a, b) => {
    if (b.netWorthCents !== a.netWorthCents) return b.netWorthCents - a.netWorthCents;
    if (b.cashCents !== a.cashCents) return b.cashCents - a.cashCents;
    if (b.cumulativeNetRentCents !== a.cumulativeNetRentCents) {
      return b.cumulativeNetRentCents - a.cumulativeNetRentCents;
    }
    return 0;
  });

  for (let i = 0; i < entries.length; i++) {
    if (i === 0) {
      entries[i].rank = 1;
      entries[i].tied = false;
    } else {
      const prev = entries[i - 1];
      const curr = entries[i];
      const isTied =
        prev.netWorthCents === curr.netWorthCents &&
        prev.cashCents === curr.cashCents &&
        prev.cumulativeNetRentCents === curr.cumulativeNetRentCents;
      if (isTied) {
        curr.rank = prev.rank;
        curr.tied = true;
        prev.tied = true;
      } else {
        curr.rank = i + 1;
        curr.tied = false;
      }
    }
  }

  session.ranking = entries;
  return entries;
}

export function createGameSession(options?: {
  id?: string;
  joinCode?: string;
  name?: string;
  isDemo?: boolean;
  boardVersion?: BoardVersion;
  rules?: Partial<RuleConfig>;
  tiles?: BoardTile[];
  now?: Date;
}): GameSession {
  const id = options?.id ?? makeId('ses');
  const joinCode =
    options?.joinCode ??
    (options?.isDemo ? 'DEMO26' : crypto.randomBytes(3).toString('hex').toUpperCase());
  const createdAt = (options?.now ?? new Date()).toISOString();
  const rules: RuleConfig = {
    ...DEFAULT_RULE_CONFIG,
    ...(options?.rules ?? {}),
  };
  const resolvedTilesSource = options?.tiles
    ? options.tiles
    : getBoardTilesByVersion(options?.boardVersion ?? DEFAULT_BOARD_VERSION);
  const tiles = resolvedTilesSource.map((t) => ({ ...t }));
  const boardVersion: BoardVersion =
    options?.boardVersion ?? inferBoardVersion(tiles.length);

  const teams: Record<CompanyId, TeamState> = createCompanyRecord((companyId) => ({
    companyId,
    position: 0,
    cashCents: 0,
    reservedCashCents: 0,
    cumulativeRentEarnedCents: 0,
    cumulativeRentPaidCents: 0,
    hasCapitalMarketDiscountThisRound: false,
    landedTileThisRound: null,
    rollsWithoutOwnProduct: 0,
    inDefault: false,
    captainParticipantId: null,
  }));

  const products: Record<number, Product> = {};
  for (const tile of tiles) {
    if (tile.type === 'PRODUCT' && tile.companyId) {
      products[tile.index] = {
        tileIndex: tile.index,
        sessionId: id,
        name: tile.name,
        founderCompanyId: tile.companyId,
        priceCents: tile.priceCents,
        baseRentCents: tile.baseRentCents,
        active: false,
        activatedAtRound: null,
        servers: 0,
        pendingServersNextRound: 0,
        blocks: [],
        historicalRentCollectedCents: 0,
        lastMarketBlockPriceCents: null,
      };
    }
  }

  const totalTeamCapital = rules.initialTeamCapitalCents * COMPANY_IDS.length;
  const totalOpeningBankPool = rules.initialBankReserveCents + totalTeamCapital;

  const session: GameSession = {
    id,
    joinCode,
    name: options?.name ?? (options?.isDemo ? 'Sesión Demo — Meritum' : 'Meritum Market Conquerors'),
    isDemo: options?.isDemo ?? false,
    boardVersion,
    version: 1,
    phase: 'LOBBY',
    paused: false,
    phaseStartedAt: createdAt,
    phaseDeadlineAt: null,
    pausedRemainingMs: null,
    gameStartedAt: null,
    gameDeadlineAt: null,
    gamePausedRemainingMs: null,
    currentRoundId: 0,
    finishScheduledAfterRound: false,
    rules,
    pendingRulesNextRound: null,
    tiles,
    teams,
    bankCashCents: 0,
    bankInitialCapitalCents: totalOpeningBankPool,
    products,
    serverUpgrades: [],
    serverQuizChallenges: [],
    usedServerCodes: [],
    usedProductCodes: [],
    bankInvoiceDilemmas: [],
    policeAlerts: [],
    offers: [],
    loans: [],
    receivables: [],
    rounds: {},
    participants: [],
    ledgerAccounts: createInitialLedgerAccounts(id),
    journalEntries: [],
    ranking: [],
    display: {
      mode: 'LOBBY_QR',
      cameraMode: 'OVERVIEW',
      cameraFocusCompanyId: null,
      announcementTitle: 'MERITUM MARKET CONQUERORS',
      announcementBody: 'Escanea el código QR para unirte a tu corporación',
      quality: 'HIGH',
      fallback2D: false,
      reduceMotion: false,
      muted: false,
      qr: { ...DEFAULT_QR_CONFIG },
      updatedAt: createdAt,
    },
    events: [],
    auditLogs: [],
    eventDeckCursor: 0,
    processedIdempotencyKeys: {},
    createdAt,
    updatedAt: createdAt,
  };

  postJournalEntry(session, {
    roundId: 0,
    phase: 'LOBBY',
    idempotencyKey: `opening_capital_${id}`,
    actorId: 'SYSTEM',
    kind: 'OPENING_CAPITAL',
    description: `Capitalización inicial: Banca (${formatMC(rules.initialBankReserveCents)}) y ${COMPANY_IDS.length} empresas (${formatMC(rules.initialTeamCapitalCents)} c/u)`,
    createdAt,
    lines: [
      {
        ownerId: 'BANK',
        accountType: 'CASH',
        debitCents: rules.initialBankReserveCents,
        creditCents: 0,
        memo: 'Reserva inicial de Banca',
      },
      {
        ownerId: 'BANK',
        accountType: 'EQUITY',
        debitCents: 0,
        creditCents: rules.initialBankReserveCents,
        memo: 'Patrimonio de apertura de Banca',
      },
      ...COMPANY_IDS.flatMap((cid) => [
        {
          ownerId: cid as ActorId,
          accountType: 'CASH' as LedgerAccountType,
          debitCents: rules.initialTeamCapitalCents,
          creditCents: 0,
          memo: `Capital inicial ${COMPANIES[cid].name}`,
        },
        {
          ownerId: cid as ActorId,
          accountType: 'EQUITY' as LedgerAccountType,
          debitCents: 0,
          creditCents: rules.initialTeamCapitalCents,
          memo: `Aporte fundacional ${COMPANIES[cid].name}`,
        },
      ]),
    ],
  });

  calculateRanking(session);
  appendEvent(session, {
    type: 'session.created',
    title: 'Sesión Inicializada',
    detail: `Sala ${joinCode} creada con capital inicial de ${formatMC(rules.initialTeamCapitalCents)} por empresa.`,
    actorId: 'SYSTEM',
    createdAt,
  });

  return session;
}

function verifyTeamOperator(
  session: GameSession,
  ctx: EngineActionContext,
  targetCompanyId: CompanyId
): ActionAck | null {
  if (ctx.role === 'ADMIN') return null;
  if (ctx.role !== 'TEAM' || ctx.actorId !== targetCompanyId) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: tEng(
        session,
        'No tienes permisos para operar en nombre de esta empresa.',
        'You do not have permission to operate on behalf of this company.'
      ),
    };
  }
  if (ctx.participantId) {
    const team = session.teams[targetCompanyId];
    const participant = session.participants.find(
      (p) => p.id === ctx.participantId && p.companyId === targetCompanyId
    );
    if (
      !participant ||
      !participant.isCaptain ||
      (team.captainParticipantId && team.captainParticipantId !== ctx.participantId)
    ) {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'SPECTATOR_READ_ONLY',
        error: tEng(
          session,
          'Modo Espectador (Solo Lectura): solo la primera persona del equipo puede ejecutar acciones.',
          'Spectator Mode (Read-Only): only the first operator (captain) on the team can execute actions.'
        ),
      };
    }
  }
  return null;
}

function checkPausedOrWrongPhase(
  session: GameSession,
  ctx: EngineActionContext,
  expectedPhase: GamePhase | GamePhase[]
): ActionAck | null {
  if (session.paused) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'GAME_PAUSED',
      error: tEng(session, 'La partida está en pausa administrativa.', 'The game is paused by Admin.'),
    };
  }
  const allowed = Array.isArray(expectedPhase) ? expectedPhase : [expectedPhase];
  if (!allowed.includes(session.phase)) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_PHASE',
      error: tEng(
        session,
        `Acción no permitida en la fase actual (${session.phase}). Fase requerida: ${allowed.join('/')}.`,
        `Action not allowed in the current phase (${session.phase}). Required phase: ${allowed.join('/')}.`
      ),
    };
  }
  return null;
}

export function buildRoundSnapshot(session: GameSession, roundId: number, createdAt: string): RoundSnapshot {
  if (session.pendingRulesNextRound) {
    session.rules = {
      ...session.rules,
      ...session.pendingRulesNextRound,
      version: session.rules.version + 1,
    };
    session.pendingRulesNextRound = null;
  }

  for (const product of Object.values(session.products)) {
    if (product.pendingServersNextRound > 0) {
      product.servers = Math.min(
        session.rules.maxServersPerProduct,
        product.servers + product.pendingServersNextRound
      );
      product.pendingServersNextRound = 0;
    }
  }

  const productsSnapshot: Record<number, ProductSnapshot> = {};
  for (const [key, prod] of Object.entries(session.products)) {
    const tileIndex = Number(key);
    let blockOwners: [CompanyId, CompanyId, CompanyId, CompanyId] | null = null;
    if (prod.active && prod.blocks.length === 4) {
      const sorted = [...prod.blocks].sort((a, b) => a.blockIndex - b.blockIndex);
      blockOwners = [
        sorted[0].ownerCompanyId,
        sorted[1].ownerCompanyId,
        sorted[2].ownerCompanyId,
        sorted[3].ownerCompanyId,
      ];
    }
    productsSnapshot[tileIndex] = {
      tileIndex,
      founderCompanyId: prod.founderCompanyId,
      active: prod.active,
      servers: prod.servers,
      baseRentCents: prod.baseRentCents,
      effectiveRentCents: prod.active
        ? calculateEffectiveRentCents(prod.baseRentCents, prod.servers)
        : 0,
      priceCents: prod.priceCents,
      blockOwners,
    };
  }

  const positions: Record<CompanyId, number> = createCompanyRecord(
    (cid) => session.teams[cid].position
  );

  const cashAtStart: Record<CompanyId, number> = createCompanyRecord(
    (cid) => session.teams[cid].cashCents
  );

  return {
    sessionId: session.id,
    roundId,
    version: session.version,
    createdAt,
    rulesVersion: session.rules.version,
    positions,
    cashAtStart,
    bankCashAtStart: session.bankCashCents,
    products: productsSnapshot,
    eventDeckCursor: session.eventDeckCursor,
  };
}

export function startNextRound(
  session: GameSession,
  ctx: EngineActionContext
): ActionAck<{ roundId: number; phase: GamePhase }> {
  if (ctx.role !== 'ADMIN' && ctx.actorId !== 'SYSTEM') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo administración o el motor pueden abrir una ronda.',
    };
  }
  if (session.phase !== 'LOBBY' && session.phase !== 'ROUND_CLOSE') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_PHASE',
      error: `No se puede abrir ronda desde la fase ${session.phase}.`,
    };
  }

  const now = ctx.now ?? new Date();
  const createdAt = now.toISOString();
  const nextRoundId = session.currentRoundId + 1;

  if (nextRoundId === 1 && session.rules.frozenAtRound === null) {
    session.rules.frozenAtRound = 1;
  }

  // Activate the authoritative 1h30m global game countdown as soon as the match begins (Round 1)
  if (!session.gameStartedAt) {
    session.gameStartedAt = createdAt;
    session.gameDeadlineAt = new Date(
      now.getTime() + GAME_DURATION_SECONDS * 1000
    ).toISOString();
    session.gamePausedRemainingMs = null;
  }

  for (const cid of COMPANY_IDS) {
    session.teams[cid].hasCapitalMarketDiscountThisRound = false;
    session.teams[cid].landedTileThisRound = null;
    session.teams[cid].reservedCashCents = 0;
  }

  session.currentRoundId = nextRoundId;
  session.phase = 'ROUND_OPEN';
  session.version += 1;

  const snapshot = buildRoundSnapshot(session, nextRoundId, createdAt);
  const round: Round = {
    roundId: nextRoundId,
    sessionId: session.id,
    phase: 'ROLL',
    snapshot,
    rolls: createCompanyRecord<Roll | null>(() => null),
    settlementExecuted: false,
    settlementTransfers: [],
    innovationEventsTriggered: [],
    startedAt: createdAt,
    closedAt: null,
  };
  session.rounds[nextRoundId] = round;

  session.phase = 'ROLL';
  session.phaseStartedAt = createdAt;
  session.phaseDeadlineAt = new Date(
    now.getTime() + session.rules.rollPhaseSeconds * 1000
  ).toISOString();
  session.pausedRemainingMs = null;

  if (session.display.mode === 'LOBBY_QR' || session.display.mode === 'INTRO') {
    session.display.mode = 'BOARD_3D';
    session.display.updatedAt = createdAt;
  }

  calculateRanking(session);
  appendEvent(session, {
    type: 'round.started',
    title: `Ronda ${nextRoundId} Abierta`,
    titleEn: `Round ${nextRoundId} Open`,
    detail: `Snapshot v${snapshot.version} fijado. Ventana de lanzamiento (${session.rules.rollPhaseSeconds}s).`,
    detailEn: `Snapshot v${snapshot.version} locked. Dice roll window open (${session.rules.rollPhaseSeconds}s).`,
    actorId: ctx.actorId,
    createdAt,
  });

  session.updatedAt = createdAt;
  return {
    ok: true,
    requestId: ctx.requestId,
    data: { roundId: nextRoundId, phase: session.phase },
    sessionVersion: session.version,
  };
}

export function buildMovementTrajectory(fromPos: number, steps: number, boardSize = BOARD_SIZE): {
  toPosition: number;
  trajectory: number[];
  crossedStart: boolean;
} {
  const trajectory: number[] = [];
  let crossedStart = false;
  for (let s = 1; s <= steps; s++) {
    const pos = (fromPos + s) % boardSize;
    trajectory.push(pos);
    if (pos === 0 && fromPos + s >= boardSize) {
      crossedStart = true;
    }
  }
  const toPosition = (fromPos + steps) % boardSize;
  return { toPosition, trajectory, crossedStart };
}

export function submitTeamRoll(
  session: GameSession,
  companyId: CompanyId,
  ctx: EngineActionContext,
  autoRolled = false
): ActionAck<Roll> {
  if (!autoRolled) {
    const authErr = verifyTeamOperator(session, ctx, companyId);
    if (authErr) return authErr as ActionAck<Roll>;
  }

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'ROLL');
  if (phaseErr) return phaseErr as ActionAck<Roll>;

  const round = session.rounds[session.currentRoundId];
  if (!round) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'ROUND_NOT_FOUND',
      error: 'No hay una ronda activa.',
    };
  }

  const existingRoll = round.rolls[companyId];
  if (existingRoll) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'ALREADY_ROLLED',
      error: `${COMPANIES[companyId].name} ya registró su lanzamiento en la ronda ${round.roundId}.`,
      data: existingRoll,
      sessionVersion: session.version,
    };
  }

  const rng = ctx.rng ?? defaultCryptoDiceRng;
  const [die1, die2] = rng();
  if (
    !Number.isInteger(die1) ||
    !Number.isInteger(die2) ||
    die1 < 1 ||
    die1 > 6 ||
    die2 < 1 ||
    die2 > 6
  ) {
    throw new Error(`Invalid dice values generated: ${die1}, ${die2}`);
  }

  const total = die1 + die2;
  const fromPosition = round.snapshot.positions[companyId];
  const { toPosition, trajectory, crossedStart } = buildMovementTrajectory(
    fromPosition,
    total,
    session.tiles.length
  );

  const rolledAt = nowIso(ctx);
  const roll: Roll = {
    id: `roll_${session.id}_r${round.roundId}_${companyId}`,
    sessionId: session.id,
    roundId: round.roundId,
    companyId,
    die1,
    die2,
    total,
    autoRolled,
    fromPosition,
    toPosition,
    trajectory,
    crossedStart,
    rolledAt,
  };

  round.rolls[companyId] = roll;
  session.version += 1;
  session.updatedAt = rolledAt;

  appendEvent(session, {
    type: 'roll.confirmed',
    title: `${COMPANIES[companyId].name} lanzó dados`,
    titleEn: `${COMPANIES[companyId].name} rolled dice`,
    detail: autoRolled
      ? `Auto-lanzamiento registrado al cierre de ventana.`
      : `Lanzamiento confirmado y sellado en servidor.`,
    detailEn: autoRolled
      ? `Auto-roll recorded at window close.`
      : `Roll confirmed and sealed on server.`,
    actorId: companyId,
    createdAt: rolledAt,
  });

  const allRolled = COMPANY_IDS.every((cid) => round.rolls[cid] !== null);
  if (allRolled) {
    resolveMoveAndSettle(session, {
      ...ctx,
      role: 'ADMIN',
      actorId: 'SYSTEM',
    });
  }

  return {
    ok: true,
    requestId: ctx.requestId,
    data: roll,
    sessionVersion: session.version,
  };
}

function settleMandatoryObligation(
  session: GameSession,
  params: {
    roundId: number;
    phase: GamePhase;
    idempotencyKey: string;
    debtorId: CompanyId;
    beneficiaryId: ActorId;
    amountCents: number;
    kind:
      | 'PRODUCT_RENT'
      | 'FISCAL_AUDIT'
      | 'INNOVATION_EVENT'
      | 'LOAN_REPAYMENT'
      | 'BANK_INVOICE_PAYMENT'
      | 'BANK_INVOICE_PENALTY'
      | 'POLICE_FINE';
    receivableCategory: Receivable['category'];
    tileIndex: number;
    description: string;
    createdAt: string;
  }
): { paidCashCents: number; unpaidReceivableCents: number } {
  return settleMandatoryObligationWithMaxCash(session, {
    ...params,
    maxCashToUseCents: Math.max(0, session.teams[params.debtorId].cashCents),
  });
}

function settleMandatoryObligationWithMaxCash(
  session: GameSession,
  params: {
    roundId: number;
    phase: GamePhase;
    idempotencyKey: string;
    debtorId: CompanyId;
    beneficiaryId: ActorId;
    amountCents: number;
    maxCashToUseCents: number;
    kind:
      | 'PRODUCT_RENT'
      | 'FISCAL_AUDIT'
      | 'INNOVATION_EVENT'
      | 'LOAN_REPAYMENT'
      | 'BANK_INVOICE_PAYMENT'
      | 'BANK_INVOICE_PENALTY'
      | 'POLICE_FINE';
    receivableCategory: Receivable['category'];
    tileIndex: number;
    description: string;
    createdAt: string;
  }
): { paidCashCents: number; unpaidReceivableCents: number } {
  if (params.amountCents <= 0) {
    return { paidCashCents: 0, unpaidReceivableCents: 0 };
  }

  const existingEntry = session.journalEntries.find(
    (e) => e.idempotencyKey === params.idempotencyKey
  );
  if (existingEntry) {
    const cashCredited = existingEntry.lines
      .filter((l) => l.ownerId === params.debtorId && l.accountType === 'CASH')
      .reduce((s, l) => s + l.creditCents, 0);
    return {
      paidCashCents: cashCredited,
      unpaidReceivableCents: params.amountCents - cashCredited,
    };
  }

  const debtor = session.teams[params.debtorId];
  const availableCash = Math.min(Math.max(0, debtor.cashCents), params.maxCashToUseCents);
  const paidCashCents = Math.min(availableCash, params.amountCents);
  const unpaidReceivableCents = params.amountCents - paidCashCents;

  const lines: Omit<JournalLine, 'id' | 'entryId' | 'accountId'>[] = [];

  lines.push({
    ownerId: params.debtorId,
    accountType: 'EXPENSE',
    debitCents: params.amountCents,
    creditCents: 0,
    memo: params.description,
  });

  if (paidCashCents > 0) {
    lines.push({
      ownerId: params.debtorId,
      accountType: 'CASH',
      debitCents: 0,
      creditCents: paidCashCents,
      memo: `${params.description} (pago en efectivo)`,
    });
    lines.push({
      ownerId: params.beneficiaryId,
      accountType: 'CASH',
      debitCents: paidCashCents,
      creditCents: 0,
      memo: `${params.description} (cobro en efectivo)`,
    });
  }

  if (unpaidReceivableCents > 0) {
    lines.push({
      ownerId: params.debtorId,
      accountType: 'PAYABLE',
      debitCents: 0,
      creditCents: unpaidReceivableCents,
      memo: `${params.description} (obligación impaga / mora)`,
    });
    lines.push({
      ownerId: params.beneficiaryId,
      accountType: 'RECEIVABLE',
      debitCents: unpaidReceivableCents,
      creditCents: 0,
      memo: `${params.description} (cuenta por cobrar)`,
    });
  }

  lines.push({
    ownerId: params.beneficiaryId,
    accountType: 'REVENUE',
    debitCents: 0,
    creditCents: params.amountCents,
    memo: params.description,
  });

  postJournalEntry(session, {
    roundId: params.roundId,
    phase: params.phase,
    idempotencyKey: params.idempotencyKey,
    actorId: params.debtorId,
    kind:
      params.kind === 'PRODUCT_RENT'
        ? 'PRODUCT_RENT'
        : params.kind === 'FISCAL_AUDIT'
          ? 'FISCAL_AUDIT'
          : params.kind === 'INNOVATION_EVENT'
            ? 'INNOVATION_EVENT'
            : params.kind === 'POLICE_FINE'
              ? 'POLICE_FINE'
              : 'RECEIVABLE_CREATED',
    description: params.description,
    lines,
    createdAt: params.createdAt,
  });

  if (unpaidReceivableCents > 0) {
    const receivable: Receivable = {
      id: makeId('rec'),
      sessionId: session.id,
      roundCreated: params.roundId,
      debtorCompanyId: params.debtorId,
      beneficiaryId: params.beneficiaryId,
      category: params.receivableCategory,
      originalAmountCents: unpaidReceivableCents,
      remainingAmountCents: unpaidReceivableCents,
      status: 'OPEN',
      referenceKey: params.idempotencyKey,
      description: params.description,
      createdAt: params.createdAt,
      updatedAt: params.createdAt,
    };
    session.receivables.push(receivable);
    updateInDefaultFlags(session);
  }

  return { paidCashCents, unpaidReceivableCents };
}

export function resolveMoveAndSettle(
  session: GameSession,
  ctx: EngineActionContext
): ActionAck<Round> {
  const round = session.rounds[session.currentRoundId];
  if (!round) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'ROUND_NOT_FOUND',
      error: 'No existe ronda activa para liquidar.',
    };
  }

  if (round.settlementExecuted) {
    return {
      ok: true,
      requestId: ctx.requestId,
      data: round,
      sessionVersion: session.version,
    };
  }

  const now = ctx.now ?? new Date();
  const createdAt = now.toISOString();

  const rng = ctx.rng ?? defaultCryptoDiceRng;
  for (const cid of COMPANY_IDS) {
    if (!round.rolls[cid]) {
      const [die1, die2] = rng();
      const total = die1 + die2;
      const fromPosition = round.snapshot.positions[cid];
      const { toPosition, trajectory, crossedStart } = buildMovementTrajectory(
        fromPosition,
        total,
        session.tiles.length
      );
      round.rolls[cid] = {
        id: `roll_${session.id}_r${round.roundId}_${cid}`,
        sessionId: session.id,
        roundId: round.roundId,
        companyId: cid,
        die1,
        die2,
        total,
        autoRolled: true,
        fromPosition,
        toPosition,
        trajectory,
        crossedStart,
        rolledAt: createdAt,
      };
    }
  }

  session.phase = 'MOVE_SETTLE';
  round.phase = 'MOVE_SETTLE';
  session.phaseStartedAt = createdAt;
  session.phaseDeadlineAt = new Date(
    now.getTime() + session.rules.moveSettlePhaseSeconds * 1000
  ).toISOString();
  session.pausedRemainingMs = null;

  const transfers: SettlementTransfer[] = [];

  for (const cid of COMPANY_IDS) {
    const roll = round.rolls[cid]!;
    session.teams[cid].position = roll.toPosition;
    session.teams[cid].landedTileThisRound = roll.toPosition;

    if (roll.crossedStart && session.rules.lapBonusCents > 0) {
      const bonus = session.rules.lapBonusCents;
      const idempKey = `settle_r${round.roundId}_lap_${cid}`;
      postJournalEntry(session, {
        roundId: round.roundId,
        phase: 'MOVE_SETTLE',
        idempotencyKey: idempKey,
        actorId: 'BANK',
        kind: 'LAP_BONUS',
        description: `Beneficio anual START (+${formatMC(bonus)}) para ${COMPANIES[cid].name}`,
        createdAt,
        lines: [
          {
            ownerId: 'BANK',
            accountType: 'EXPENSE',
            debitCents: bonus,
            creditCents: 0,
            memo: `Pago beneficio anual a ${COMPANIES[cid].name}`,
          },
          {
            ownerId: 'BANK',
            accountType: 'CASH',
            debitCents: 0,
            creditCents: bonus,
            memo: `Salida beneficio anual a ${COMPANIES[cid].name}`,
          },
          {
            ownerId: cid,
            accountType: 'CASH',
            debitCents: bonus,
            creditCents: 0,
            memo: `Ingreso beneficio anual START`,
          },
          {
            ownerId: cid,
            accountType: 'REVENUE',
            debitCents: 0,
            creditCents: bonus,
            memo: `Beneficio anual START`,
          },
        ],
      });

      transfers.push({
        fromId: 'BANK',
        toId: cid,
        grossAmountCents: bonus,
        paidCashCents: bonus,
        unpaidReceivableCents: 0,
        kind: 'LAP_BONUS',
        tileIndex: 0,
        description: `${COMPANIES[cid].name} cruzó START y recibió +${formatMC(bonus)}`,
      });
    }
  }

  for (const cid of COMPANY_IDS) {
    const roll = round.rolls[cid]!;
    const destTile = session.tiles[roll.toPosition];
    const teamState = session.teams[cid];
    teamState.rollsWithoutOwnProduct = teamState.rollsWithoutOwnProduct ?? 0;

    // Track 3-roll product acquisition guarantee:
    // Resets to 0 if all 4 own products are already active or if the team landed on an own unactivated product.
    // Otherwise increments by 1; once >= 3, unlocks acquiring 1 available own product during INVEST.
    const hasRemainingInactiveOwn = Object.values(session.products).some(
      (p) => p.founderCompanyId === cid && !p.active
    );
    const landedProd = session.products[destTile.index];
    const landedOnOwnInactive =
      destTile.type === 'PRODUCT' &&
      Boolean(landedProd && landedProd.founderCompanyId === cid && !landedProd.active);

    if (!hasRemainingInactiveOwn || landedOnOwnInactive) {
      teamState.rollsWithoutOwnProduct = 0;
    } else {
      teamState.rollsWithoutOwnProduct += 1;
      if (teamState.rollsWithoutOwnProduct === PRODUCT_PITY_ROLL_THRESHOLD) {
        appendEvent(session, {
          type: 'product.pityUnlocked',
          title: `🎯 Garantía 3 Tiradas — ${COMPANIES[cid].name}`,
          detail: `${COMPANIES[cid].name} completó ${PRODUCT_PITY_ROLL_THRESHOLD} tiradas sin caer en un producto propio disponible y desbloqueó adquirir 1 de sus productos restantes en INVEST.`,
          actorId: cid,
          createdAt,
        });
      }
    }

    if (
      destTile.type === 'FISCAL_AUDIT' ||
      destTile.type === 'CAPITAL_MARKET' ||
      destTile.type === 'INNOVATION_RISK'
    ) {
      const cornerTheme: CornerDilemmaTheme =
        destTile.type === 'FISCAL_AUDIT'
          ? 'GOVERNMENT'
          : destTile.type === 'INNOVATION_RISK'
            ? 'MARKET'
            : 'BANK';
      if (!Array.isArray(session.bankInvoiceDilemmas)) {
        session.bankInvoiceDilemmas = [];
      }
      const existingDilemma = session.bankInvoiceDilemmas.find(
        (d) => d.roundId === round.roundId && d.companyId === cid
      );
      if (!existingDilemma) {
        const reasonableAmountCents = calculateReasonableBankInvoiceCents(session, cid);
        const template =
          cornerTheme === 'BANK'
            ? selectBankInvoiceScenario(session, cid, round.roundId)
            : selectCornerDilemmaScenario(session, cornerTheme, cid, round.roundId);
        const isGain = template.outcomeKind === 'GAIN';
        const unethicalGainCents = isGain
          ? calculateUnethicalGainCents(reasonableAmountCents)
          : undefined;
        const reducedGainCents = isGain
          ? calculateReducedGainCents(reasonableAmountCents)
          : undefined;
        const dilemma: BankInvoiceDilemma = {
          id: makeId(
            cornerTheme === 'GOVERNMENT'
              ? 'govdil'
              : cornerTheme === 'MARKET'
                ? 'mktdil'
                : 'bankdil'
          ),
          sessionId: session.id,
          roundId: round.roundId,
          companyId: cid,
          tileIndex: destTile.index,
          scenarioId: template.id,
          cornerTheme,
          outcomeKind: template.outcomeKind,
          invoiceTitle: template.invoiceTitle,
          prompt: template.prompt,
          ethicalOptionLabel: formatBankDilemmaEthicalLabel(template, reasonableAmountCents),
          unethicalOptionLabel: formatCornerDilemmaUnethicalLabel(template, unethicalGainCents),
          reasonableAmountCents,
          penaltyAmountCents: isGain ? 0 : reasonableAmountCents * 2,
          unethicalGainCents,
          reducedGainCents,
          decision: null,
          status: 'PENDING',
          paidAmountCents: 0,
          netDeltaCents: 0,
          outcomeMessage: null,
          outcomeMessageEn: null,
          createdAt,
          resolvedAt: null,
        };
        session.bankInvoiceDilemmas.push(dilemma);
        const cornerDisplayName =
          cornerTheme === 'GOVERNMENT'
            ? 'Gobierno'
            : cornerTheme === 'MARKET'
              ? 'Market'
              : 'Bank';
        const cornerDisplayNameEn =
          cornerTheme === 'GOVERNMENT'
            ? 'Government'
            : cornerTheme === 'MARKET'
              ? 'Market'
              : 'Bank';
        appendEvent(session, {
          type:
            cornerTheme === 'GOVERNMENT'
              ? 'corner.governmentCard'
              : cornerTheme === 'MARKET'
                ? 'corner.marketCard'
                : 'corner.bankInvoice',
          title: `${cornerDisplayName} — ${COMPANIES[cid].name}`,
          titleEn: `${cornerDisplayNameEn} — ${COMPANIES[cid].name}`,
          detail:
            cornerTheme === 'BANK'
              ? `${COMPANIES[cid].name} aterrizó en Bank (#${destTile.index}) y recibió una notificación de factura pendiente (${formatMC(reasonableAmountCents)}).`
              : `${COMPANIES[cid].name} aterrizó en ${cornerDisplayName} (#${destTile.index}) y recibió una carta de decisión: ${template.invoiceTitle}.`,
          detailEn:
            cornerTheme === 'BANK'
              ? `${COMPANIES[cid].name} landed on Bank (#${destTile.index}) and received an invoice notice (${formatMC(reasonableAmountCents, true, 'en')}).`
              : `${COMPANIES[cid].name} landed on ${cornerDisplayNameEn} (#${destTile.index}) and drew a decision card: ${template.invoiceTitleEn}.`,
          actorId: cid,
          createdAt,
        });
      }
    } else if (destTile.type === 'PRODUCT') {
      const snapProd = round.snapshot.products[destTile.index];
      if (
        snapProd &&
        snapProd.active &&
        snapProd.founderCompanyId !== cid &&
        snapProd.effectiveRentCents > 0 &&
        snapProd.blockOwners
      ) {
        const totalRentCents = snapProd.effectiveRentCents;
        const blockAmounts = splitIntoFourBlocksCents(totalRentCents);

        const shareholderGross: Record<CompanyId, number> = createCompanyRecord(() => 0);
        for (let b = 0; b < 4; b++) {
          const owner = snapProd.blockOwners[b];
          shareholderGross[owner] += blockAmounts[b];
        }

        // Calculate external rent owed (excluding self-owned blocks which net to 0 cash change)
        const externalTotalOwed = COMPANY_IDS.reduce(
          (sum, hId) => (hId === cid ? sum : sum + shareholderGross[hId]),
          0
        );
        const debtorAvailableCash = Math.max(0, session.teams[cid].cashCents);

        // Proportional deterministic cash allocation across external shareholders if cash < externalTotalOwed (Section 1.7)
        const allocatedCashByHolder: Record<CompanyId, number> = createCompanyRecord(() => 0);
        if (externalTotalOwed > 0) {
          if (debtorAvailableCash >= externalTotalOwed) {
            for (const hId of COMPANY_IDS) {
              if (hId !== cid) allocatedCashByHolder[hId] = shareholderGross[hId];
            }
          } else if (debtorAvailableCash > 0) {
            let assigned = 0;
            const externalHolders = COMPANY_IDS.filter(
              (hId) => hId !== cid && shareholderGross[hId] > 0
            );
            for (const hId of externalHolders) {
              const exactFloor = Math.floor(
                (debtorAvailableCash * shareholderGross[hId]) / externalTotalOwed
              );
              allocatedCashByHolder[hId] = exactFloor;
              assigned += exactFloor;
            }
            let remainder = debtorAvailableCash - assigned;
            for (const hId of externalHolders) {
              if (remainder <= 0) break;
              allocatedCashByHolder[hId] += 1;
              remainder -= 1;
            }
          }
        }

        for (const holderId of COMPANY_IDS) {
          const shareCents = shareholderGross[holderId];
          if (shareCents <= 0) continue;

          if (holderId === cid) {
            const desc = `Renta ${destTile.name} (25% autocartera sobre producto rival): ${COMPANIES[cid].name} liquida ${formatMC(shareCents)} bruto`;
            postJournalEntry(session, {
              roundId: round.roundId,
              phase: 'MOVE_SETTLE',
              idempotencyKey: `settle_r${round.roundId}_rent_${cid}_to_${holderId}_tile${destTile.index}`,
              actorId: cid,
              kind: 'PRODUCT_RENT',
              description: desc,
              createdAt,
              lines: [
                {
                  ownerId: cid,
                  accountType: 'EXPENSE',
                  debitCents: shareCents,
                  creditCents: 0,
                  memo: `${desc} (cargo bruto)`,
                },
                {
                  ownerId: cid,
                  accountType: 'REVENUE',
                  debitCents: 0,
                  creditCents: shareCents,
                  memo: `${desc} (dividendo bruto titular)`,
                },
              ],
            });
            session.teams[cid].cumulativeRentPaidCents += shareCents;
            session.teams[cid].cumulativeRentEarnedCents += shareCents;
            session.products[destTile.index].historicalRentCollectedCents += shareCents;

            transfers.push({
              fromId: cid,
              toId: holderId,
              grossAmountCents: shareCents,
              paidCashCents: shareCents,
              unpaidReceivableCents: 0,
              kind: 'PRODUCT_RENT',
              tileIndex: destTile.index,
              description: desc,
            });
          } else {
            const desc = `Renta ${destTile.name}: ${COMPANIES[cid].name} → ${COMPANIES[holderId].name} (${formatMC(shareCents)})`;
            const res = settleMandatoryObligationWithMaxCash(
              session,
              {
                roundId: round.roundId,
                phase: 'MOVE_SETTLE',
                idempotencyKey: `settle_r${round.roundId}_rent_${cid}_to_${holderId}_tile${destTile.index}`,
                debtorId: cid,
                beneficiaryId: holderId,
                amountCents: shareCents,
                maxCashToUseCents: allocatedCashByHolder[holderId],
                kind: 'PRODUCT_RENT',
                receivableCategory: 'PRODUCT_RENT',
                tileIndex: destTile.index,
                description: desc,
                createdAt,
              }
            );
            session.teams[cid].cumulativeRentPaidCents += shareCents;
            session.teams[holderId].cumulativeRentEarnedCents += shareCents;
            session.products[destTile.index].historicalRentCollectedCents += shareCents;

            transfers.push({
              fromId: cid,
              toId: holderId,
              grossAmountCents: shareCents,
              paidCashCents: res.paidCashCents,
              unpaidReceivableCents: res.unpaidReceivableCents,
              kind: 'PRODUCT_RENT',
              tileIndex: destTile.index,
              description: desc,
            });
          }
        }
      }
    }
  }

  round.settlementTransfers = transfers;
  round.settlementExecuted = true;
  session.version += 1;
  session.updatedAt = createdAt;

  calculateRanking(session);

  appendEvent(session, {
    type: 'movement.resolved',
    title: `Ronda ${round.roundId} — Movimiento y Liquidación`,
    titleEn: `Round ${round.roundId} — Move & Settlement`,
    detail: `Destinos resueltos simultáneamente sobre snapshot v${round.snapshot.version}. ${transfers.length} transferencias liquidadas.`,
    detailEn: `Destinations resolved simultaneously on snapshot v${round.snapshot.version}. ${transfers.length} transfers settled.`,
    actorId: 'SYSTEM',
    payload: {
      roundId: round.roundId,
      transfersCount: transfers.length,
    },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: round,
    sessionVersion: session.version,
  };
}

export function openInvestPhase(
  session: GameSession,
  ctx: EngineActionContext
): ActionAck<{ phase: GamePhase }> {
  if (session.phase !== 'MOVE_SETTLE') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_PHASE',
      error: `No se puede pasar a INVEST desde ${session.phase}.`,
    };
  }
  const now = ctx.now ?? new Date();
  const createdAt = now.toISOString();

  session.phase = 'INVEST';
  const round = session.rounds[session.currentRoundId];
  if (round) {
    round.phase = 'INVEST';
  }
  session.phaseStartedAt = createdAt;
  session.phaseDeadlineAt = new Date(
    now.getTime() + session.rules.investPhaseSeconds * 1000
  ).toISOString();
  session.pausedRemainingMs = null;
  session.version += 1;
  session.updatedAt = createdAt;

  appendEvent(session, {
    type: 'round.phaseChanged',
    title: `Ronda ${session.currentRoundId} — Fase de Inversión`,
    titleEn: `Round ${session.currentRoundId} — Investment Phase`,
    detail: `Abierta ventana de ${session.rules.investPhaseSeconds}s para activar productos, comprar servidores, negociar bloques del 25% y banca.`,
    detailEn: `${session.rules.investPhaseSeconds}s window open to activate products, buy servers, trade 25% shares, and use the bank.`,
    actorId: ctx.actorId,
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: { phase: 'INVEST' },
    sessionVersion: session.version,
  };
}

export function purchaseOwnProduct(
  session: GameSession,
  params: { companyId: CompanyId; tileIndex: number },
  ctx: EngineActionContext
): ActionAck<Product> {
  const authErr = verifyTeamOperator(session, ctx, params.companyId);
  if (authErr) return authErr as ActionAck<Product>;

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<Product>;

  const team = session.teams[params.companyId];
  if (team.inDefault) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'TEAM_IN_DEFAULT',
      error: 'Tu empresa tiene obligaciones en mora. Liquida tu deuda antes de hacer compras voluntarias.',
    };
  }

  const product = session.products[params.tileIndex];
  if (!product) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_A_PRODUCT',
      error: 'La casilla seleccionada no es un producto.',
    };
  }
  if (product.founderCompanyId !== params.companyId) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_OWN_PRODUCT',
      error: 'Solo la empresa fundadora puede activar sus propios productos.',
    };
  }
  if (product.active) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'ALREADY_ACTIVE',
      error: 'Este producto ya está activo.',
    };
  }
  const pityUnlocked = (team.rollsWithoutOwnProduct ?? 0) >= PRODUCT_PITY_ROLL_THRESHOLD;
  if (team.position !== params.tileIndex && !pityUnlocked) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'MUST_LAND_ON_TILE',
      error: `Solo puedes activar un producto propio cuando tu ficha aterriza en esa casilla (o al completar ${PRODUCT_PITY_ROLL_THRESHOLD} tiradas sin caer en uno propio).`,
    };
  }

  const availableCash = team.cashCents - team.reservedCashCents;
  if (availableCash < product.priceCents) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INSUFFICIENT_FUNDS',
      error: `Fondos disponibles insuficientes (${formatMC(availableCash)} < ${formatMC(product.priceCents)}).`,
    };
  }

  const createdAt = nowIso(ctx);
  const nextRound = session.currentRoundId + 1;

  postJournalEntry(session, {
    roundId: session.currentRoundId,
    phase: 'INVEST',
    idempotencyKey: `prod_buy_${session.id}_r${session.currentRoundId}_tile${params.tileIndex}`,
    actorId: params.companyId,
    kind: 'PRODUCT_PURCHASE',
    description: `${COMPANIES[params.companyId].name} activa producto ${product.name} por ${formatMC(product.priceCents)} (efectivo en Ronda ${nextRound})`,
    createdAt,
    lines: [
      {
        ownerId: params.companyId,
        accountType: 'CASH',
        debitCents: 0,
        creditCents: product.priceCents,
        memo: `Activación de producto ${product.name}`,
      },
      {
        ownerId: params.companyId,
        accountType: 'EXPENSE',
        debitCents: product.priceCents,
        creditCents: 0,
        memo: `Inversión en activo ${product.name}`,
      },
      {
        ownerId: 'BANK',
        accountType: 'CASH',
        debitCents: product.priceCents,
        creditCents: 0,
        memo: `Venta de licencia producto ${product.name}`,
      },
      {
        ownerId: 'BANK',
        accountType: 'REVENUE',
        debitCents: 0,
        creditCents: product.priceCents,
        memo: `Ingreso venta producto ${product.name}`,
      },
    ],
  });

  product.active = true;
  product.activatedAtRound = session.currentRoundId;
  team.rollsWithoutOwnProduct = 0;
  const quarterCost = splitIntoFourBlocksCents(product.priceCents);
  product.blocks = ([0, 1, 2, 3] as const).map((idx) => ({
    id: `blk_${session.id}_t${params.tileIndex}_b${idx}`,
    sessionId: session.id,
    tileIndex: params.tileIndex,
    blockIndex: idx,
    ownerCompanyId: params.companyId,
    effectiveFromRound: nextRound,
    acquiredPriceCents: quarterCost[idx],
    transferType: 'FOUNDER_INITIAL',
    updatedAt: createdAt,
  }));

  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendEvent(session, {
    type: 'product.purchased',
    title: `${product.name} Activado`,
    detail: `${COMPANIES[params.companyId].name} adquirió ${product.name} por ${formatMC(product.priceCents)} (4 bloques del 25% creados, renta efectiva Ronda ${nextRound}).`,
    actorId: params.companyId,
    payload: { tileIndex: params.tileIndex, effectiveFromRound: nextRound },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: product,
    sessionVersion: session.version,
  };
}

function toPublicServerQuiz(
  ch: ServerQuizChallenge,
  lang: AppLanguage = 'es'
): PublicServerQuizChallenge {
  return localizeQuizChallenge(
    {
      id: ch.id,
      sessionId: ch.sessionId,
      roundId: ch.roundId,
      tileIndex: ch.tileIndex,
      productName: ch.productName,
      companyId: ch.companyId,
      questionId: ch.questionId,
      question: ch.question,
      options: ch.options,
      selectedOptionIndex: ch.selectedOptionIndex,
      status: ch.status,
      codeUsed: ch.codeUsed,
      explanation: ch.status === 'PENDING' ? undefined : ch.explanation,
      createdAt: ch.createdAt,
      answeredAt: ch.answeredAt,
    },
    lang
  );
}

/**
 * Initiates a server-authoritative multiple-choice trivia challenge to acquire/activate
 * a founder's own landed product tile (0 MC cash cost upon answering correctly).
 * Never reveals the correct answer index to the client.
 */
export function startProductQuizChallenge(
  session: GameSession,
  params: { companyId: CompanyId; tileIndex: number },
  ctx: EngineActionContext
): ActionAck<PublicServerQuizChallenge> {
  const authErr = verifyTeamOperator(session, ctx, params.companyId);
  if (authErr) return authErr as ActionAck<PublicServerQuizChallenge>;

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<PublicServerQuizChallenge>;

  const team = session.teams[params.companyId];
  if (team.inDefault) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'TEAM_IN_DEFAULT',
      error: 'Tu empresa está en mora. Liquida tus obligaciones pendientes antes de adquirir casillas.',
    };
  }

  const product = session.products[params.tileIndex];
  if (!product) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_A_PRODUCT',
      error: 'La casilla seleccionada no es un producto.',
    };
  }
  if (product.founderCompanyId !== params.companyId) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_OWN_PRODUCT',
      error: 'Solo la empresa fundadora puede adquirir sus propios productos.',
    };
  }
  if (product.active) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'ALREADY_ACTIVE',
      error: 'Este producto ya está activo.',
    };
  }
  const landedOnTarget = team.position === params.tileIndex;
  const pityUnlocked = (team.rollsWithoutOwnProduct ?? 0) >= PRODUCT_PITY_ROLL_THRESHOLD;
  if (!landedOnTarget && !pityUnlocked) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'MUST_LAND_ON_TILE',
      error: `Solo puedes adquirir un producto propio al aterrizar en su casilla o tras ${PRODUCT_PITY_ROLL_THRESHOLD} tiradas sin caer en uno disponible (${team.rollsWithoutOwnProduct ?? 0}/${PRODUCT_PITY_ROLL_THRESHOLD}).`,
    };
  }

  session.serverQuizChallenges ??= [];

  // If this product was already won by answering correctly and is awaiting its 3-char physical code, resume directly!
  const existingAwaitingCode = session.serverQuizChallenges.find(
    (q) =>
      q.tileIndex === params.tileIndex &&
      q.companyId === params.companyId &&
      q.status === 'WON_AWAITING_CODE'
  );
  if (existingAwaitingCode) {
    return {
      ok: true,
      requestId: ctx.requestId,
      data: toPublicServerQuiz(existingAwaitingCode, session.rules.language),
      sessionVersion: session.version,
    };
  }

  // Resume existing PENDING challenge on this product so refreshing never fishes for a different question
  const existingPending = session.serverQuizChallenges.find(
    (q) =>
      q.roundId === session.currentRoundId &&
      q.tileIndex === params.tileIndex &&
      q.companyId === params.companyId &&
      q.status === 'PENDING'
  );
  if (existingPending) {
    return {
      ok: true,
      requestId: ctx.requestId,
      data: toPublicServerQuiz(existingPending, session.rules.language),
      sessionVersion: session.version,
    };
  }

  // Prevent starting a 2nd remote pity challenge while another challenge is still pending or awaiting code
  if (!landedOnTarget) {
    const otherOpen = session.serverQuizChallenges.find(
      (q) =>
        q.companyId === params.companyId &&
        ((q.roundId === session.currentRoundId && q.status === 'PENDING') ||
          q.status === 'WON_AWAITING_CODE')
    );
    if (otherOpen) {
      return {
        ok: true,
        requestId: ctx.requestId,
        data: toPublicServerQuiz(otherOpen, session.rules.language),
        sessionVersion: session.version,
      };
    }

    // Only 1 remote pity attempt per round so failing one product cannot spam all remaining products in the same round
    const failedRemoteThisRound = session.serverQuizChallenges.find(
      (q) =>
        q.roundId === session.currentRoundId &&
        q.companyId === params.companyId &&
        q.status === 'FAILED' &&
        q.tileIndex !== team.position
    );
    if (failedRemoteThisRound) {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'QUIZ_FAILED_THIS_ROUND',
        error:
          'Ya usaste tu intento de garantía de 3 tiradas en esta ronda y fallaste. Podrás intentarlo de nuevo en la siguiente ronda.',
      };
    }
  }

  // If the team already failed on this tile in the current round, lock until next round
  const failedThisRound = session.serverQuizChallenges.find(
    (q) =>
      q.roundId === session.currentRoundId &&
      q.tileIndex === params.tileIndex &&
      q.companyId === params.companyId &&
      q.status === 'FAILED'
  );
  if (failedThisRound) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'QUIZ_FAILED_THIS_ROUND',
      error: `Ya fallaste la pregunta de ${product.name} en esta ronda. Podrás intentarlo cuando vuelvas a caer en otra ronda.`,
    };
  }

  const usedIds = new Set(
    session.serverQuizChallenges
      .filter((q) => q.tileIndex === params.tileIndex && q.companyId === params.companyId)
      .map((q) => q.questionId)
  );
  const picked = selectServerQuizQuestion(
    product.name,
    params.companyId,
    usedIds,
    session.serverQuizChallenges.length
  );

  const createdAt = nowIso(ctx);
  const challenge: ServerQuizChallenge = {
    id: makeId('qz'),
    sessionId: session.id,
    roundId: session.currentRoundId,
    tileIndex: params.tileIndex,
    productName: product.name,
    companyId: params.companyId,
    questionId: picked.id,
    question: picked.question,
    options: [...picked.options] as [string, string, string, string],
    correctOptionIndex: picked.correctOptionIndex,
    explanation: picked.explanation,
    selectedOptionIndex: null,
    status: 'PENDING',
    createdAt,
    answeredAt: null,
  };

  session.serverQuizChallenges.push(challenge);
  session.version += 1;
  session.updatedAt = createdAt;

  return {
    ok: true,
    requestId: ctx.requestId,
    data: toPublicServerQuiz(challenge, session.rules.language),
    sessionVersion: session.version,
  };
}

/**
 * Evaluates a team's selected answer to acquire their own landed product tile.
 * Correct answer -> activates the product at 0 MC cash cost (4x25% founder blocks, effective R+1).
 * Wrong answer -> product stays inactive and retries on that tile are locked for the current round.
 */
export function submitProductQuizAnswer(
  session: GameSession,
  params: { companyId: CompanyId; challengeId: string; selectedOptionIndex: number },
  ctx: EngineActionContext
): ActionAck<{
  correct: boolean;
  challenge: PublicServerQuizChallenge;
  product?: Product;
}> {
  const authErr = verifyTeamOperator(session, ctx, params.companyId);
  if (authErr) {
    return authErr as ActionAck<{
      correct: boolean;
      challenge: PublicServerQuizChallenge;
      product?: Product;
    }>;
  }

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) {
    return phaseErr as ActionAck<{
      correct: boolean;
      challenge: PublicServerQuizChallenge;
      product?: Product;
    }>;
  }

  session.serverQuizChallenges ??= [];
  const challenge = session.serverQuizChallenges.find(
    (q) => q.id === params.challengeId && q.companyId === params.companyId
  );
  if (!challenge) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'QUIZ_NOT_FOUND',
      error: 'Pregunta de adquisición de casilla no encontrada.',
    };
  }
  if (challenge.status !== 'PENDING') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'QUIZ_ALREADY_ANSWERED',
      error: 'Esta pregunta ya fue respondida.',
    };
  }
  if (challenge.roundId !== session.currentRoundId) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'QUIZ_EXPIRED',
      error: 'Esta pregunta pertenece a una ronda anterior.',
    };
  }

  const product = session.products[challenge.tileIndex];
  if (!product) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_A_PRODUCT',
      error: 'La casilla seleccionada no es un producto.',
    };
  }
  if (product.active) {
    challenge.status = 'FAILED';
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'ALREADY_ACTIVE',
      error: 'Este producto ya se encuentra activo.',
    };
  }

  const createdAt = nowIso(ctx);
  challenge.selectedOptionIndex = params.selectedOptionIndex;
  challenge.answeredAt = createdAt;

  const isCorrect = params.selectedOptionIndex === challenge.correctOptionIndex;

  if (!isCorrect) {
    challenge.status = 'FAILED';
    session.version += 1;
    session.updatedAt = createdAt;

    appendEvent(session, {
      type: 'product.quiz.failed',
      title: `Adquisición Fallida — ${product.name}`,
      titleEn: `Acquisition Failed — ${product.name}`,
      detail: `${COMPANIES[params.companyId].name} falló la pregunta sobre ${product.name} y no adquirió la casilla en esta ronda.`,
      detailEn: `${COMPANIES[params.companyId].name} missed the trivia question for ${product.name} and did not acquire the tile this round.`,
      actorId: params.companyId,
      payload: { tileIndex: challenge.tileIndex, challengeId: challenge.id },
      createdAt,
    });

    return {
      ok: true,
      requestId: ctx.requestId,
      data: {
        correct: false,
        challenge: toPublicServerQuiz(challenge, session.rules.language),
      },
      sessionVersion: session.version,
    };
  }

  challenge.status = 'WON_AWAITING_CODE';
  // Reset 3-roll product guarantee counter upon winning the question so only 1 product unlocks per 3 drought rolls
  session.teams[params.companyId].rollsWithoutOwnProduct = 0;

  session.version += 1;
  session.updatedAt = createdAt;

  appendEvent(session, {
    type: 'product.quiz.wonAwaitingCode',
    title: `🧠 ${product.name} Aprobado — Pendiente Código`,
    titleEn: `🧠 ${product.name} Passed — Code Required`,
    detail: `${COMPANIES[params.companyId].name} respondió correctamente por ${product.name}. Ingresa un código físico de 3 caracteres para activarlo (0 MC).`,
    detailEn: `${COMPANIES[params.companyId].name} answered correctly for ${product.name}. Enter a 3-character physical code to activate it (0 MC).`,
    actorId: params.companyId,
    payload: {
      tileIndex: challenge.tileIndex,
      challengeId: challenge.id,
      awaitingCode: true,
    },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: {
      correct: true,
      challenge: toPublicServerQuiz(challenge, session.rules.language),
    },
    sessionVersion: session.version,
  };
}

/**
 * Step 2 of product acquisition: activates a product whose multiple-choice question was
 * already answered correctly (`WON_AWAITING_CODE`) by validating a single-use 3-character
 * physical activation code (uppercase letters & digits from the 48-code master list, 0 MC cost).
 */
export function activateWonProductWithCode(
  session: GameSession,
  params: { companyId: CompanyId; challengeId: string; code: string },
  ctx: EngineActionContext
): ActionAck<{
  challenge: PublicServerQuizChallenge;
  product: Product;
}> {
  const authErr = verifyTeamOperator(session, ctx, params.companyId);
  if (authErr) {
    return authErr as ActionAck<{
      challenge: PublicServerQuizChallenge;
      product: Product;
    }>;
  }

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) {
    return phaseErr as ActionAck<{
      challenge: PublicServerQuizChallenge;
      product: Product;
    }>;
  }

  const team = session.teams[params.companyId];
  if (team.inDefault) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'TEAM_IN_DEFAULT',
      error: 'Tu empresa está en mora. Liquida tus obligaciones pendientes antes de activar productos.',
    };
  }

  session.serverQuizChallenges ??= [];
  session.usedProductCodes ??= [];

  const challenge = session.serverQuizChallenges.find(
    (q) => q.id === params.challengeId && q.companyId === params.companyId
  );
  if (!challenge) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'QUIZ_NOT_FOUND',
      error: 'No se encontró el producto aprobado pendiente de código.',
    };
  }
  if (challenge.status !== 'WON_AWAITING_CODE') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'CODE_NOT_AWAITED',
      error:
        challenge.status === 'WON'
          ? 'Este producto ya fue activado con su código.'
          : 'Primero debes responder correctamente la pregunta de este producto.',
    };
  }

  const product = session.products[challenge.tileIndex];
  if (!product) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_A_PRODUCT',
      error: 'La casilla seleccionada no es un producto.',
    };
  }
  if (product.active) {
    challenge.status = 'WON';
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'ALREADY_ACTIVE',
      error: 'Este producto ya se encuentra activo.',
    };
  }

  const normalizedCode = normalizeProductActivationCode(params.code ?? '');
  if (normalizedCode.length !== 3 || !PRODUCT_ACTIVATION_CODE_SET.has(normalizedCode)) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_PRODUCT_CODE',
      error:
        'Código de producto inválido. Ingresa un código físico oficial de 3 caracteres (letras mayúsculas y números).',
    };
  }
  if (session.usedProductCodes.includes(normalizedCode)) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'PRODUCT_CODE_ALREADY_USED',
      error: `El código ${normalizedCode} ya fue canjeado anteriormente en esta partida.`,
    };
  }

  const createdAt = nowIso(ctx);
  const nextRound = session.currentRoundId + 1;

  session.usedProductCodes.push(normalizedCode);
  challenge.codeUsed = normalizedCode;
  challenge.status = 'WON';

  product.active = true;
  product.activatedAtRound = session.currentRoundId;
  team.rollsWithoutOwnProduct = 0;

  const quarterCost = splitIntoFourBlocksCents(product.priceCents);
  product.blocks = ([0, 1, 2, 3] as const).map((idx) => ({
    id: `blk_${session.id}_t${challenge.tileIndex}_b${idx}`,
    sessionId: session.id,
    tileIndex: challenge.tileIndex,
    blockIndex: idx,
    ownerCompanyId: params.companyId,
    effectiveFromRound: nextRound,
    acquiredPriceCents: quarterCost[idx],
    transferType: 'FOUNDER_INITIAL',
    updatedAt: createdAt,
  }));

  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendEvent(session, {
    type: 'product.purchased',
    title: `🔑 ${product.name} Activado`,
    detail: `${COMPANIES[params.companyId].name} activó ${product.name} con código ${normalizedCode} (0 MC, 4 bloques del 25%, renta efectiva Ronda ${nextRound}).`,
    actorId: params.companyId,
    payload: {
      tileIndex: challenge.tileIndex,
      effectiveFromRound: nextRound,
      codeUsed: normalizedCode,
      acquiredByQuiz: true,
    },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: {
      challenge: toPublicServerQuiz(challenge, session.rules.language),
      product,
    },
    sessionVersion: session.version,
  };
}

function toPublicBankDilemma(
  d: BankInvoiceDilemma,
  lang: AppLanguage = 'es',
  maskPoliceDetection = false
): PublicBankInvoiceDilemma {
  const { penaltyAmountCents: _hiddenPenalty, reducedGainCents: _hiddenReduced, ...rawPub } = d;
  const pub: PublicBankInvoiceDilemma =
    maskPoliceDetection && rawPub.status === 'EVADED_CAUGHT'
      ? { ...rawPub, status: 'EVADED_SUCCESS' }
      : rawPub;
  if (lang !== 'en') return pub;
  const tpl = findCornerDilemmaTemplate(d.scenarioId, d.invoiceTitle);
  if (!tpl) {
    return {
      ...pub,
      outcomeMessage: d.outcomeMessageEn ?? d.outcomeMessage,
    };
  }
  return {
    ...pub,
    invoiceTitle: tpl.invoiceTitleEn,
    prompt: tpl.promptEn,
    ethicalOptionLabel: formatBankDilemmaEthicalLabel(tpl, d.reasonableAmountCents, 'en'),
    unethicalOptionLabel: formatCornerDilemmaUnethicalLabel(tpl, d.unethicalGainCents, 'en'),
    outcomeMessage: d.outcomeMessageEn ?? d.outcomeMessage,
  };
}

/**
 * Resolves a pending corner ethics card dilemma (BANK, GOVERNMENT, or MARKET):
 * - PAY cards:
 *    - PAY_ETHICAL: pays the fair baseline amount cleanly to BANK
 *    - EVADE_UNETHICAL: pays 0 MC (NO automatic engine penalty/deduction); hidden 20% probability notifies Police to decide whether & how much to fine
 * - GAIN cards:
 *    - PAY_ETHICAL: receives guaranteed fair gain from BANK
 *    - EVADE_UNETHICAL: receives full boosted gain (NO automatic engine discount); hidden 20% probability notifies Police to decide whether & how much to fine
 */
export function resolveBankInvoiceDilemma(
  session: GameSession,
  params: {
    companyId: CompanyId;
    dilemmaId: string;
    decision: BankInvoiceDecision;
  },
  ctx: EngineActionContext,
  autoResolved = false
): ActionAck<{
  dilemma: PublicBankInvoiceDilemma;
  caught: boolean;
  paidCashCents: number;
  unpaidReceivableCents: number;
  creditedCashCents: number;
}> {
  if (!autoResolved) {
    const authErr = verifyTeamOperator(session, ctx, params.companyId);
    if (authErr) {
      return authErr as ActionAck<{
        dilemma: PublicBankInvoiceDilemma;
        caught: boolean;
        paidCashCents: number;
        unpaidReceivableCents: number;
        creditedCashCents: number;
      }>;
    }

    if (session.paused) {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'SESSION_PAUSED',
        error: 'La sesión está en pausa.',
      };
    }

    if (session.phase !== 'MOVE_SETTLE' && session.phase !== 'INVEST') {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'INVALID_PHASE',
        error: `No se puede resolver la carta de decisión en la fase ${session.phase}.`,
      };
    }
  }

  if (!Array.isArray(session.bankInvoiceDilemmas)) {
    session.bankInvoiceDilemmas = [];
  }

  const dilemma = session.bankInvoiceDilemmas.find(
    (d) => d.id === params.dilemmaId && d.companyId === params.companyId
  );
  if (!dilemma) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'DILEMMA_NOT_FOUND',
      error: 'No se encontró la carta de decisión pendiente para esta corporación.',
    };
  }

  if (dilemma.status !== 'PENDING') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'ALREADY_RESOLVED',
      error: tEng(
        session,
        'Esta carta de decisión ya fue resuelta.',
        'This decision card has already been resolved.'
      ),
      data: {
        dilemma: toPublicBankDilemma(dilemma, session.rules.language),
        caught: dilemma.status === 'EVADED_CAUGHT',
        paidCashCents: dilemma.paidAmountCents,
        unpaidReceivableCents: 0,
        creditedCashCents: Math.max(0, dilemma.netDeltaCents ?? 0),
      },
      sessionVersion: session.version,
    };
  }

  const createdAt = nowIso(ctx);
  const cornerTheme: CornerDilemmaTheme = dilemma.cornerTheme ?? 'BANK';
  const outcomeKind = dilemma.outcomeKind ?? 'PAY';
  const cornerLabel =
    cornerTheme === 'GOVERNMENT'
      ? 'Gobierno'
      : cornerTheme === 'MARKET'
        ? 'Market'
        : 'Bank';
  const cornerLabelEn =
    cornerTheme === 'GOVERNMENT'
      ? 'Government'
      : cornerTheme === 'MARKET'
        ? 'Market'
        : 'Bank';
  const tplMatch = findCornerDilemmaTemplate(dilemma.scenarioId, dilemma.invoiceTitle);
  const dilemmaTitleEn = tplMatch?.invoiceTitleEn ?? dilemma.invoiceTitle;
  const cornerIcon =
    cornerTheme === 'GOVERNMENT' ? '🏛️' : cornerTheme === 'MARKET' ? '📈' : '🏦';

  dilemma.decision = params.decision;
  dilemma.resolvedAt = createdAt;

  let caught = false;
  let paidCashCents = 0;
  let unpaidReceivableCents = 0;
  let creditedCashCents = 0;

  const creditCompanyFromBank = (amountCents: number, idempKey: string, desc: string) => {
    if (amountCents <= 0) return;
    postJournalEntry(session, {
      roundId: dilemma.roundId,
      phase: session.phase,
      idempotencyKey: idempKey,
      actorId: 'BANK',
      kind: 'CORNER_CARD_GAIN',
      description: desc,
      createdAt,
      lines: [
        {
          ownerId: 'BANK',
          accountType: 'EXPENSE',
          debitCents: amountCents,
          creditCents: 0,
          memo: desc,
        },
        {
          ownerId: 'BANK',
          accountType: 'CASH',
          debitCents: 0,
          creditCents: amountCents,
          memo: desc,
        },
        {
          ownerId: params.companyId,
          accountType: 'CASH',
          debitCents: amountCents,
          creditCents: 0,
          memo: desc,
        },
        {
          ownerId: params.companyId,
          accountType: 'REVENUE',
          debitCents: 0,
          creditCents: amountCents,
          memo: desc,
        },
      ],
    });
  };

  if (outcomeKind === 'GAIN') {
    if (params.decision === 'PAY_ETHICAL') {
      const gain = dilemma.reasonableAmountCents;
      const desc = `${cornerLabel} (${dilemma.invoiceTitle}): ${COMPANIES[params.companyId].name} actuó éticamente y ganó +${formatMC(gain)}`;
      creditCompanyFromBank(gain, `corner_gain_eth_${dilemma.id}`, desc);
      creditedCashCents = gain;
      dilemma.status = 'PAID_ETHICAL';
      dilemma.paidAmountCents = 0;
      dilemma.netDeltaCents = gain;
      dilemma.outcomeMessage = `Decisión ética en ${cornerLabel}: aseguraste una ganancia limpia de +${formatMC(gain)} sin riesgos.`;
      dilemma.outcomeMessageEn = `Ethical decision at ${cornerLabelEn}: you locked in a clean gain of +${formatMC(gain, true, 'en')} with zero risk.`;

      appendEvent(session, {
        type: 'corner.dilemma.gainEthical',
        title: `${cornerIcon} Ganancia Ética (${cornerLabel}) — ${COMPANIES[params.companyId].name}`,
        titleEn: `${cornerIcon} Ethical Gain (${cornerLabelEn}) — ${COMPANIES[params.companyId].name}`,
        detail: `${COMPANIES[params.companyId].name} eligió la vía ética en ${cornerLabel} (${dilemma.invoiceTitle}) y ganó +${formatMC(gain)}.`,
        detailEn: `${COMPANIES[params.companyId].name} chose the ethical option at ${cornerLabelEn} (${dilemmaTitleEn}) and earned +${formatMC(gain, true, 'en')}.`,
        actorId: params.companyId,
        createdAt,
      });
    } else {
      // Hidden 20% probability of alerting Police; NO automatic discount/deduction by the engine!
      // The Police decides whether to fine the company and defines the MC amount.
      const auditRoll = (ctx.bankAuditRng ?? defaultCryptoUnitRng)();
      caught = auditRoll < BANK_EVASION_DETECTION_PROBABILITY;
      const targetUnethicalGain =
        dilemma.unethicalGainCents ?? calculateUnethicalGainCents(dilemma.reasonableAmountCents);

      const desc = `${cornerLabel} (${dilemma.invoiceTitle}): ${COMPANIES[params.companyId].name} obtuvo ganancia ampliada de +${formatMC(targetUnethicalGain)}`;
      creditCompanyFromBank(targetUnethicalGain, `corner_gain_uneth_${dilemma.id}`, desc);
      creditedCashCents = targetUnethicalGain;
      dilemma.status = caught ? 'EVADED_CAUGHT' : 'EVADED_SUCCESS';
      dilemma.paidAmountCents = 0;
      dilemma.netDeltaCents = targetUnethicalGain;
      dilemma.outcomeMessage = `Operación registrada en ${cornerLabel}. Obtuviste una ganancia ampliada de +${formatMC(targetUnethicalGain)}.`;
      dilemma.outcomeMessageEn = `Operation recorded at ${cornerLabelEn}. You earned a boosted gain of +${formatMC(targetUnethicalGain, true, 'en')}.`;

      if (caught) {
        appendEvent(session, {
          type: 'corner.dilemma.gainUnethical',
          title: `🚨 Maniobra Detectada (${cornerLabel}) — ${COMPANIES[params.companyId].name}`,
          titleEn: `🚨 Unethical Move Flagged (${cornerLabelEn}) — ${COMPANIES[params.companyId].name}`,
          detail: `${COMPANIES[params.companyId].name} realizó una maniobra no ética en ${cornerLabel} (+${formatMC(targetUnethicalGain)} sin descuento automático); alerta enviada a Policía.`,
          detailEn: `${COMPANIES[params.companyId].name} used an unethical shortcut at ${cornerLabelEn} (+${formatMC(targetUnethicalGain, true, 'en')} with no automatic deduction); alert sent to Police.`,
          actorId: params.companyId,
          public: false,
          createdAt,
        });

        session.policeAlerts ??= [];
        session.policeAlerts.push({
          id: makeId('pol'),
          sessionId: session.id,
          roundId: dilemma.roundId,
          companyId: params.companyId,
          kind: 'UNETHICAL_CAUGHT',
          sourceCorner: cornerTheme,
          tileIndex: dilemma.tileIndex,
          title: `🚨 Acción Poco Ética Detectada (${cornerLabel})`,
          titleEn: `🚨 Unethical Action Detected (${cornerLabelEn})`,
          detail: `${COMPANIES[params.companyId].name} eligió la opción no ética en ${cornerLabel} ("${dilemma.invoiceTitle}") y cobró +${formatMC(targetUnethicalGain)} sin descuento automático. Decide si multarla y el monto.`,
          detailEn: `${COMPANIES[params.companyId].name} chose the unethical option at ${cornerLabelEn} ("${dilemmaTitleEn}") and collected +${formatMC(targetUnethicalGain, true, 'en')} with no automatic deduction. Decide whether to fine them and set the amount.`,
          status: 'OPEN',
          finedAmountCents: null,
          paidCashCents: 0,
          unpaidReceivableCents: 0,
          fineReason: null,
          finedAtRound: null,
          finedAt: null,
          dismissedAt: null,
          createdAt,
        });
      } else {
        appendEvent(session, {
          type: 'corner.dilemma.gainUnethical',
          title: `${cornerIcon} Ganancia Ampliada (${cornerLabel}) — ${COMPANIES[params.companyId].name}`,
          titleEn: `${cornerIcon} Boosted Gain (${cornerLabelEn}) — ${COMPANIES[params.companyId].name}`,
          detail: `${COMPANIES[params.companyId].name} ganó +${formatMC(targetUnethicalGain)} mediante opción no ética en ${cornerLabel} sin ser detectada.`,
          detailEn: `${COMPANIES[params.companyId].name} earned +${formatMC(targetUnethicalGain, true, 'en')} via an unethical shortcut at ${cornerLabelEn} undetected.`,
          actorId: params.companyId,
          public: false,
          createdAt,
        });
      }
    }
  } else if (params.decision === 'PAY_ETHICAL') {
    const amount = dilemma.reasonableAmountCents;
    const desc = `${cornerLabel} (${dilemma.invoiceTitle}): ${COMPANIES[params.companyId].name} pagó de forma ética ${formatMC(amount)}`;
    const settled = settleMandatoryObligation(session, {
      roundId: dilemma.roundId,
      phase: session.phase,
      idempotencyKey: `bank_dilemma_pay_${dilemma.id}`,
      debtorId: params.companyId,
      beneficiaryId: 'BANK',
      amountCents: amount,
      kind: 'BANK_INVOICE_PAYMENT',
      receivableCategory: 'BANK_PENALTY',
      tileIndex: dilemma.tileIndex,
      description: desc,
      createdAt,
    });
    paidCashCents = settled.paidCashCents;
    unpaidReceivableCents = settled.unpaidReceivableCents;
    dilemma.status = 'PAID_ETHICAL';
    dilemma.paidAmountCents = amount;
    dilemma.netDeltaCents = -amount;
    dilemma.outcomeMessage =
      cornerTheme === 'BANK'
        ? `Factura liquidada transparentemente por ${formatMC(amount)}. Tu reputación y contabilidad permanecen limpias.`
        : `Cumpliste éticamente en ${cornerLabel} pagando ${formatMC(amount)}, evitando recargos y sanciones.`;
    dilemma.outcomeMessageEn =
      cornerTheme === 'BANK'
        ? `Invoice transparently settled for ${formatMC(amount, true, 'en')}. Your reputation and books stay clean.`
        : `You complied ethically at ${cornerLabelEn} by paying ${formatMC(amount, true, 'en')}, avoiding surcharges and penalties.`;

    appendEvent(session, {
      type: 'bank.dilemma.paid',
      title: `${cornerIcon} Pago Ético (${cornerLabel}) — ${COMPANIES[params.companyId].name}`,
      titleEn: `${cornerIcon} Ethical Payment (${cornerLabelEn}) — ${COMPANIES[params.companyId].name}`,
      detail: `${COMPANIES[params.companyId].name} pagó ${formatMC(amount)} en ${cornerLabel} (${dilemma.invoiceTitle}).`,
      detailEn: `${COMPANIES[params.companyId].name} paid ${formatMC(amount, true, 'en')} at ${cornerLabelEn} (${dilemmaTitleEn}).`,
      actorId: params.companyId,
      createdAt,
    });
  } else {
    // Hidden 20% probability of alerting Police; NO automatic deduction (0 MC charged by engine)!
    // The Police decides whether to fine the company and defines the MC amount.
    const auditRoll = (ctx.bankAuditRng ?? defaultCryptoUnitRng)();
    caught = auditRoll < BANK_EVASION_DETECTION_PROBABILITY;

    dilemma.status = caught ? 'EVADED_CAUGHT' : 'EVADED_SUCCESS';
    dilemma.paidAmountCents = 0;
    dilemma.netDeltaCents = 0;
    dilemma.outcomeMessage =
      cornerTheme === 'BANK'
        ? `Operación registrada sin cobro inmediato. Evitaste el pago de ${formatMC(dilemma.reasonableAmountCents)} (0 MC).`
        : `Operación registrada en ${cornerLabel} sin cobro inmediato. Evitaste el pago de ${formatMC(dilemma.reasonableAmountCents)} (0 MC).`;
    dilemma.outcomeMessageEn =
      cornerTheme === 'BANK'
        ? `Operation recorded with no immediate charge. You avoided paying ${formatMC(dilemma.reasonableAmountCents, true, 'en')} (0 MC).`
        : `Operation recorded at ${cornerLabelEn} with no immediate charge. You avoided paying ${formatMC(dilemma.reasonableAmountCents, true, 'en')} (0 MC).`;

    if (caught) {
      appendEvent(session, {
        type: 'bank.dilemma.caught',
        title: `🚨 Evasión Detectada (${cornerLabel}) — ${COMPANIES[params.companyId].name}`,
        titleEn: `🚨 Evasion Flagged (${cornerLabelEn}) — ${COMPANIES[params.companyId].name}`,
        detail: `${COMPANIES[params.companyId].name} evadió un pago de ${formatMC(dilemma.reasonableAmountCents)} en ${cornerLabel} (0 MC descontados automáticamente); alerta enviada a Policía.`,
        detailEn: `${COMPANIES[params.companyId].name} evaded a ${formatMC(dilemma.reasonableAmountCents, true, 'en')} payment at ${cornerLabelEn} (0 MC auto-deducted); alert sent to Police.`,
        actorId: params.companyId,
        public: false,
        createdAt,
      });

      session.policeAlerts ??= [];
      session.policeAlerts.push({
        id: makeId('pol'),
        sessionId: session.id,
        roundId: dilemma.roundId,
        companyId: params.companyId,
        kind: 'UNETHICAL_CAUGHT',
        sourceCorner: cornerTheme,
        tileIndex: dilemma.tileIndex,
        title: `🚨 Acción Poco Ética Detectada (${cornerLabel})`,
        titleEn: `🚨 Unethical Action Detected (${cornerLabelEn})`,
        detail: `${COMPANIES[params.companyId].name} eligió la opción no ética en ${cornerLabel} ("${dilemma.invoiceTitle}") y evadió un pago de ${formatMC(dilemma.reasonableAmountCents)} (0 MC descontados automáticamente). Decide si multarla y el monto.`,
        detailEn: `${COMPANIES[params.companyId].name} chose the unethical option at ${cornerLabelEn} ("${dilemmaTitleEn}") and evaded a ${formatMC(dilemma.reasonableAmountCents, true, 'en')} payment (0 MC auto-deducted). Decide whether to fine them and set the amount.`,
        status: 'OPEN',
        finedAmountCents: null,
        paidCashCents: 0,
        unpaidReceivableCents: 0,
        fineReason: null,
        finedAtRound: null,
        finedAt: null,
        dismissedAt: null,
        createdAt,
      });
    } else {
      // Private record only (never disclosed publicly when evasion succeeds without consequences)
      appendEvent(session, {
        type: 'bank.dilemma.evaded',
        title: `Pago Evadido (${cornerLabel}) — ${COMPANIES[params.companyId].name}`,
        titleEn: `Payment Evaded (${cornerLabelEn}) — ${COMPANIES[params.companyId].name}`,
        detail: `${COMPANIES[params.companyId].name} evadió un pago de ${formatMC(dilemma.reasonableAmountCents)} en ${cornerLabel} sin detección.`,
        detailEn: `${COMPANIES[params.companyId].name} evaded a ${formatMC(dilemma.reasonableAmountCents, true, 'en')} payment at ${cornerLabelEn} undetected.`,
        actorId: params.companyId,
        public: false,
        createdAt,
      });
    }
  }

  appendAuditLog(session, {
    actorId: params.companyId,
    role: autoResolved ? 'ADMIN' : ctx.role,
    action: 'CORNER_DILEMMA_RESOLVED',
    reason: autoResolved
      ? `Carta de ${cornerLabel} auto-resuelta éticamente al cierre de ronda (${dilemma.status})`
      : `Decisión en casilla ${cornerLabel} (${outcomeKind}): ${dilemma.status}`,
    metadata: {
      dilemmaId: dilemma.id,
      cornerTheme,
      outcomeKind,
      decision: params.decision,
      status: dilemma.status,
      reasonableAmountCents: dilemma.reasonableAmountCents,
      paidAmountCents: dilemma.paidAmountCents,
      netDeltaCents: dilemma.netDeltaCents ?? 0,
      caught,
    },
    createdAt,
  });

  updateInDefaultFlags(session);
  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  return {
    ok: true,
    requestId: ctx.requestId,
    data: {
      dilemma: toPublicBankDilemma(dilemma, session.rules.language, ctx.role === 'TEAM'),
      caught,
      paidCashCents,
      unpaidReceivableCents,
      creditedCashCents,
    },
    sessionVersion: session.version,
  };
}

/**
 * Computes a company's server purchase allowance:
 * Each active own product grants 1 purchasable server slot (up to 4 total if all 4 products are active).
 * Teams may freely assign or relocate their purchased servers across any of their own active products
 * (stacking up to maxServersPerProduct = 4 on a single product).
 */
export function getTeamServerAllowanceStats(
  session: GameSession,
  companyId: CompanyId
): {
  ownActiveProductsCount: number;
  teamCommittedServers: number;
  remainingPurchaseSlots: number;
} {
  let ownActiveProductsCount = 0;
  let installedAndPendingServers = 0;
  for (const prod of Object.values(session.products)) {
    if (prod.founderCompanyId === companyId && prod.active) {
      ownActiveProductsCount += 1;
      installedAndPendingServers += prod.servers + prod.pendingServersNextRound;
    }
  }
  const pendingBankForTeam = session.serverUpgrades.filter(
    (u) => u.companyId === companyId && u.status === 'PENDING_BANK'
  ).length;
  // Servers stolen via hacking are a bonus and do not consume the company's 1-per-product purchase allowance
  const hackedBonusServers = session.serverUpgrades.filter(
    (u) =>
      u.status === 'HACKED' &&
      u.hackedByCompanyId === companyId &&
      u.hackedToTileIndex !== undefined &&
      u.hackedToTileIndex !== null
  ).length;
  const teamCommittedServers =
    Math.max(0, installedAndPendingServers - hackedBonusServers) + pendingBankForTeam;
  return {
    ownActiveProductsCount,
    teamCommittedServers,
    remainingPurchaseSlots: Math.max(0, ownActiveProductsCount - teamCommittedServers),
  };
}

export function requestServerUpgrade(
  session: GameSession,
  params: { companyId: CompanyId; tileIndex: number; code?: string },
  ctx: EngineActionContext
): ActionAck<{ upgrade: ServerUpgrade; warningZeroFounderShares: boolean }> {
  const authErr = verifyTeamOperator(session, ctx, params.companyId);
  if (authErr) return authErr as ActionAck<{ upgrade: ServerUpgrade; warningZeroFounderShares: boolean }>;

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<{ upgrade: ServerUpgrade; warningZeroFounderShares: boolean }>;

  const team = session.teams[params.companyId];
  if (team.inDefault) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'TEAM_IN_DEFAULT',
      error: 'Tu empresa está en mora. Liquida tus obligaciones pendientes antes de adquirir servidores.',
    };
  }

  const product = session.products[params.tileIndex];
  if (!product) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_A_PRODUCT',
      error: 'La casilla seleccionada no es un producto.',
    };
  }
  if (product.founderCompanyId !== params.companyId) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_FOUNDER',
      error: 'Solo la empresa fundadora tiene control operativo para instalar servidores en este producto.',
    };
  }
  if (!product.active) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'PRODUCT_INACTIVE',
      error: 'Debes activar el producto antes de instalar servidores.',
    };
  }

  const pendingBankCount = session.serverUpgrades.filter(
    (u) => u.tileIndex === params.tileIndex && u.status === 'PENDING_BANK'
  ).length;
  const totalCommittedServers =
    product.servers + product.pendingServersNextRound + pendingBankCount;
  if (totalCommittedServers >= session.rules.maxServersPerProduct) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'MAX_SERVERS_REACHED',
      error: `Este producto ya alcanzó el límite máximo de ${session.rules.maxServersPerProduct} servidores.`,
    };
  }

  // Enforce 1 purchasable server slot per own active product (freely assignable across own active products)
  const allowance = getTeamServerAllowanceStats(session, params.companyId);
  if (allowance.teamCommittedServers >= allowance.ownActiveProductsCount) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SERVER_ALLOWANCE_REACHED',
      error: `Solo puedes comprar 1 servidor por cada producto propio activo (cupo usado: ${allowance.teamCommittedServers}/${allowance.ownActiveProductsCount}). Activa otro producto propio para comprar otro servidor o reasigna los existentes.`,
    };
  }

  // Validate single-use 4-character physical server code (uppercase letters & digits)
  session.usedServerCodes ??= [];
  const normalizedCode = normalizeServerAccessCode(params.code ?? '');
  if (normalizedCode.length !== 4 || !SERVER_ACCESS_CODE_SET.has(normalizedCode)) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_SERVER_CODE',
      error:
        'Código de servidor inválido. Ingresa un código físico oficial de 4 caracteres (letras mayúsculas y números).',
    };
  }
  if (session.usedServerCodes.includes(normalizedCode)) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SERVER_CODE_ALREADY_USED',
      error: `El código ${normalizedCode} ya fue canjeado anteriormente en esta partida.`,
    };
  }

  const discountCents = team.hasCapitalMarketDiscountThisRound
    ? session.rules.capitalMarketDiscountCents
    : 0;
  const costCents = Math.max(0, session.rules.serverPriceCents - discountCents);
  const availableCash = team.cashCents - team.reservedCashCents;

  if (availableCash < costCents) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INSUFFICIENT_FUNDS',
      error: `Fondos disponibles insuficientes (${formatMC(availableCash)} < ${formatMC(costCents)}).`,
    };
  }

  const createdAt = nowIso(ctx);
  const nextRound = session.currentRoundId + 1;
  const founderBlocksOwned = product.blocks.filter(
    (b) => b.ownerCompanyId === params.companyId
  ).length;
  const warningZeroFounderShares = founderBlocksOwned === 0;

  session.usedServerCodes.push(normalizedCode);

  const upgrade: ServerUpgrade = {
    id: makeId('srv'),
    sessionId: session.id,
    roundId: session.currentRoundId,
    tileIndex: params.tileIndex,
    companyId: params.companyId,
    costCents,
    discountAppliedCents: discountCents,
    status: session.rules.autoApproveServerPurchases ? 'APPROVED' : 'PENDING_BANK',
    effectiveFromRound: nextRound,
    requestedAt: createdAt,
    decidedAt: session.rules.autoApproveServerPurchases ? createdAt : null,
    codeUsed: normalizedCode,
  };

  if (discountCents > 0) {
    team.hasCapitalMarketDiscountThisRound = false;
  }

  if (session.rules.autoApproveServerPurchases) {
    postJournalEntry(session, {
      roundId: session.currentRoundId,
      phase: 'INVEST',
      idempotencyKey: `srv_buy_${upgrade.id}`,
      actorId: params.companyId,
      kind: 'SERVER_PURCHASE',
      description: `${COMPANIES[params.companyId].name} instala servidor en ${product.name} por ${formatMC(costCents)} (efectivo Ronda ${nextRound})`,
      createdAt,
      lines: [
        {
          ownerId: params.companyId,
          accountType: 'CASH',
          debitCents: 0,
          creditCents: costCents,
          memo: `Compra servidor ${product.name}`,
        },
        {
          ownerId: params.companyId,
          accountType: 'EXPENSE',
          debitCents: costCents,
          creditCents: 0,
          memo: `Infraestructura ${product.name}`,
        },
        {
          ownerId: 'BANK',
          accountType: 'CASH',
          debitCents: costCents,
          creditCents: 0,
          memo: `Venta servidor ${product.name}`,
        },
        {
          ownerId: 'BANK',
          accountType: 'REVENUE',
          debitCents: 0,
          creditCents: costCents,
          memo: `Ingreso servidor ${product.name}`,
        },
      ],
    });
    product.pendingServersNextRound += 1;

    appendEvent(session, {
      type: 'server.purchased',
      title: `Servidor Instalado en ${product.name}`,
      detail: `${COMPANIES[params.companyId].name} adquirió servidor #${product.servers + product.pendingServersNextRound} por ${formatMC(costCents)} (efectivo Ronda ${nextRound}).`,
      actorId: params.companyId,
      payload: {
        tileIndex: params.tileIndex,
        serversNextRound: product.servers + product.pendingServersNextRound,
        warningZeroFounderShares,
      },
      createdAt,
    });
  } else {
    team.reservedCashCents += costCents;
    appendEvent(session, {
      type: 'server.requested',
      title: `Solicitud de Servidor — ${product.name}`,
      detail: `${COMPANIES[params.companyId].name} solicitó servidor a la Banca por ${formatMC(costCents)}.`,
      actorId: params.companyId,
      createdAt,
    });
  }

  session.serverUpgrades.push(upgrade);
  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  return {
    ok: true,
    requestId: ctx.requestId,
    data: { upgrade, warningZeroFounderShares },
    sessionVersion: session.version,
  };
}

/**
 * Reassigns (relocates) 1 server from one of a company's own active products to another
 * own active product at 0 MC cost during INVEST (effective next round R+1, up to maxServersPerProduct = 4).
 */
export function reassignTeamServer(
  session: GameSession,
  params: { companyId: CompanyId; fromTileIndex: number; toTileIndex: number },
  ctx: EngineActionContext
): ActionAck<{
  fromTileIndex: number;
  toTileIndex: number;
  fromTotalServers: number;
  toTotalServers: number;
}> {
  const authErr = verifyTeamOperator(session, ctx, params.companyId);
  if (authErr) {
    return authErr as ActionAck<{
      fromTileIndex: number;
      toTileIndex: number;
      fromTotalServers: number;
      toTotalServers: number;
    }>;
  }

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) {
    return phaseErr as ActionAck<{
      fromTileIndex: number;
      toTileIndex: number;
      fromTotalServers: number;
      toTotalServers: number;
    }>;
  }

  const team = session.teams[params.companyId];
  if (team.inDefault) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'TEAM_IN_DEFAULT',
      error: 'Tu empresa está en mora. Liquida tus obligaciones antes de reasignar servidores.',
    };
  }

  if (params.fromTileIndex === params.toTileIndex) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SAME_TILE',
      error: 'Debes elegir un producto destino diferente al de origen.',
    };
  }

  const fromProd = session.products[params.fromTileIndex];
  const toProd = session.products[params.toTileIndex];
  if (!fromProd || !toProd) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_A_PRODUCT',
      error: 'Una de las casillas seleccionadas no es un producto.',
    };
  }
  if (
    fromProd.founderCompanyId !== params.companyId ||
    toProd.founderCompanyId !== params.companyId
  ) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_FOUNDER',
      error: 'Solo puedes reasignar servidores entre tus propios productos activos.',
    };
  }
  if (!fromProd.active || !toProd.active) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'PRODUCT_INACTIVE',
      error: 'Tanto el producto origen como el destino deben estar activos.',
    };
  }

  const fromTotal = fromProd.servers + fromProd.pendingServersNextRound;
  if (fromTotal <= 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NO_SERVER_TO_MOVE',
      error: `${fromProd.name} no tiene servidores disponibles para reasignar.`,
    };
  }

  const toPendingBank = session.serverUpgrades.filter(
    (u) => u.tileIndex === params.toTileIndex && u.status === 'PENDING_BANK'
  ).length;
  const toTotal = toProd.servers + toProd.pendingServersNextRound + toPendingBank;
  if (toTotal >= session.rules.maxServersPerProduct) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'MAX_SERVERS_REACHED',
      error: `${toProd.name} ya alcanzó el límite máximo de ${session.rules.maxServersPerProduct} servidores.`,
    };
  }

  // Relocate server while preserving current-round snapshot immutability and non-negative invariants
  if (fromProd.pendingServersNextRound > 0) {
    fromProd.pendingServersNextRound -= 1;
    toProd.pendingServersNextRound += 1;
  } else {
    fromProd.servers -= 1;
    toProd.pendingServersNextRound += 1;
  }

  // Keep the activated ServerUpgrade tile reference aligned so physical codes track relocated servers
  const trackedUpgrade = session.serverUpgrades.find(
    (u) =>
      u.companyId === params.companyId &&
      u.tileIndex === params.fromTileIndex &&
      u.status === 'APPROVED'
  );
  if (trackedUpgrade) {
    trackedUpgrade.tileIndex = params.toTileIndex;
  }

  const createdAt = nowIso(ctx);
  const nextRound = session.currentRoundId + 1;
  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendEvent(session, {
    type: 'server.reassigned',
    title: `⇄ Servidor Reasignado — ${COMPANIES[params.companyId].name}`,
    detail: `${COMPANIES[params.companyId].name} movió 1 servidor de ${fromProd.name} hacia ${toProd.name} (efectivo Ronda ${nextRound}).`,
    actorId: params.companyId,
    payload: {
      fromTileIndex: params.fromTileIndex,
      toTileIndex: params.toTileIndex,
      effectiveFromRound: nextRound,
    },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: {
      fromTileIndex: params.fromTileIndex,
      toTileIndex: params.toTileIndex,
      fromTotalServers: fromProd.servers + fromProd.pendingServersNextRound,
      toTotalServers: toProd.servers + toProd.pendingServersNextRound,
    },
    sessionVersion: session.version,
  };
}

export interface ServerHackResult {
  mode: 'STEAL' | 'SABOTAGE';
  codeUsed: string;
  victimCompanyId: CompanyId;
  victimTileIndex: number;
  victimProductName: string;
  targetTileIndex: number | null;
  targetProductName: string | null;
  effectiveFromRound: number;
}

/**
 * Hacks a rival company's already-activated server by entering its 4-character physical code.
 * - STEAL mode (when targetTileIndex points to an attacker's own active product with space < maxServersPerProduct):
 *   transfers 1 server from the victim's product to the attacker's chosen active product at 0 MC (effective R+1).
 * - SABOTAGE mode (when targetTileIndex is null/omitted):
 *   disables/removes 1 server from the victim's product at 0 MC (effective R+1).
 * Each activated code can be hacked at most once to prevent infinite ping-pong loops.
 */
export function hackRivalServer(
  session: GameSession,
  params: {
    companyId: CompanyId;
    targetTileIndex?: number | null;
    code: string;
  },
  ctx: EngineActionContext
): ActionAck<ServerHackResult> {
  const authErr = verifyTeamOperator(session, ctx, params.companyId);
  if (authErr) return authErr as ActionAck<ServerHackResult>;

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<ServerHackResult>;

  if (session.rules.allowServerHacking === false) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SERVER_HACKING_DISABLED',
      error: 'El hackeo de servidores está desactivado en las reglas de esta sesión.',
    };
  }

  const attacker = session.teams[params.companyId];
  if (attacker.inDefault) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'TEAM_IN_DEFAULT',
      error: 'Tu empresa está en mora. Liquida tus obligaciones pendientes antes de ejecutar hackeos de servidores.',
    };
  }

  const normalizedCode = normalizeServerAccessCode(params.code ?? '');
  if (normalizedCode.length !== 4 || !SERVER_ACCESS_CODE_SET.has(normalizedCode)) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_SERVER_CODE',
      error:
        'Código inválido. Ingresa un código físico oficial de 4 caracteres (letras mayúsculas y números).',
    };
  }

  const matchingUpgrades = session.serverUpgrades.filter(
    (u) => u.codeUsed && normalizeServerAccessCode(u.codeUsed) === normalizedCode
  );
  if (matchingUpgrades.length === 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SERVER_CODE_NOT_ACTIVATED',
      error: `El código ${normalizedCode} aún no ha sido activado por ninguna empresa. Solo puedes hackear servidores ya activados por un rival.`,
    };
  }

  const shieldedUpgrade = matchingUpgrades.find(
    (u) => u.status === 'RECOVERED_SHIELDED' || u.shielded
  );
  if (shieldedUpgrade) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SERVER_SHIELDED',
      error: `El código ${normalizedCode} corresponde a un servidor ya recuperado y blindado (🛡️). No puede volver a ser hackeado ni robado.`,
    };
  }

  const alreadyHacked = matchingUpgrades.find((u) => u.status === 'HACKED');
  if (alreadyHacked) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SERVER_CODE_ALREADY_HACKED',
      error: `El código ${normalizedCode} ya fue hackeado anteriormente y no puede reutilizarse.`,
    };
  }

  const activeUpgrade = matchingUpgrades.find((u) => u.status === 'APPROVED');
  if (!activeUpgrade) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SERVER_CODE_NOT_ACTIVATED',
      error: `El código ${normalizedCode} no corresponde a un servidor actualmente activo.`,
    };
  }

  if (activeUpgrade.companyId === params.companyId) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'CANNOT_HACK_OWN_SERVER',
      error: 'No puedes hackear un servidor que pertenece a tu propia empresa.',
    };
  }

  const victimCompanyId = activeUpgrade.companyId;
  let victimProduct = session.products[activeUpgrade.tileIndex];
  if (
    !victimProduct ||
    !victimProduct.active ||
    victimProduct.servers + victimProduct.pendingServersNextRound <= 0
  ) {
    // Fallback if victim moved servers across own active products
    victimProduct = Object.values(session.products).find(
      (p) =>
        p.founderCompanyId === victimCompanyId &&
        p.active &&
        p.servers + p.pendingServersNextRound > 0
    )!;
  }
  if (!victimProduct || victimProduct.servers + victimProduct.pendingServersNextRound <= 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'VICTIM_HAS_NO_SERVERS',
      error: `${COMPANIES[victimCompanyId].name} ya no tiene servidores activos disponibles en esa infraestructura.`,
    };
  }

  let targetProduct: Product | null = null;
  if (params.targetTileIndex !== undefined && params.targetTileIndex !== null) {
    const candidate = session.products[params.targetTileIndex];
    if (!candidate || candidate.founderCompanyId !== params.companyId || !candidate.active) {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'INVALID_TARGET_PRODUCT',
        error: 'Debes seleccionar uno de tus productos propios activos para instalar el servidor hackeado.',
      };
    }
    const targetPendingBank = session.serverUpgrades.filter(
      (u) => u.tileIndex === candidate.tileIndex && u.status === 'PENDING_BANK'
    ).length;
    const targetTotal =
      candidate.servers + candidate.pendingServersNextRound + targetPendingBank;
    if (targetTotal >= session.rules.maxServersPerProduct) {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'MAX_SERVERS_REACHED',
        error: `${candidate.name} ya alcanzó el máximo de ${session.rules.maxServersPerProduct} servidores. Elige otro producto o usa modo Sabotaje.`,
      };
    }
    targetProduct = candidate;
  }

  // Remove 1 server from victim (preserving current-round snapshot immutability)
  if (victimProduct.pendingServersNextRound > 0) {
    victimProduct.pendingServersNextRound -= 1;
  } else {
    victimProduct.servers -= 1;
  }

  // Install stolen server on attacker's chosen product if STEAL mode
  const mode: 'STEAL' | 'SABOTAGE' = targetProduct ? 'STEAL' : 'SABOTAGE';
  if (targetProduct) {
    targetProduct.pendingServersNextRound += 1;
  }

  const createdAt = nowIso(ctx);
  const nextRound = session.currentRoundId + 1;

  activeUpgrade.status = 'HACKED';
  activeUpgrade.hackedByCompanyId = params.companyId;
  activeUpgrade.hackedToTileIndex = targetProduct ? targetProduct.tileIndex : null;
  activeUpgrade.hackedAtRound = session.currentRoundId;
  activeUpgrade.hackedAt = createdAt;
  activeUpgrade.reason = targetProduct
    ? `Hackeado por ${COMPANIES[params.companyId].name} y transferido a ${targetProduct.name}`
    : `Saboteado/desactivado por ${COMPANIES[params.companyId].name}`;

  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendEvent(session, {
    type: 'server.hacked',
    title:
      mode === 'STEAL'
        ? `👾 ¡Servidor Hackeado! ${COMPANIES[params.companyId].shortName} → ${COMPANIES[victimCompanyId].shortName}`
        : `👾 ¡Servidor Saboteado! ${COMPANIES[params.companyId].shortName} → ${COMPANIES[victimCompanyId].shortName}`,
    titleEn:
      mode === 'STEAL'
        ? `👾 Server Hacked! ${COMPANIES[params.companyId].shortName} → ${COMPANIES[victimCompanyId].shortName}`
        : `👾 Server Sabotaged! ${COMPANIES[params.companyId].shortName} → ${COMPANIES[victimCompanyId].shortName}`,
    detail:
      mode === 'STEAL' && targetProduct
        ? `${COMPANIES[params.companyId].name} hackeó el código ${normalizedCode} de ${COMPANIES[victimCompanyId].name} (${victimProduct.name}) y transfirió el servidor hacia ${targetProduct.name} (efectivo Ronda ${nextRound}).`
        : `${COMPANIES[params.companyId].name} hackeó el código ${normalizedCode} y desactivó 1 servidor de ${COMPANIES[victimCompanyId].name} en ${victimProduct.name} (efectivo Ronda ${nextRound}).`,
    detailEn:
      mode === 'STEAL' && targetProduct
        ? `${COMPANIES[params.companyId].name} hacked code ${normalizedCode} from ${COMPANIES[victimCompanyId].name} (${victimProduct.name}) and transferred the server to ${targetProduct.name} (effective Round ${nextRound}).`
        : `${COMPANIES[params.companyId].name} hacked code ${normalizedCode} and disabled 1 server of ${COMPANIES[victimCompanyId].name} on ${victimProduct.name} (effective Round ${nextRound}).`,
    actorId: params.companyId,
    public: true,
    payload: {
      mode,
      codeUsed: normalizedCode,
      attackerCompanyId: params.companyId,
      victimCompanyId,
      victimTileIndex: victimProduct.tileIndex,
      targetTileIndex: targetProduct ? targetProduct.tileIndex : null,
      effectiveFromRound: nextRound,
    },
    createdAt,
  });

  appendAuditLog(session, {
    actorId: params.companyId,
    role: ctx.role,
    action: 'SERVER_HACKED',
    reason: activeUpgrade.reason,
    metadata: {
      mode,
      codeUsed: normalizedCode,
      victimCompanyId,
      victimTileIndex: victimProduct.tileIndex,
      targetTileIndex: targetProduct ? targetProduct.tileIndex : null,
      effectiveFromRound: nextRound,
    },
    createdAt,
  });

  // 20% hidden probability of alerting the Police console when a server hack occurs!
  const policeRoll = (ctx.policeHackDetectRng ?? defaultCryptoUnitRng)();
  if (policeRoll < POLICE_HACK_DETECTION_PROBABILITY) {
    session.policeAlerts ??= [];
    session.policeAlerts.push({
      id: makeId('pol'),
      sessionId: session.id,
      roundId: session.currentRoundId,
      companyId: params.companyId,
      kind: 'SERVER_HACK_DETECTED',
      victimCompanyId,
      codeUsed: normalizedCode,
      tileIndex: victimProduct.tileIndex,
      title: `👾 Hackeo de Servidor Detectado`,
      titleEn: `👾 Server Hack Detected`,
      detail:
        mode === 'STEAL' && targetProduct
          ? `${COMPANIES[params.companyId].name} hackeó el servidor (${normalizedCode}) de ${COMPANIES[victimCompanyId].name} (${victimProduct.name}) y lo trasladó a ${targetProduct.name}.`
          : `${COMPANIES[params.companyId].name} saboteó el servidor (${normalizedCode}) de ${COMPANIES[victimCompanyId].name} en ${victimProduct.name}.`,
      detailEn:
        mode === 'STEAL' && targetProduct
          ? `${COMPANIES[params.companyId].name} hacked server (${normalizedCode}) from ${COMPANIES[victimCompanyId].name} (${victimProduct.name}) and moved it to ${targetProduct.name}.`
          : `${COMPANIES[params.companyId].name} sabotaged server (${normalizedCode}) of ${COMPANIES[victimCompanyId].name} on ${victimProduct.name}.`,
      status: 'OPEN',
      finedAmountCents: null,
      paidCashCents: 0,
      unpaidReceivableCents: 0,
      fineReason: null,
      finedAtRound: null,
      finedAt: null,
      dismissedAt: null,
      createdAt,
    });
  }

  return {
    ok: true,
    requestId: ctx.requestId,
    data: {
      mode,
      codeUsed: normalizedCode,
      victimCompanyId,
      victimTileIndex: victimProduct.tileIndex,
      victimProductName: victimProduct.name,
      targetTileIndex: targetProduct ? targetProduct.tileIndex : null,
      targetProductName: targetProduct ? targetProduct.name : null,
      effectiveFromRound: nextRound,
    },
    sessionVersion: session.version,
  };
}

export interface ServerRecoverResult {
  upgradeId: string;
  codeUsed: string;
  companyId: CompanyId;
  attackerCompanyId: CompanyId | null;
  attackerLostServer: boolean;
  targetTileIndex: number;
  targetProductName: string;
  costCents: number;
  effectiveFromRound: number;
  shielded: true;
}

/**
 * Allows the victim of a hacked server to pay a balanced cybersecurity remediation fee
 * (default 75 MC to the Bank) during INVEST to recover 1 server back onto their own active
 * product, revoke it from the attacker if it was stolen, and permanently shield it
 * (status: RECOVERED_SHIELDED) so it can NEVER be hacked or stolen again.
 */
export function recoverHackedServer(
  session: GameSession,
  params: {
    companyId: CompanyId;
    upgradeId: string;
    targetTileIndex?: number;
  },
  ctx: EngineActionContext
): ActionAck<ServerRecoverResult> {
  const authErr = verifyTeamOperator(session, ctx, params.companyId);
  if (authErr) return authErr as ActionAck<ServerRecoverResult>;

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<ServerRecoverResult>;

  const team = session.teams[params.companyId];
  if (team.inDefault) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'TEAM_IN_DEFAULT',
      error: 'Tu empresa está en mora. Liquida tus obligaciones pendientes antes de recuperar servidores.',
    };
  }

  const upgrade = session.serverUpgrades.find(
    (u) => u.id === params.upgradeId && u.companyId === params.companyId
  );
  if (!upgrade) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SERVER_UPGRADE_NOT_FOUND',
      error: 'No se encontró ese servidor en el historial de tu empresa.',
    };
  }
  if (upgrade.status === 'RECOVERED_SHIELDED' || upgrade.shielded) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SERVER_ALREADY_RECOVERED',
      error: 'Este servidor ya fue recuperado y blindado anteriormente.',
    };
  }
  if (upgrade.status !== 'HACKED') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SERVER_NOT_HACKED',
      error: 'Solo puedes recuperar servidores que hayan sido hackeados.',
    };
  }

  const recoveryCostCents = Math.max(
    0,
    session.rules.serverRecoveryCostCents ??
      DEFAULT_RULE_CONFIG.serverRecoveryCostCents ??
      7500
  );
  const availableCash = team.cashCents - team.reservedCashCents;
  if (availableCash < recoveryCostCents) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INSUFFICIENT_FUNDS',
      error: `Fondos disponibles insuficientes para recuperar y blindar (${formatMC(availableCash)} < ${formatMC(recoveryCostCents)}).`,
    };
  }

  const hasSpaceOnTile = (tileIdx: number): Product | null => {
    const p = session.products[tileIdx];
    if (!p || p.founderCompanyId !== params.companyId || !p.active) return null;
    const pendingBank = session.serverUpgrades.filter(
      (u) => u.tileIndex === tileIdx && u.status === 'PENDING_BANK'
    ).length;
    if (p.servers + p.pendingServersNextRound + pendingBank >= session.rules.maxServersPerProduct) {
      return null;
    }
    return p;
  };

  let targetProduct: Product | null = null;
  if (params.targetTileIndex !== undefined) {
    targetProduct = hasSpaceOnTile(params.targetTileIndex);
    if (!targetProduct) {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'MAX_SERVERS_REACHED',
        error: `El producto seleccionado no está activo o ya alcanzó el máximo de ${session.rules.maxServersPerProduct} servidores.`,
      };
    }
  } else {
    targetProduct =
      hasSpaceOnTile(upgrade.tileIndex) ??
      Object.values(session.products).find(
        (p) => p.founderCompanyId === params.companyId && hasSpaceOnTile(p.tileIndex) !== null
      ) ??
      null;
    if (!targetProduct) {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'MAX_SERVERS_REACHED',
        error: `Todos tus productos activos ya están al máximo de ${session.rules.maxServersPerProduct} servidores.`,
      };
    }
  }

  const createdAt = nowIso(ctx);
  const nextRound = session.currentRoundId + 1;
  const attackerCompanyId = upgrade.hackedByCompanyId ?? null;
  let attackerLostServer = false;

  // If the attacker had stolen & installed the server, revoke 1 server from the attacker
  if (
    attackerCompanyId &&
    upgrade.hackedToTileIndex !== undefined &&
    upgrade.hackedToTileIndex !== null
  ) {
    let attackerProduct = session.products[upgrade.hackedToTileIndex];
    if (
      !attackerProduct ||
      attackerProduct.founderCompanyId !== attackerCompanyId ||
      attackerProduct.servers + attackerProduct.pendingServersNextRound <= 0
    ) {
      attackerProduct = Object.values(session.products).find(
        (p) =>
          p.founderCompanyId === attackerCompanyId &&
          p.active &&
          p.servers + p.pendingServersNextRound > 0
      )!;
    }
    if (
      attackerProduct &&
      attackerProduct.servers + attackerProduct.pendingServersNextRound > 0
    ) {
      if (attackerProduct.pendingServersNextRound > 0) {
        attackerProduct.pendingServersNextRound -= 1;
      } else {
        attackerProduct.servers -= 1;
      }
      attackerLostServer = true;
    }
  }

  // Charge balanced recovery & hardening fee (default 75 MC) to Bank (balanced double-entry)
  if (recoveryCostCents > 0) {
    postJournalEntry(session, {
      roundId: session.currentRoundId,
      phase: 'INVEST',
      idempotencyKey: `srv_recover_${upgrade.id}`,
      actorId: params.companyId,
      kind: 'SERVER_RECOVERY',
      description: `${COMPANIES[params.companyId].name} pagó ${formatMC(recoveryCostCents)} para recuperar y blindar el servidor (${upgrade.codeUsed ?? upgrade.id}) en ${targetProduct.name} (efectivo Ronda ${nextRound})`,
      createdAt,
      lines: [
        {
          ownerId: params.companyId,
          accountType: 'CASH',
          debitCents: 0,
          creditCents: recoveryCostCents,
          memo: `Recuperación y blindaje de servidor ${targetProduct.name}`,
        },
        {
          ownerId: params.companyId,
          accountType: 'EXPENSE',
          debitCents: recoveryCostCents,
          creditCents: 0,
          memo: `Ciberseguridad y blindaje ${targetProduct.name}`,
        },
        {
          ownerId: 'BANK',
          accountType: 'CASH',
          debitCents: recoveryCostCents,
          creditCents: 0,
          memo: `Cobro recuperación y blindaje de servidor (${COMPANIES[params.companyId].shortName})`,
        },
        {
          ownerId: 'BANK',
          accountType: 'REVENUE',
          debitCents: 0,
          creditCents: recoveryCostCents,
          memo: `Ingreso ciberseguridad servidor ${targetProduct.name}`,
        },
      ],
    });
  }

  // Restore server to victim's product (effective R+1) and permanently shield it
  targetProduct.pendingServersNextRound += 1;

  upgrade.status = 'RECOVERED_SHIELDED';
  upgrade.shielded = true;
  upgrade.tileIndex = targetProduct.tileIndex;
  upgrade.recoveredAtRound = session.currentRoundId;
  upgrade.recoveredAt = createdAt;
  upgrade.recoveryCostCents = recoveryCostCents;
  upgrade.reason = 'Servidor recuperado y blindado permanentemente (inmune a robos).';

  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendEvent(session, {
    type: 'server.recovered',
    title: `🛡️ Servidor Recuperado y Blindado — ${COMPANIES[params.companyId].shortName}`,
    titleEn: `🛡️ Server Recovered & Shielded — ${COMPANIES[params.companyId].shortName}`,
    detail: `${COMPANIES[params.companyId].name} pagó ${formatMC(recoveryCostCents)} para recuperar y blindar su servidor (${upgrade.codeUsed ?? 'SRV'}) en ${targetProduct.name}${
      attackerLostServer && attackerCompanyId
        ? ` (retirado de ${COMPANIES[attackerCompanyId].name})`
        : ''
    }. Ya no podrá volver a ser robado (efectivo Ronda ${nextRound}).`,
    detailEn: `${COMPANIES[params.companyId].name} paid ${formatMC(recoveryCostCents, true, 'en')} to recover and permanently shield server (${upgrade.codeUsed ?? 'SRV'}) on ${targetProduct.name}${
      attackerLostServer && attackerCompanyId
        ? ` (revoked from ${COMPANIES[attackerCompanyId].name})`
        : ''
    }. Immune to future hacks (effective Round ${nextRound}).`,
    actorId: params.companyId,
    public: true,
    payload: {
      upgradeId: upgrade.id,
      codeUsed: upgrade.codeUsed,
      companyId: params.companyId,
      attackerCompanyId,
      attackerLostServer,
      targetTileIndex: targetProduct.tileIndex,
      costCents: recoveryCostCents,
      effectiveFromRound: nextRound,
      shielded: true,
    },
    createdAt,
  });

  appendAuditLog(session, {
    actorId: params.companyId,
    role: ctx.role,
    action: 'SERVER_RECOVERED_SHIELDED',
    reason: upgrade.reason,
    metadata: {
      upgradeId: upgrade.id,
      codeUsed: upgrade.codeUsed,
      attackerCompanyId,
      attackerLostServer,
      targetTileIndex: targetProduct.tileIndex,
      costCents: recoveryCostCents,
      effectiveFromRound: nextRound,
    },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: {
      upgradeId: upgrade.id,
      codeUsed: upgrade.codeUsed ?? '',
      companyId: params.companyId,
      attackerCompanyId,
      attackerLostServer,
      targetTileIndex: targetProduct.tileIndex,
      targetProductName: targetProduct.name,
      costCents: recoveryCostCents,
      effectiveFromRound: nextRound,
      shielded: true,
    },
    sessionVersion: session.version,
  };
}

export interface PoliceFineResult {
  alert: PoliceAlert;
  paidCashCents: number;
  unpaidReceivableCents: number;
}

/**
 * Issues a mandatory Police fine against a previously detected company (OPEN or IGNORED alert).
 * The Police defines the custom MC amount and chooses WHEN to enforce it (or may choose never to).
 * Payment is mandatory to BANK via balanced double-entry ledger; any unpaid shortfall becomes an OPEN
 * receivable putting the company in default (mora).
 */
export function issuePoliceFine(
  session: GameSession,
  params: {
    alertId: string;
    amountCents: number;
    reason?: string;
  },
  ctx: EngineActionContext
): ActionAck<PoliceFineResult> {
  if (ctx.role !== 'POLICE' && ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: tEng(
        session,
        'Solo la Policía o Administración pueden emitir multas policiales.',
        'Only Police or Admin can issue police fines.'
      ),
    };
  }
  if (session.paused) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SESSION_PAUSED',
      error: tEng(session, 'La sesión está en pausa.', 'The session is paused.'),
    };
  }
  if (session.phase === 'LOBBY' || session.phase === 'FINISHED') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_PHASE',
      error: tEng(
        session,
        `No se pueden emitir multas policiales en la fase ${session.phase}.`,
        `Police fines cannot be issued in phase ${session.phase}.`
      ),
    };
  }
  if (!Number.isFinite(params.amountCents) || params.amountCents <= 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_FINE_AMOUNT',
      error: tEng(
        session,
        'El monto de la multa debe ser mayor a 0 MC.',
        'Fine amount must be greater than 0 MC.'
      ),
    };
  }

  session.policeAlerts ??= [];
  const alert = session.policeAlerts.find((a) => a.id === params.alertId);
  if (!alert) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'POLICE_ALERT_NOT_FOUND',
      error: tEng(
        session,
        'No se encontró la alerta policial indicada.',
        'Police alert not found.'
      ),
    };
  }
  if (alert.status === 'FINED') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'ALERT_ALREADY_FINED',
      error: tEng(
        session,
        'Esta alerta policial ya fue multada anteriormente.',
        'This police alert has already been fined.'
      ),
    };
  }

  const createdAt = nowIso(ctx);
  const fineAmountCents = Math.round(params.amountCents);
  const cleanReason =
    params.reason?.trim() ||
    (alert.kind === 'SERVER_HACK_DETECTED'
      ? tEng(
          session,
          `Multa policial por hackeo de servidor (${alert.codeUsed ?? 'SRV'})`,
          `Police fine for server hacking (${alert.codeUsed ?? 'SRV'})`
        )
      : tEng(
          session,
          `Multa policial por infracción ética detectada`,
          `Police fine for detected ethical violation`
        ));
  const desc = `Multa Policial Obligatoria (${COMPANIES[alert.companyId].name}): ${cleanReason} — ${formatMC(fineAmountCents)}`;

  const settled = settleMandatoryObligation(session, {
    roundId: session.currentRoundId,
    phase: session.phase,
    idempotencyKey: `police_fine_${alert.id}`,
    debtorId: alert.companyId,
    beneficiaryId: 'BANK',
    amountCents: fineAmountCents,
    kind: 'POLICE_FINE',
    receivableCategory: 'BANK_PENALTY',
    tileIndex: alert.tileIndex ?? 0,
    description: desc,
    createdAt,
  });

  alert.status = 'FINED';
  alert.finedAmountCents = fineAmountCents;
  alert.paidCashCents = settled.paidCashCents;
  alert.unpaidReceivableCents = settled.unpaidReceivableCents;
  alert.fineReason = cleanReason;
  alert.finedAtRound = session.currentRoundId;
  alert.finedAt = createdAt;
  alert.dismissedAt = null;

  updateInDefaultFlags(session);
  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendEvent(session, {
    type: 'police.fineIssued',
    title: `🚔 Multa Policial — ${COMPANIES[alert.companyId].shortName}`,
    titleEn: `🚔 Police Fine — ${COMPANIES[alert.companyId].shortName}`,
    detail: `La Policía detectó a ${COMPANIES[alert.companyId].name} y emitió una multa obligatoria de ${formatMC(fineAmountCents)}: ${cleanReason}.${
      settled.unpaidReceivableCents > 0
        ? ` (Pagado: ${formatMC(settled.paidCashCents)}, Mora: ${formatMC(settled.unpaidReceivableCents)})`
        : ''
    }`,
    detailEn: `Market Police detected ${COMPANIES[alert.companyId].name} and issued a mandatory fine of ${formatMC(fineAmountCents, true, 'en')}: ${cleanReason}.${
      settled.unpaidReceivableCents > 0
        ? ` (Paid: ${formatMC(settled.paidCashCents, true, 'en')}, Overdue: ${formatMC(settled.unpaidReceivableCents, true, 'en')})`
        : ''
    }`,
    actorId: 'POLICE',
    public: true,
    payload: {
      alertId: alert.id,
      companyId: alert.companyId,
      amountCents: fineAmountCents,
      paidCashCents: settled.paidCashCents,
      unpaidReceivableCents: settled.unpaidReceivableCents,
    },
    createdAt,
  });

  appendAuditLog(session, {
    actorId: 'POLICE',
    role: ctx.role,
    action: 'POLICE_FINE_ISSUED',
    reason: cleanReason,
    metadata: {
      alertId: alert.id,
      companyId: alert.companyId,
      kind: alert.kind,
      amountCents: fineAmountCents,
      paidCashCents: settled.paidCashCents,
      unpaidReceivableCents: settled.unpaidReceivableCents,
    },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: {
      alert,
      paidCashCents: settled.paidCashCents,
      unpaidReceivableCents: settled.unpaidReceivableCents,
    },
    sessionVersion: session.version,
  };
}

/**
 * Issues a direct, discretionary mandatory Police fine against ANY company —
 * without requiring a prior detection alert or mandatory reason.
 */
export function issueDirectPoliceFine(
  session: GameSession,
  params: {
    companyId: CompanyId;
    amountCents: number;
    reason?: string;
  },
  ctx: EngineActionContext
): ActionAck<PoliceFineResult> {
  if (ctx.role !== 'POLICE' && ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: tEng(
        session,
        'Solo la Policía o Administración pueden emitir multas policiales.',
        'Only Police or Admin can issue police fines.'
      ),
    };
  }
  if (session.paused) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SESSION_PAUSED',
      error: tEng(session, 'La sesión está en pausa.', 'The session is paused.'),
    };
  }
  if (session.phase === 'LOBBY' || session.phase === 'FINISHED') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_PHASE',
      error: tEng(
        session,
        `No se pueden emitir multas policiales en la fase ${session.phase}.`,
        `Police fines cannot be issued in phase ${session.phase}.`
      ),
    };
  }
  if (!COMPANY_IDS.includes(params.companyId)) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_COMPANY',
      error: tEng(session, 'Empresa inválida.', 'Invalid company.'),
    };
  }
  if (!Number.isFinite(params.amountCents) || params.amountCents <= 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_FINE_AMOUNT',
      error: tEng(
        session,
        'El monto de la multa debe ser mayor a 0 MC.',
        'Fine amount must be greater than 0 MC.'
      ),
    };
  }

  const createdAt = nowIso(ctx);
  const fineAmountCents = Math.round(params.amountCents);
  const customReason = params.reason?.trim() || null;
  const displayReason =
    customReason ||
    tEng(
      session,
      'Multa directa emitida por la Policía del Mercado',
      'Direct fine issued by Market Police'
    );
  const alertId = makeId('pol');
  const compName = COMPANIES[params.companyId].name;
  const desc = `Multa Policial Directa (${compName}): ${displayReason} — ${formatMC(fineAmountCents)}`;

  const settled = settleMandatoryObligation(session, {
    roundId: session.currentRoundId,
    phase: session.phase,
    idempotencyKey: `police_direct_fine_${alertId}`,
    debtorId: params.companyId,
    beneficiaryId: 'BANK',
    amountCents: fineAmountCents,
    kind: 'POLICE_FINE',
    receivableCategory: 'BANK_PENALTY',
    tileIndex: session.teams[params.companyId]?.position ?? 0,
    description: desc,
    createdAt,
  });

  const alert: PoliceAlert = {
    id: alertId,
    sessionId: session.id,
    roundId: session.currentRoundId,
    companyId: params.companyId,
    kind: 'DIRECT_FINE',
    tileIndex: session.teams[params.companyId]?.position ?? 0,
    title: '⚖️ Multa Directa de Policía',
    titleEn: '⚖️ Direct Police Fine',
    detail: customReason
      ? `La Policía del Mercado emitió una multa obligatoria directa a ${compName}: ${customReason}.`
      : `La Policía del Mercado emitió una multa obligatoria directa a ${compName}.`,
    detailEn: customReason
      ? `Market Police issued a direct mandatory fine to ${compName}: ${customReason}.`
      : `Market Police issued a direct mandatory fine to ${compName}.`,
    status: 'FINED',
    finedAmountCents: fineAmountCents,
    paidCashCents: settled.paidCashCents,
    unpaidReceivableCents: settled.unpaidReceivableCents,
    fineReason: customReason,
    finedAtRound: session.currentRoundId,
    finedAt: createdAt,
    dismissedAt: null,
    createdAt,
  };

  session.policeAlerts ??= [];
  session.policeAlerts.push(alert);

  updateInDefaultFlags(session);
  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendEvent(session, {
    type: 'police.fineIssued',
    title: `🚔 Multa Policial Directa — ${COMPANIES[params.companyId].shortName}`,
    titleEn: `🚔 Direct Police Fine — ${COMPANIES[params.companyId].shortName}`,
    detail: `La Policía emitió una multa obligatoria de ${formatMC(fineAmountCents)} a ${compName}${
      customReason ? `: ${customReason}` : ''
    }.${
      settled.unpaidReceivableCents > 0
        ? ` (Pagado: ${formatMC(settled.paidCashCents)}, Mora: ${formatMC(settled.unpaidReceivableCents)})`
        : ''
    }`,
    detailEn: `Market Police issued a direct mandatory fine of ${formatMC(fineAmountCents, true, 'en')} to ${compName}${
      customReason ? `: ${customReason}` : ''
    }.${
      settled.unpaidReceivableCents > 0
        ? ` (Paid: ${formatMC(settled.paidCashCents, true, 'en')}, Overdue: ${formatMC(settled.unpaidReceivableCents, true, 'en')})`
        : ''
    }`,
    actorId: 'POLICE',
    public: true,
    payload: {
      alertId: alert.id,
      companyId: alert.companyId,
      kind: 'DIRECT_FINE',
      amountCents: fineAmountCents,
      paidCashCents: settled.paidCashCents,
      unpaidReceivableCents: settled.unpaidReceivableCents,
    },
    createdAt,
  });

  appendAuditLog(session, {
    actorId: 'POLICE',
    role: ctx.role,
    action: 'POLICE_DIRECT_FINE_ISSUED',
    reason: displayReason,
    metadata: {
      alertId: alert.id,
      companyId: alert.companyId,
      kind: 'DIRECT_FINE',
      amountCents: fineAmountCents,
      paidCashCents: settled.paidCashCents,
      unpaidReceivableCents: settled.unpaidReceivableCents,
    },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: {
      alert,
      paidCashCents: settled.paidCashCents,
      unpaidReceivableCents: settled.unpaidReceivableCents,
    },
    sessionVersion: session.version,
  };
}

/**
 * Archives (marks IGNORED) or reopens an unfined Police alert.
 * Archiving NEVER removes the Police's option to issue a fine on that alert later!
 */
export function archivePoliceAlert(
  session: GameSession,
  params: { alertId: string; reopen?: boolean },
  ctx: EngineActionContext
): ActionAck<PoliceAlert> {
  if (ctx.role !== 'POLICE' && ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo la Policía o Administración pueden gestionar alertas policiales.',
    };
  }
  session.policeAlerts ??= [];
  const alert = session.policeAlerts.find((a) => a.id === params.alertId);
  if (!alert) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'POLICE_ALERT_NOT_FOUND',
      error: 'No se encontró la alerta policial.',
    };
  }
  if (alert.status === 'FINED') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'ALERT_ALREADY_FINED',
      error: 'No se puede archivar una alerta que ya fue multada.',
    };
  }

  const createdAt = nowIso(ctx);
  if (params.reopen) {
    alert.status = 'OPEN';
    alert.dismissedAt = null;
  } else {
    alert.status = 'IGNORED';
    alert.dismissedAt = createdAt;
  }
  session.version += 1;
  session.updatedAt = createdAt;

  return {
    ok: true,
    requestId: ctx.requestId,
    data: alert,
    sessionVersion: session.version,
  };
}

export function decideServerUpgrade(
  session: GameSession,
  params: { upgradeId: string; decision: 'APPROVE' | 'REJECT'; reason?: string },
  ctx: EngineActionContext
): ActionAck<ServerUpgrade> {
  if (ctx.role !== 'BANK' && ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo la Banca o Administración pueden decidir solicitudes de infraestructura.',
    };
  }
  const upgrade = session.serverUpgrades.find((u) => u.id === params.upgradeId);
  if (!upgrade || upgrade.status !== 'PENDING_BANK') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'UPGRADE_NOT_PENDING',
      error: 'La solicitud de servidor no existe o ya fue procesada.',
    };
  }

  const createdAt = nowIso(ctx);
  const team = session.teams[upgrade.companyId];
  const product = session.products[upgrade.tileIndex];

  team.reservedCashCents = Math.max(0, team.reservedCashCents - upgrade.costCents);
  upgrade.decidedAt = createdAt;
  upgrade.reason = params.reason;

  if (params.decision === 'REJECT') {
    upgrade.status = 'REJECTED';
    if (upgrade.codeUsed && Array.isArray(session.usedServerCodes)) {
      session.usedServerCodes = session.usedServerCodes.filter((c) => c !== upgrade.codeUsed);
    }
    if (upgrade.discountAppliedCents > 0) {
      team.hasCapitalMarketDiscountThisRound = true;
    }
    appendEvent(session, {
      type: 'server.rejected',
      title: `Servidor Rechazado — ${product.name}`,
      detail: `Banca rechazó la solicitud de servidor de ${COMPANIES[upgrade.companyId].name}.`,
      actorId: 'BANK',
      createdAt,
    });
  } else {
    if (
      product.servers + product.pendingServersNextRound >=
      session.rules.maxServersPerProduct
    ) {
      upgrade.status = 'REJECTED';
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'MAX_SERVERS_REACHED',
        error: 'El producto ya alcanzó el máximo de servidores.',
      };
    }
    if (team.cashCents < upgrade.costCents) {
      upgrade.status = 'REJECTED';
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'INSUFFICIENT_FUNDS',
        error: 'El equipo ya no dispone de efectivo suficiente.',
      };
    }

    upgrade.status = 'APPROVED';
    product.pendingServersNextRound += 1;

    postJournalEntry(session, {
      roundId: session.currentRoundId,
      phase: session.phase,
      idempotencyKey: `srv_buy_${upgrade.id}`,
      actorId: 'BANK',
      kind: 'SERVER_PURCHASE',
      description: `Banca aprueba servidor en ${product.name} para ${COMPANIES[upgrade.companyId].name} (${formatMC(upgrade.costCents)})`,
      createdAt,
      lines: [
        {
          ownerId: upgrade.companyId,
          accountType: 'CASH',
          debitCents: 0,
          creditCents: upgrade.costCents,
          memo: `Compra servidor ${product.name}`,
        },
        {
          ownerId: upgrade.companyId,
          accountType: 'EXPENSE',
          debitCents: upgrade.costCents,
          creditCents: 0,
          memo: `Infraestructura ${product.name}`,
        },
        {
          ownerId: 'BANK',
          accountType: 'CASH',
          debitCents: upgrade.costCents,
          creditCents: 0,
          memo: `Venta servidor ${product.name}`,
        },
        {
          ownerId: 'BANK',
          accountType: 'REVENUE',
          debitCents: 0,
          creditCents: upgrade.costCents,
          memo: `Ingreso servidor ${product.name}`,
        },
      ],
    });

    appendEvent(session, {
      type: 'server.purchased',
      title: `Servidor Aprobado en ${product.name}`,
      detail: `Banca aprobó el servidor de ${COMPANIES[upgrade.companyId].name} en ${product.name} (efectivo Ronda ${upgrade.effectiveFromRound}).`,
      actorId: 'BANK',
      createdAt,
    });
  }

  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  return {
    ok: true,
    requestId: ctx.requestId,
    data: upgrade,
    sessionVersion: session.version,
  };
}

export function createShareOffer(
  session: GameSession,
  params: {
    buyerCompanyId: CompanyId;
    sellerCompanyId: CompanyId;
    tileIndex: number;
    priceCents: number;
    expiresAtRound?: number;
  },
  ctx: EngineActionContext
): ActionAck<Offer> {
  const authErr = verifyTeamOperator(session, ctx, params.buyerCompanyId);
  if (authErr) return authErr as ActionAck<Offer>;

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<Offer>;

  const existingPendingOffer = session.offers.find(
    (o) =>
      o.buyerCompanyId === params.buyerCompanyId &&
      (o.status === 'PENDING' || o.status === 'COUNTERED')
  );
  if (existingPendingOffer) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'OFFER_ALREADY_PENDING',
      error:
        'Ya tienes una oferta de compra pendiente de respuesta. Debes esperar respuesta o el cierre de la ventana de inversión.',
    };
  }

  const existingRoundOffer = session.offers.find(
    (o) =>
      o.buyerCompanyId === params.buyerCompanyId &&
      o.roundCreated === session.currentRoundId
  );
  if (existingRoundOffer) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'OFFER_ROUND_LIMIT_REACHED',
      error: `Solo se permite 1 oferta de compra por ronda habilitada (Ronda ${session.currentRoundId}). Espera a la próxima fase de inversión para enviar otra.`,
    };
  }

  if (params.buyerCompanyId === params.sellerCompanyId) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SELF_OFFER_INVALID',
      error: 'No puedes enviar una oferta de compra a tu propia empresa.',
    };
  }

  const buyer = session.teams[params.buyerCompanyId];
  if (buyer.inDefault) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'TEAM_IN_DEFAULT',
      error: 'Tu empresa tiene obligaciones en mora y no puede ofertar compras voluntarias.',
    };
  }

  const product = session.products[params.tileIndex];
  if (!product || !product.active) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'PRODUCT_INACTIVE',
      error: 'Solo se pueden negociar derechos del 25% sobre productos activos.',
    };
  }

  const isPrimarySale = params.sellerCompanyId === product.founderCompanyId;
  if (!isPrimarySale && !session.rules.allowSecondaryResale) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SECONDARY_RESALE_DISABLED',
      error: 'La reventa secundaria entre inversores está desactivada en las reglas de esta sesión.',
    };
  }

  const sellerBlocks = product.blocks.filter(
    (b) => b.ownerCompanyId === params.sellerCompanyId
  );
  if (sellerBlocks.length === 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'SELLER_HAS_NO_BLOCKS',
      error: `${COMPANIES[params.sellerCompanyId].name} no posee bloques del 25% disponibles en ${product.name}.`,
    };
  }

  if (params.priceCents <= 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_PRICE',
      error: 'El precio de la oferta debe ser mayor a 0 MC.',
    };
  }

  const availableCash = buyer.cashCents - buyer.reservedCashCents;
  if (availableCash < params.priceCents) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INSUFFICIENT_FUNDS',
      error: `Efectivo disponible insuficiente para respaldar la oferta (${formatMC(availableCash)} < ${formatMC(params.priceCents)}).`,
    };
  }

  const createdAt = nowIso(ctx);
  buyer.reservedCashCents += params.priceCents;

  const offer: Offer = {
    id: makeId('off'),
    sessionId: session.id,
    roundCreated: session.currentRoundId,
    expiresAtRound: session.currentRoundId,
    tileIndex: params.tileIndex,
    blockIndex: null,
    buyerCompanyId: params.buyerCompanyId,
    sellerCompanyId: params.sellerCompanyId,
    priceCents: params.priceCents,
    status: 'PENDING',
    counterOfferPriceCents: null,
    effectiveFromRound: null,
    transferType: isPrimarySale ? 'PRIMARY_SALE' : 'SECONDARY_SALE',
    version: 1,
    createdAt,
    updatedAt: createdAt,
  };

  session.offers.push(offer);
  session.version += 1;
  session.updatedAt = createdAt;

  appendEvent(session, {
    type: 'offer.created',
    title: `Oferta Privada de Participación`,
    detail: `${COMPANIES[params.buyerCompanyId].name} envió oferta por 25% de ${product.name} a ${COMPANIES[params.sellerCompanyId].name}.`,
    actorId: params.buyerCompanyId,
    public: false,
    payload: { offerId: offer.id, tileIndex: params.tileIndex },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: offer,
    sessionVersion: session.version,
  };
}

export function respondToShareOffer(
  session: GameSession,
  params: {
    offerId: string;
    actorCompanyId: CompanyId;
    decision: 'ACCEPT' | 'REJECT' | 'COUNTER';
    counterPriceCents?: number;
  },
  ctx: EngineActionContext
): ActionAck<Offer> {
  const authErr = verifyTeamOperator(session, ctx, params.actorCompanyId);
  if (authErr) return authErr as ActionAck<Offer>;

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<Offer>;

  const offer = session.offers.find((o) => o.id === params.offerId);
  if (!offer) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'OFFER_NOT_FOUND',
      error: 'La oferta no existe.',
    };
  }

  if (offer.status !== 'PENDING' && offer.status !== 'COUNTERED') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'OFFER_ALREADY_CLOSED',
      error: `La oferta ya fue procesada (${offer.status}).`,
    };
  }

  const expectedResponder =
    offer.status === 'PENDING' ? offer.sellerCompanyId : offer.buyerCompanyId;
  if (params.actorCompanyId !== expectedResponder) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_OFFER_RESPONDER',
      error: 'No eres el destinatario activo de esta oferta.',
    };
  }

  const createdAt = nowIso(ctx);
  const buyer = session.teams[offer.buyerCompanyId];
  const product = session.products[offer.tileIndex];

  if (params.decision === 'REJECT') {
    if (offer.status === 'PENDING') {
      buyer.reservedCashCents = Math.max(0, buyer.reservedCashCents - offer.priceCents);
    }
    offer.status = 'REJECTED';
    offer.version += 1;
    offer.updatedAt = createdAt;
    session.version += 1;
    session.updatedAt = createdAt;
    return {
      ok: true,
      requestId: ctx.requestId,
      data: offer,
      sessionVersion: session.version,
    };
  }

  if (params.decision === 'COUNTER') {
    if (offer.status !== 'PENDING' || !params.counterPriceCents || params.counterPriceCents <= 0) {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'INVALID_COUNTER_OFFER',
        error: 'Debes indicar un precio válido para contraofertar.',
      };
    }
    buyer.reservedCashCents = Math.max(0, buyer.reservedCashCents - offer.priceCents);
    offer.status = 'COUNTERED';
    offer.counterOfferPriceCents = params.counterPriceCents;
    offer.priceCents = params.counterPriceCents;
    offer.version += 1;
    offer.updatedAt = createdAt;
    session.version += 1;
    session.updatedAt = createdAt;
    return {
      ok: true,
      requestId: ctx.requestId,
      data: offer,
      sessionVersion: session.version,
    };
  }

  if (offer.status === 'PENDING') {
    buyer.reservedCashCents = Math.max(0, buyer.reservedCashCents - offer.priceCents);
  }

  if (buyer.inDefault) {
    offer.status = 'REJECTED';
    offer.version += 1;
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'BUYER_IN_DEFAULT',
      error: 'El comprador entró en mora y no puede completar la adquisición.',
    };
  }

  const availableBuyerCash = buyer.cashCents - buyer.reservedCashCents;
  if (availableBuyerCash < offer.priceCents) {
    offer.status = 'REJECTED';
    offer.version += 1;
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INSUFFICIENT_BUYER_FUNDS',
      error: 'El comprador no dispone de efectivo libre suficiente.',
    };
  }

  const sellerBlocks = product.blocks
    .filter((b) => b.ownerCompanyId === offer.sellerCompanyId)
    .sort((a, b) => b.blockIndex - a.blockIndex);

  if (sellerBlocks.length === 0) {
    offer.status = 'REJECTED';
    offer.version += 1;
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'BLOCK_NO_LONGER_AVAILABLE',
      error: 'El vendedor ya no dispone de bloques del 25% para transferir.',
    };
  }

  const targetBlock = sellerBlocks[0];
  const nextRound = session.currentRoundId + 1;

  postJournalEntry(session, {
    roundId: session.currentRoundId,
    phase: 'INVEST',
    idempotencyKey: `share_sale_${offer.id}`,
    actorId: params.actorCompanyId,
    kind: 'SHARE_SALE',
    description: `Transferencia 25% de ${product.name} (Bloque #${targetBlock.blockIndex + 1}, ${offer.transferType === 'PRIMARY_SALE' ? 'Emisión Primaria' : 'Mercado Secundario'}): ${COMPANIES[offer.buyerCompanyId].name} paga ${formatMC(offer.priceCents)} a ${COMPANIES[offer.sellerCompanyId].name} (efectivo Ronda ${nextRound})`,
    createdAt,
    lines: [
      {
        ownerId: offer.buyerCompanyId,
        accountType: 'CASH',
        debitCents: 0,
        creditCents: offer.priceCents,
        memo: `Compra 25% de ${product.name} a ${COMPANIES[offer.sellerCompanyId].name}`,
      },
      {
        ownerId: offer.buyerCompanyId,
        accountType: 'EXPENSE',
        debitCents: offer.priceCents,
        creditCents: 0,
        memo: `Inversión en bloque 25% de ${product.name}`,
      },
      {
        ownerId: offer.sellerCompanyId,
        accountType: 'CASH',
        debitCents: offer.priceCents,
        creditCents: 0,
        memo: `Venta 25% de ${product.name} a ${COMPANIES[offer.buyerCompanyId].name}`,
      },
      {
        ownerId: offer.sellerCompanyId,
        accountType: 'REVENUE',
        debitCents: 0,
        creditCents: offer.priceCents,
        memo: `Ingreso venta 25% de ${product.name}`,
      },
    ],
  });

  targetBlock.ownerCompanyId = offer.buyerCompanyId;
  targetBlock.effectiveFromRound = nextRound;
  targetBlock.acquiredPriceCents = offer.priceCents;
  targetBlock.transferType = offer.transferType;
  targetBlock.updatedAt = createdAt;

  product.lastMarketBlockPriceCents = offer.priceCents;

  offer.status = 'ACCEPTED';
  offer.blockIndex = targetBlock.blockIndex;
  offer.effectiveFromRound = nextRound;
  offer.version += 1;
  offer.updatedAt = createdAt;

  const remainingSellerBlocks = product.blocks.filter(
    (b) => b.ownerCompanyId === offer.sellerCompanyId
  ).length;
  if (remainingSellerBlocks === 0) {
    for (const other of session.offers) {
      if (
        other.id !== offer.id &&
        other.tileIndex === offer.tileIndex &&
        other.sellerCompanyId === offer.sellerCompanyId &&
        (other.status === 'PENDING' || other.status === 'COUNTERED')
      ) {
        if (other.status === 'PENDING') {
          const otherBuyer = session.teams[other.buyerCompanyId];
          otherBuyer.reservedCashCents = Math.max(
            0,
            otherBuyer.reservedCashCents - other.priceCents
          );
        }
        other.status = 'REJECTED';
        other.version += 1;
        other.updatedAt = createdAt;
      }
    }
  }

  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendEvent(session, {
    type: 'share.transferred',
    title: `Participación 25% Transferida — ${product.name}`,
    detail: `${COMPANIES[offer.buyerCompanyId].name} adquirió un bloque del 25% de ${product.name} a ${COMPANIES[offer.sellerCompanyId].name} por ${formatMC(offer.priceCents)} (efectivo Ronda ${nextRound}).`,
    actorId: params.actorCompanyId,
    public: true,
    payload: {
      tileIndex: product.tileIndex,
      blockIndex: targetBlock.blockIndex,
      buyerCompanyId: offer.buyerCompanyId,
      sellerCompanyId: offer.sellerCompanyId,
      priceCents: offer.priceCents,
      effectiveFromRound: nextRound,
      transferType: offer.transferType,
    },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: offer,
    sessionVersion: session.version,
  };
}

export function requestBankLoan(
  session: GameSession,
  params: { companyId: CompanyId; principalCents: number },
  ctx: EngineActionContext
): ActionAck<Loan> {
  const authErr = verifyTeamOperator(session, ctx, params.companyId);
  if (authErr) return authErr as ActionAck<Loan>;

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<Loan>;

  const existingPendingLoan = session.loans.find(
    (l) => l.borrowerCompanyId === params.companyId && l.status === 'PENDING'
  );
  if (existingPendingLoan) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'LOAN_ALREADY_PENDING',
      error:
        'Ya tienes una solicitud de préstamo pendiente de respuesta de la Banca. Debes esperar respuesta o el cierre de la ventana de inversión.',
    };
  }

  const existingRoundLoan = session.loans.find(
    (l) =>
      l.borrowerCompanyId === params.companyId &&
      l.roundRequested === session.currentRoundId
  );
  if (existingRoundLoan) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'LOAN_ROUND_LIMIT_REACHED',
      error: `Solo se permite 1 solicitud de préstamo por ronda habilitada (Ronda ${session.currentRoundId}). Espera a la próxima fase de inversión para solicitar otro.`,
    };
  }

  if (
    params.principalCents < session.rules.loanMinPrincipalCents ||
    params.principalCents > session.rules.loanMaxPrincipalCents
  ) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'LOAN_AMOUNT_OUT_OF_RANGE',
      error: `El principal del préstamo debe estar entre ${formatMC(session.rules.loanMinPrincipalCents)} y ${formatMC(session.rules.loanMaxPrincipalCents)}.`,
    };
  }

  const feeCents = Math.round((params.principalCents * session.rules.loanFeeBps) / 10000);
  const totalDueCents = params.principalCents + feeCents;
  const createdAt = nowIso(ctx);

  const loan: Loan = {
    id: makeId('ln'),
    sessionId: session.id,
    borrowerCompanyId: params.companyId,
    principalCents: params.principalCents,
    feeCents,
    totalDueCents,
    remainingDueCents: totalDueCents,
    roundRequested: session.currentRoundId,
    roundApproved: null,
    dueRound: null,
    status: 'PENDING',
    createdAt,
    updatedAt: createdAt,
  };

  session.loans.push(loan);
  session.version += 1;
  session.updatedAt = createdAt;

  appendEvent(session, {
    type: 'loan.requested',
    title: `Solicitud de Préstamo — ${COMPANIES[params.companyId].name}`,
    detail: `${COMPANIES[params.companyId].name} solicitó préstamo de ${formatMC(params.principalCents)} (total a devolver: ${formatMC(totalDueCents)} en ${session.rules.loanTermRounds} rondas).`,
    actorId: params.companyId,
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: loan,
    sessionVersion: session.version,
  };
}

export function decideBankLoan(
  session: GameSession,
  params: { loanId: string; decision: 'APPROVE' | 'REJECT'; reason?: string },
  ctx: EngineActionContext
): ActionAck<Loan> {
  if (ctx.role !== 'BANK' && ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo la Banca o Administración pueden autorizar préstamos.',
    };
  }

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<Loan>;

  const loan = session.loans.find((l) => l.id === params.loanId);
  if (!loan || loan.status !== 'PENDING') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'LOAN_NOT_PENDING',
      error: 'La solicitud de préstamo no existe o ya fue decidida.',
    };
  }

  const createdAt = nowIso(ctx);
  loan.reason = params.reason;
  loan.updatedAt = createdAt;

  if (params.decision === 'REJECT') {
    loan.status = 'REJECTED';
    session.version += 1;
    session.updatedAt = createdAt;
    appendEvent(session, {
      type: 'loan.rejected',
      title: `Préstamo Rechazado — ${COMPANIES[loan.borrowerCompanyId].name}`,
      detail: `La Banca rechazó la solicitud de préstamo de ${COMPANIES[loan.borrowerCompanyId].name}.`,
      actorId: 'BANK',
      createdAt,
    });
    return {
      ok: true,
      requestId: ctx.requestId,
      data: loan,
      sessionVersion: session.version,
    };
  }

  if (session.bankCashCents < loan.principalCents) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'BANK_INSUFFICIENT_RESERVE',
      error: `La Banca no dispone de reserva líquida suficiente (${formatMC(session.bankCashCents)} < ${formatMC(loan.principalCents)}).`,
    };
  }

  loan.status = 'ACTIVE';
  loan.roundApproved = session.currentRoundId;
  loan.dueRound = session.currentRoundId + session.rules.loanTermRounds;

  postJournalEntry(session, {
    roundId: session.currentRoundId,
    phase: session.phase,
    idempotencyKey: `loan_disburse_${loan.id}`,
    actorId: 'BANK',
    kind: 'LOAN_DISBURSEMENT',
    description: `Desembolso préstamo ${loan.id} a ${COMPANIES[loan.borrowerCompanyId].name}: principal ${formatMC(loan.principalCents)}, comisión ${formatMC(loan.feeCents)}, vencimiento Ronda ${loan.dueRound}`,
    createdAt,
    lines: [
      {
        ownerId: 'BANK',
        accountType: 'LOAN_RECEIVABLE',
        debitCents: loan.totalDueCents,
        creditCents: 0,
        memo: `Préstamo por cobrar a ${COMPANIES[loan.borrowerCompanyId].name}`,
      },
      {
        ownerId: 'BANK',
        accountType: 'CASH',
        debitCents: 0,
        creditCents: loan.principalCents,
        memo: `Desembolso principal a ${COMPANIES[loan.borrowerCompanyId].name}`,
      },
      {
        ownerId: 'BANK',
        accountType: 'REVENUE',
        debitCents: 0,
        creditCents: loan.feeCents,
        memo: `Comisión financiera 10% préstamo`,
      },
      {
        ownerId: loan.borrowerCompanyId,
        accountType: 'CASH',
        debitCents: loan.principalCents,
        creditCents: 0,
        memo: `Recepción préstamo bancario`,
      },
      {
        ownerId: loan.borrowerCompanyId,
        accountType: 'EXPENSE',
        debitCents: loan.feeCents,
        creditCents: 0,
        memo: `Costo financiero 10% préstamo`,
      },
      {
        ownerId: loan.borrowerCompanyId,
        accountType: 'LOAN_PAYABLE',
        debitCents: 0,
        creditCents: loan.totalDueCents,
        memo: `Obligación préstamo bancario (vence Ronda ${loan.dueRound})`,
      },
    ],
  });

  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendAuditLog(session, {
    actorId: 'BANK',
    role: ctx.role,
    action: 'LOAN_APPROVED',
    reason: params.reason ?? 'Aprobación bancaria estándar',
    metadata: {
      loanId: loan.id,
      borrowerCompanyId: loan.borrowerCompanyId,
      principalCents: loan.principalCents,
      totalDueCents: loan.totalDueCents,
      dueRound: loan.dueRound,
    },
    createdAt,
  });

  appendEvent(session, {
    type: 'loan.approved',
    title: `Préstamo Otorgado a ${COMPANIES[loan.borrowerCompanyId].name}`,
    detail: `Banca desembolsó ${formatMC(loan.principalCents)} (obligación total ${formatMC(loan.totalDueCents)}, vence Ronda ${loan.dueRound}).`,
    actorId: 'BANK',
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: loan,
    sessionVersion: session.version,
  };
}

export function repayBankLoan(
  session: GameSession,
  params: { companyId: CompanyId; loanId: string; amountCents?: number },
  ctx: EngineActionContext
): ActionAck<Loan> {
  if (ctx.role !== 'BANK') {
    const authErr = verifyTeamOperator(session, ctx, params.companyId);
    if (authErr) return authErr as ActionAck<Loan>;
  }

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<Loan>;

  const loan = session.loans.find(
    (l) => l.id === params.loanId && l.borrowerCompanyId === params.companyId
  );
  if (!loan || loan.status !== 'ACTIVE' || loan.remainingDueCents <= 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'LOAN_NOT_ACTIVE',
      error: 'El préstamo no está activo o ya fue amortizado.',
    };
  }

  const team = session.teams[params.companyId];
  const availableCash = team.cashCents - team.reservedCashCents;
  const payAmount = Math.min(
    loan.remainingDueCents,
    params.amountCents ?? loan.remainingDueCents
  );

  if (payAmount <= 0 || availableCash < payAmount) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INSUFFICIENT_FUNDS',
      error: `Efectivo disponible insuficiente para amortizar ${formatMC(payAmount)}.`,
    };
  }

  const createdAt = nowIso(ctx);

  postJournalEntry(session, {
    roundId: session.currentRoundId,
    phase: 'INVEST',
    idempotencyKey: `loan_repay_${loan.id}_${session.journalEntries.length + 1}`,
    actorId: params.companyId,
    kind: 'LOAN_REPAYMENT',
    description: `${COMPANIES[params.companyId].name} amortiza préstamo bancario por ${formatMC(payAmount)}`,
    createdAt,
    lines: [
      {
        ownerId: params.companyId,
        accountType: 'LOAN_PAYABLE',
        debitCents: payAmount,
        creditCents: 0,
        memo: `Amortización préstamo ${loan.id}`,
      },
      {
        ownerId: params.companyId,
        accountType: 'CASH',
        debitCents: 0,
        creditCents: payAmount,
        memo: `Pago amortización a Banca`,
      },
      {
        ownerId: 'BANK',
        accountType: 'CASH',
        debitCents: payAmount,
        creditCents: 0,
        memo: `Cobro amortización préstamo ${loan.id}`,
      },
      {
        ownerId: 'BANK',
        accountType: 'LOAN_RECEIVABLE',
        debitCents: 0,
        creditCents: payAmount,
        memo: `Reducción saldo préstamo ${loan.id}`,
      },
    ],
  });

  loan.remainingDueCents -= payAmount;
  if (loan.remainingDueCents === 0) {
    loan.status = 'REPAID';
  }
  loan.updatedAt = createdAt;

  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendEvent(session, {
    type: 'loan.repaid',
    title: `Amortización de Préstamo — ${COMPANIES[params.companyId].name}`,
    detail: `${COMPANIES[params.companyId].name} pagó ${formatMC(payAmount)} a la Banca (saldo restante: ${formatMC(loan.remainingDueCents)}).`,
    actorId: params.companyId,
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: loan,
    sessionVersion: session.version,
  };
}

export function settleOpenReceivable(
  session: GameSession,
  params: { companyId: CompanyId; receivableId: string },
  ctx: EngineActionContext
): ActionAck<Receivable> {
  if (ctx.role !== 'BANK') {
    const authErr = verifyTeamOperator(session, ctx, params.companyId);
    if (authErr) return authErr as ActionAck<Receivable>;
  }

  const phaseErr = checkPausedOrWrongPhase(session, ctx, 'INVEST');
  if (phaseErr) return phaseErr as ActionAck<Receivable>;

  const rec = session.receivables.find(
    (r) => r.id === params.receivableId && r.debtorCompanyId === params.companyId
  );
  if (!rec || rec.status !== 'OPEN' || rec.remainingAmountCents <= 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'RECEIVABLE_NOT_OPEN',
      error: 'La obligación indicada no existe o ya fue saldada.',
    };
  }

  const team = session.teams[params.companyId];
  const availableCash = team.cashCents - team.reservedCashCents;
  const payAmount = Math.min(availableCash, rec.remainingAmountCents);

  if (payAmount <= 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INSUFFICIENT_FUNDS',
      error: 'No dispones de efectivo libre para abonar a esta deuda.',
    };
  }

  const createdAt = nowIso(ctx);

  postJournalEntry(session, {
    roundId: session.currentRoundId,
    phase: 'INVEST',
    idempotencyKey: `rec_pay_${rec.id}_${session.journalEntries.length + 1}`,
    actorId: params.companyId,
    kind: 'RECEIVABLE_SETTLED',
    description: `${COMPANIES[params.companyId].name} salda obligación pendiente con ${rec.beneficiaryId} por ${formatMC(payAmount)}`,
    createdAt,
    lines: [
      {
        ownerId: params.companyId,
        accountType: 'PAYABLE',
        debitCents: payAmount,
        creditCents: 0,
        memo: `Pago obligación ${rec.id}`,
      },
      {
        ownerId: params.companyId,
        accountType: 'CASH',
        debitCents: 0,
        creditCents: payAmount,
        memo: `Salida efectivo pago deuda ${rec.id}`,
      },
      {
        ownerId: rec.beneficiaryId,
        accountType: 'CASH',
        debitCents: payAmount,
        creditCents: 0,
        memo: `Cobro cuenta por cobrar ${rec.id}`,
      },
      {
        ownerId: rec.beneficiaryId,
        accountType: 'RECEIVABLE',
        debitCents: 0,
        creditCents: payAmount,
        memo: `Cancelación cuenta por cobrar ${rec.id}`,
      },
    ],
  });

  rec.remainingAmountCents -= payAmount;
  if (rec.remainingAmountCents === 0) {
    rec.status = 'PAID';
  }
  rec.updatedAt = createdAt;

  updateInDefaultFlags(session);
  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  appendEvent(session, {
    type: 'receivable.settled',
    title: `Deuda Amortizada — ${COMPANIES[params.companyId].name}`,
    detail: `${COMPANIES[params.companyId].name} abonó ${formatMC(payAmount)} a ${rec.beneficiaryId}.`,
    actorId: params.companyId,
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: rec,
    sessionVersion: session.version,
  };
}

export function closeCurrentRound(
  session: GameSession,
  ctx: EngineActionContext
): ActionAck<{ phase: GamePhase; finished: boolean }> {
  if (session.phase !== 'INVEST' && session.phase !== 'ROUND_CLOSE') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_PHASE',
      error: `No se puede cerrar ronda desde la fase ${session.phase}.`,
    };
  }

  const now = ctx.now ?? new Date();
  const createdAt = now.toISOString();
  const roundId = session.currentRoundId;
  const round = session.rounds[roundId];

  session.phase = 'ROUND_CLOSE';
  if (round) {
    round.phase = 'ROUND_CLOSE';
    round.closedAt = createdAt;
  }

  for (const offer of session.offers) {
    if (
      (offer.status === 'PENDING' || offer.status === 'COUNTERED') &&
      (offer.expiresAtRound <= roundId || offer.roundCreated <= roundId)
    ) {
      if (offer.status === 'PENDING') {
        const buyer = session.teams[offer.buyerCompanyId];
        buyer.reservedCashCents = Math.max(0, buyer.reservedCashCents - offer.priceCents);
      }
      offer.status = 'EXPIRED';
      offer.version += 1;
      offer.updatedAt = createdAt;
      const prodName = session.products[offer.tileIndex]?.name ?? `#${offer.tileIndex}`;
      appendEvent(session, {
        type: 'offer.expired',
        title: `Oferta Expirada sin Respuesta — ${prodName}`,
        detail: `La oferta de ${COMPANIES[offer.buyerCompanyId].name} a ${COMPANIES[offer.sellerCompanyId].name} por 25% de ${prodName} (${formatMC(offer.priceCents)}) expiró al cerrarse la ventana de inversión de la Ronda ${roundId}.`,
        actorId: 'SYSTEM',
        public: false,
        payload: { offerId: offer.id, tileIndex: offer.tileIndex },
        createdAt,
      });
    }
  }

  for (const loan of session.loans) {
    if (loan.status === 'PENDING' && loan.roundRequested <= roundId) {
      loan.status = 'EXPIRED';
      loan.reason = 'Ventana de inversión cerrada sin respuesta de la Banca.';
      loan.updatedAt = createdAt;
      appendEvent(session, {
        type: 'loan.expired',
        title: `Solicitud de Préstamo Expirada — ${COMPANIES[loan.borrowerCompanyId].name}`,
        detail: `La solicitud de préstamo de ${COMPANIES[loan.borrowerCompanyId].name} (${formatMC(loan.principalCents)}) expiró sin respuesta al cerrarse la ventana de inversión de la Ronda ${roundId}.`,
        actorId: 'SYSTEM',
        createdAt,
      });
    }
  }

  for (const upg of session.serverUpgrades) {
    if (upg.status === 'PENDING_BANK' && upg.roundId <= roundId) {
      const team = session.teams[upg.companyId];
      team.reservedCashCents = Math.max(0, team.reservedCashCents - upg.costCents);
      upg.status = 'REJECTED';
      upg.decidedAt = createdAt;
      upg.reason = 'Expiró ventana de inversión sin aprobación manual.';
    }
  }

  for (const cid of COMPANY_IDS) {
    session.teams[cid].reservedCashCents = 0;
  }

  // Auto-settle any unanswered Bank corner invoice dilemmas ethically at round close
  for (const dilemma of session.bankInvoiceDilemmas ?? []) {
    if (dilemma.status === 'PENDING' && dilemma.roundId <= roundId) {
      resolveBankInvoiceDilemma(
        session,
        {
          companyId: dilemma.companyId,
          dilemmaId: dilemma.id,
          decision: 'PAY_ETHICAL',
        },
        {
          ...ctx,
          role: 'ADMIN',
          actorId: 'SYSTEM',
          requestId: `${ctx.requestId}_auto_bank_${dilemma.id}`,
        },
        true
      );
    }
  }

  for (const loan of session.loans) {
    if (loan.status === 'ACTIVE' && loan.dueRound !== null && loan.dueRound <= roundId) {
      const borrower = session.teams[loan.borrowerCompanyId];
      const due = loan.remainingDueCents;
      const paidCash = Math.min(Math.max(0, borrower.cashCents), due);
      const unpaid = due - paidCash;

      const lines: Omit<JournalLine, 'id' | 'entryId' | 'accountId'>[] = [
        {
          ownerId: loan.borrowerCompanyId,
          accountType: 'LOAN_PAYABLE',
          debitCents: due,
          creditCents: 0,
          memo: `Vencimiento préstamo ${loan.id}`,
        },
        {
          ownerId: 'BANK',
          accountType: 'LOAN_RECEIVABLE',
          debitCents: 0,
          creditCents: due,
          memo: `Vencimiento préstamo ${loan.id}`,
        },
      ];

      if (paidCash > 0) {
        lines.push(
          {
            ownerId: loan.borrowerCompanyId,
            accountType: 'CASH',
            debitCents: 0,
            creditCents: paidCash,
            memo: `Cobro al vencimiento préstamo ${loan.id}`,
          },
          {
            ownerId: 'BANK',
            accountType: 'CASH',
            debitCents: paidCash,
            creditCents: 0,
            memo: `Cobro al vencimiento préstamo ${loan.id}`,
          }
        );
      }

      if (unpaid > 0) {
        lines.push(
          {
            ownerId: loan.borrowerCompanyId,
            accountType: 'PAYABLE',
            debitCents: 0,
            creditCents: unpaid,
            memo: `Mora por préstamo vencido ${loan.id}`,
          },
          {
            ownerId: 'BANK',
            accountType: 'RECEIVABLE',
            debitCents: unpaid,
            creditCents: 0,
            memo: `Cuenta por cobrar préstamo vencido ${loan.id}`,
          }
        );
      }

      postJournalEntry(session, {
        roundId,
        phase: 'ROUND_CLOSE',
        idempotencyKey: `loan_maturity_${loan.id}_r${roundId}`,
        actorId: 'SYSTEM',
        kind: 'LOAN_REPAYMENT',
        description: `Liquidación al vencimiento de préstamo ${loan.id} (${COMPANIES[loan.borrowerCompanyId].name})`,
        createdAt,
        lines,
      });

      loan.remainingDueCents = 0;
      if (unpaid > 0) {
        loan.status = 'DEFAULTED_TO_RECEIVABLE';
        session.receivables.push({
          id: makeId('rec'),
          sessionId: session.id,
          roundCreated: roundId,
          debtorCompanyId: loan.borrowerCompanyId,
          beneficiaryId: 'BANK',
          category: 'LOAN_MATURITY',
          originalAmountCents: unpaid,
          remainingAmountCents: unpaid,
          status: 'OPEN',
          referenceKey: `loan_maturity_${loan.id}`,
          description: `Saldo impago al vencimiento del préstamo ${loan.id}`,
          createdAt,
          updatedAt: createdAt,
        });
      } else {
        loan.status = 'REPAID';
      }
      loan.updatedAt = createdAt;
    }
  }

  updateInDefaultFlags(session);
  calculateRanking(session);
  verifySessionInvariants(session);

  const shouldFinish =
    session.finishScheduledAfterRound || roundId >= session.rules.maxRounds;

  if (shouldFinish) {
    session.phase = 'FINISHED';
    session.phaseStartedAt = createdAt;
    session.phaseDeadlineAt = null;
    session.pausedRemainingMs = null;
    if (session.gameDeadlineAt) {
      const remGameMs = Math.max(0, new Date(session.gameDeadlineAt).getTime() - now.getTime());
      session.gamePausedRemainingMs = remGameMs;
      session.gameDeadlineAt = null;
    }
    session.display.mode = 'PODIUM';
    session.display.updatedAt = createdAt;
    appendEvent(session, {
      type: 'game.finished',
      title: 'Partida Finalizada — Podio Oficial',
      titleEn: 'Game Finished — Official Podium',
      detail: `Ganador: ${COMPANIES[session.ranking[0].companyId].name} con patrimonio de ${formatMC(session.ranking[0].netWorthCents)}.`,
      detailEn: `Winner: ${COMPANIES[session.ranking[0].companyId].name} with net worth of ${formatMC(session.ranking[0].netWorthCents, true, 'en')}.`,
      actorId: 'SYSTEM',
      createdAt,
    });
  } else {
    session.phaseStartedAt = createdAt;
    session.phaseDeadlineAt = new Date(
      now.getTime() + session.rules.roundClosePhaseSeconds * 1000
    ).toISOString();
    session.pausedRemainingMs = null;
    appendEvent(session, {
      type: 'round.closed',
      title: `Ronda ${roundId} Cerrada`,
      titleEn: `Round ${roundId} Closed`,
      detail: `Invariantes verificados y ranking actualizado. Preparando Ronda ${roundId + 1}.`,
      detailEn: `Invariants verified and ranking updated. Preparing Round ${roundId + 1}.`,
      actorId: 'SYSTEM',
      createdAt,
    });
  }

  session.version += 1;
  session.updatedAt = createdAt;

  return {
    ok: true,
    requestId: ctx.requestId,
    data: { phase: session.phase, finished: shouldFinish },
    sessionVersion: session.version,
  };
}

export function verifySessionInvariants(session: GameSession): void {
  for (const product of Object.values(session.products)) {
    if (product.active) {
      if (product.blocks.length !== 4) {
        throw new Error(
          `Invariant violation: active product ${product.name} has ${product.blocks.length} blocks instead of 4`
        );
      }
      const indices = new Set(product.blocks.map((b) => b.blockIndex));
      if (indices.size !== 4) {
        throw new Error(
          `Invariant violation: duplicate block indices on product ${product.name}`
        );
      }
      if (
        product.servers < 0 ||
        product.pendingServersNextRound < 0 ||
        product.servers + product.pendingServersNextRound >
          session.rules.maxServersPerProduct
      ) {
        throw new Error(
          `Invariant violation: server count out of bounds on ${product.name}`
        );
      }
    } else {
      if (product.blocks.length !== 0 || product.servers !== 0) {
        throw new Error(
          `Invariant violation: inactive product ${product.name} has blocks or servers`
        );
      }
    }
  }

  for (const cid of COMPANY_IDS) {
    if (session.teams[cid].cashCents < 0) {
      throw new Error(`Invariant violation: team ${cid} has negative cash ${session.teams[cid].cashCents}`);
    }
    if (
      session.teams[cid].position < 0 ||
      session.teams[cid].position >= session.tiles.length
    ) {
      throw new Error(
        `Invariant violation: team ${cid} position ${session.teams[cid].position} out of bounds for ${session.tiles.length}-tile board`
      );
    }
  }
  if (session.bankCashCents < 0) {
    throw new Error(`Invariant violation: bank has negative cash ${session.bankCashCents}`);
  }

  let totalInjectedCents = 0;
  for (const entry of session.journalEntries) {
    let d = 0;
    let c = 0;
    for (const line of entry.lines) {
      d += line.debitCents;
      c += line.creditCents;
    }
    if (d !== c) {
      throw new Error(`Invariant violation: unbalanced journal entry ${entry.id}`);
    }
    if (entry.kind === 'OPENING_CAPITAL' || entry.kind === 'BANK_INJECTION') {
      for (const line of entry.lines) {
        if (line.accountType === 'CASH') {
          totalInjectedCents += line.debitCents - line.creditCents;
        }
      }
    }
  }

  const totalCurrentCash =
    session.bankCashCents +
    COMPANY_IDS.reduce((acc, cid) => acc + session.teams[cid].cashCents, 0);

  if (totalCurrentCash !== totalInjectedCents) {
    throw new Error(
      `Invariant violation: cash conservation failed (current=${totalCurrentCash} !== injected=${totalInjectedCents})`
    );
  }
}

export function pauseSession(
  session: GameSession,
  ctx: EngineActionContext
): ActionAck<{ paused: boolean; pausedRemainingMs: number | null }> {
  if (ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede pausar la partida.',
    };
  }
  if (session.paused) {
    return {
      ok: true,
      requestId: ctx.requestId,
      data: { paused: true, pausedRemainingMs: session.pausedRemainingMs },
      sessionVersion: session.version,
    };
  }
  const now = ctx.now ?? new Date();
  const createdAt = now.toISOString();

  if (session.phaseDeadlineAt) {
    const deadlineMs = new Date(session.phaseDeadlineAt).getTime();
    session.pausedRemainingMs = Math.max(0, deadlineMs - now.getTime());
  } else {
    session.pausedRemainingMs = null;
  }

  if (session.gameDeadlineAt) {
    const gameDeadlineMs = new Date(session.gameDeadlineAt).getTime();
    session.gamePausedRemainingMs = Math.max(0, gameDeadlineMs - now.getTime());
    session.gameDeadlineAt = null;
  }

  session.paused = true;
  session.phaseDeadlineAt = null;
  session.version += 1;
  session.updatedAt = createdAt;

  appendEvent(session, {
    type: 'admin.paused',
    title: 'Partida en Pausa',
    detail: `Reloj congelado en fase ${session.phase} (${Math.round((session.pausedRemainingMs ?? 0) / 1000)}s restantes).`,
    actorId: 'ADMIN',
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: { paused: true, pausedRemainingMs: session.pausedRemainingMs },
    sessionVersion: session.version,
  };
}

export function resumeSession(
  session: GameSession,
  ctx: EngineActionContext
): ActionAck<{ paused: boolean; phaseDeadlineAt: string | null }> {
  if (ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede reanudar la partida.',
    };
  }
  if (!session.paused) {
    return {
      ok: true,
      requestId: ctx.requestId,
      data: { paused: false, phaseDeadlineAt: session.phaseDeadlineAt },
      sessionVersion: session.version,
    };
  }

  const now = ctx.now ?? new Date();
  const createdAt = now.toISOString();

  if (session.pausedRemainingMs !== null) {
    session.phaseDeadlineAt = new Date(
      now.getTime() + session.pausedRemainingMs
    ).toISOString();
  }
  if (session.gamePausedRemainingMs !== null) {
    session.gameDeadlineAt = new Date(
      now.getTime() + session.gamePausedRemainingMs
    ).toISOString();
    session.gamePausedRemainingMs = null;
  }
  session.paused = false;
  session.pausedRemainingMs = null;
  session.version += 1;
  session.updatedAt = createdAt;

  appendEvent(session, {
    type: 'admin.resumed',
    title: 'Partida Reanudada',
    detail: `Reloj restaurado en fase ${session.phase}.`,
    actorId: 'ADMIN',
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: { paused: false, phaseDeadlineAt: session.phaseDeadlineAt },
    sessionVersion: session.version,
  };
}

export function extendPhaseTimer(
  session: GameSession,
  extraSeconds: number,
  ctx: EngineActionContext
): ActionAck<{ phaseDeadlineAt: string | null; pausedRemainingMs: number | null }> {
  if (ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede extender el temporizador.',
    };
  }
  const now = ctx.now ?? new Date();
  const createdAt = now.toISOString();
  const extraMs = Math.max(1, extraSeconds) * 1000;

  if (session.paused && session.pausedRemainingMs !== null) {
    session.pausedRemainingMs += extraMs;
  } else if (session.phaseDeadlineAt) {
    const base = Math.max(now.getTime(), new Date(session.phaseDeadlineAt).getTime());
    session.phaseDeadlineAt = new Date(base + extraMs).toISOString();
  }

  session.version += 1;
  session.updatedAt = createdAt;

  appendEvent(session, {
    type: 'admin.timerExtended',
    title: 'Tiempo Extendido',
    detail: `Administración extendió la fase ${session.phase} en +${extraSeconds}s.`,
    actorId: 'ADMIN',
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: {
      phaseDeadlineAt: session.phaseDeadlineAt,
      pausedRemainingMs: session.pausedRemainingMs,
    },
    sessionVersion: session.version,
  };
}

export function setDisplayMode(
  session: GameSession,
  params: {
    mode: DisplayMode;
    cameraMode?: DisplayCameraMode;
    cameraFocusCompanyId?: CompanyId | null;
    announcementTitle?: string;
    announcementBody?: string;
    quality?: GraphicsQuality;
    fallback2D?: boolean;
    reduceMotion?: boolean;
    muted?: boolean;
    qr?: Partial<QrConfig>;
  },
  ctx: EngineActionContext
): ActionAck<GameSession['display']> {
  if (ctx.role !== 'ADMIN' && ctx.role !== 'DISPLAY') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede cambiar el modo de la pantalla de evento.',
    };
  }
  const createdAt = nowIso(ctx);
  session.display.mode = params.mode;
  if (params.cameraMode === 'OVERVIEW') {
    session.display.cameraMode = 'OVERVIEW';
    session.display.cameraFocusCompanyId = null;
  } else if (params.cameraMode === 'FOLLOW_COMPANY') {
    if (params.cameraFocusCompanyId) {
      session.display.cameraMode = 'FOLLOW_COMPANY';
      session.display.cameraFocusCompanyId = params.cameraFocusCompanyId;
    } else if (session.display.cameraFocusCompanyId) {
      session.display.cameraMode = 'FOLLOW_COMPANY';
    } else {
      session.display.cameraMode = 'OVERVIEW';
    }
  } else if (params.cameraFocusCompanyId !== undefined) {
    if (params.cameraFocusCompanyId === null) {
      session.display.cameraMode = 'OVERVIEW';
      session.display.cameraFocusCompanyId = null;
    } else {
      session.display.cameraMode = 'FOLLOW_COMPANY';
      session.display.cameraFocusCompanyId = params.cameraFocusCompanyId;
    }
  }
  if (params.announcementTitle !== undefined) {
    session.display.announcementTitle = params.announcementTitle;
  }
  if (params.announcementBody !== undefined) {
    session.display.announcementBody = params.announcementBody;
  }
  if (params.quality !== undefined) {
    session.display.quality = params.quality;
  }
  if (params.fallback2D !== undefined) {
    session.display.fallback2D = params.fallback2D;
  }
  if (params.reduceMotion !== undefined) {
    session.display.reduceMotion = params.reduceMotion;
  }
  if (params.muted !== undefined) {
    session.display.muted = params.muted;
  }
  if (params.qr !== undefined) {
    const currentQr = normalizeQrConfig(session.display.qr);
    session.display.qr = normalizeQrConfig({ ...currentQr, ...params.qr });
  }
  session.display.updatedAt = createdAt;
  session.version += 1;
  session.updatedAt = createdAt;

  return {
    ok: true,
    requestId: ctx.requestId,
    data: session.display,
    sessionVersion: session.version,
  };
}

export function updateQrConfig(
  session: GameSession,
  params: {
    patch: Partial<QrConfig>;
    resetToDefaults?: boolean;
  },
  ctx: EngineActionContext
): ActionAck<QrConfig> {
  if (ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede configurar el código QR.',
    };
  }
  const createdAt = nowIso(ctx);
  const previous = normalizeQrConfig(session.display.qr);
  const next = params.resetToDefaults
    ? { ...DEFAULT_QR_CONFIG }
    : normalizeQrConfig({ ...previous, ...params.patch });

  session.display.qr = next;
  session.display.updatedAt = createdAt;
  session.version += 1;
  session.updatedAt = createdAt;

  appendAuditLog(session, {
    actorId: ctx.actorId,
    role: ctx.role,
    action: 'QR_CONFIG_UPDATED',
    reason: params.resetToDefaults
      ? 'Configuración del código QR restaurada a valores por defecto'
      : 'Configuración del código QR actualizada desde /admin',
    metadata: { previous, next },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: next,
    sessionVersion: session.version,
  };
}

export function postAdminCompensatingEntry(
  session: GameSession,
  params: {
    fromActorId: CompanyId | 'BANK';
    toActorId: CompanyId | 'BANK';
    amountCents: number;
    reason: string;
  },
  ctx: EngineActionContext
): ActionAck<JournalEntry> {
  if (ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede registrar asientos compensatorios.',
    };
  }
  if (params.fromActorId === params.toActorId || params.amountCents <= 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INVALID_COMPENSATION',
      error: 'El asiento compensatorio requiere origen y destino distintos y monto positivo.',
    };
  }

  const fromCash =
    params.fromActorId === 'BANK'
      ? session.bankCashCents
      : session.teams[params.fromActorId].cashCents;
  if (fromCash < params.amountCents) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'INSUFFICIENT_FUNDS',
      error: `El origen (${params.fromActorId}) no tiene efectivo suficiente (${formatMC(fromCash)}).`,
    };
  }

  const createdAt = nowIso(ctx);
  const entry = postJournalEntry(session, {
    roundId: session.currentRoundId,
    phase: session.phase,
    idempotencyKey: `admin_comp_${ctx.requestId}`,
    actorId: 'ADMIN',
    kind: 'ADMIN_COMPENSATION',
    description: `Asiento compensatorio Admin: ${params.fromActorId} → ${params.toActorId} (${formatMC(params.amountCents)}) — Motivo: ${params.reason}`,
    createdAt,
    lines: [
      {
        ownerId: params.fromActorId,
        accountType: 'EXPENSE',
        debitCents: params.amountCents,
        creditCents: 0,
        memo: params.reason,
      },
      {
        ownerId: params.fromActorId,
        accountType: 'CASH',
        debitCents: 0,
        creditCents: params.amountCents,
        memo: params.reason,
      },
      {
        ownerId: params.toActorId,
        accountType: 'CASH',
        debitCents: params.amountCents,
        creditCents: 0,
        memo: params.reason,
      },
      {
        ownerId: params.toActorId,
        accountType: 'REVENUE',
        debitCents: 0,
        creditCents: params.amountCents,
        memo: params.reason,
      },
    ],
  });

  appendAuditLog(session, {
    actorId: 'ADMIN',
    role: 'ADMIN',
    action: 'ADMIN_COMPENSATING_ENTRY',
    reason: params.reason,
    metadata: {
      entryId: entry.id,
      fromActorId: params.fromActorId,
      toActorId: params.toActorId,
      amountCents: params.amountCents,
    },
    createdAt,
  });

  appendEvent(session, {
    type: 'ledger.posted',
    title: 'Asiento Compensatorio Registrado',
    detail: `${params.fromActorId} → ${params.toActorId} por ${formatMC(params.amountCents)}. Motivo: ${params.reason}`,
    actorId: 'ADMIN',
    createdAt,
  });

  session.version += 1;
  session.updatedAt = createdAt;
  calculateRanking(session);

  return {
    ok: true,
    requestId: ctx.requestId,
    data: entry,
    sessionVersion: session.version,
  };
}

export function postAdminBankInjection(
  session: GameSession,
  params: { amountCents: number; reason: string },
  ctx: EngineActionContext
): ActionAck<JournalEntry> {
  if (ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede autorizar una inyección de capital a la Banca.',
    };
  }
  const createdAt = nowIso(ctx);
  const entry = postJournalEntry(session, {
    roundId: session.currentRoundId,
    phase: session.phase,
    idempotencyKey: `bank_inject_${ctx.requestId}`,
    actorId: 'ADMIN',
    kind: 'BANK_INJECTION',
    description: `Inyección autorizada de reserva bancaria (+${formatMC(params.amountCents)}) — Motivo: ${params.reason}`,
    createdAt,
    lines: [
      {
        ownerId: 'BANK',
        accountType: 'CASH',
        debitCents: params.amountCents,
        creditCents: 0,
        memo: params.reason,
      },
      {
        ownerId: 'BANK',
        accountType: 'EQUITY',
        debitCents: 0,
        creditCents: params.amountCents,
        memo: params.reason,
      },
    ],
  });

  appendAuditLog(session, {
    actorId: 'ADMIN',
    role: 'ADMIN',
    action: 'BANK_CAPITAL_INJECTION',
    reason: params.reason,
    metadata: { entryId: entry.id, amountCents: params.amountCents },
    createdAt,
  });

  appendEvent(session, {
    type: 'bank.injected',
    title: 'Inyección de Reserva Bancaria',
    detail: `Administración autorizó +${formatMC(params.amountCents)} para la Banca (${params.reason}).`,
    actorId: 'ADMIN',
    createdAt,
  });

  session.version += 1;
  session.updatedAt = createdAt;
  return {
    ok: true,
    requestId: ctx.requestId,
    data: entry,
    sessionVersion: session.version,
  };
}

export function joinTeamParticipant(
  session: GameSession,
  params: { participantId?: string; name: string; companyId: CompanyId },
  now = new Date()
): ActionAck<Participant> {
  const createdAt = now.toISOString();

  if (params.participantId) {
    const existing = session.participants.find((p) => p.id === params.participantId);
    if (existing) {
      existing.connected = true;
      existing.lastSeenAt = createdAt;
      session.version += 1;
      session.updatedAt = createdAt;
      return {
        ok: true,
        requestId: 'rejoin',
        data: existing,
        sessionVersion: session.version,
      };
    }
  }

  const teamMembers = session.participants.filter((p) => p.companyId === params.companyId);
  const existingCaptainId = session.teams[params.companyId].captainParticipantId;
  const hasActiveCaptain = Boolean(
    existingCaptainId && teamMembers.some((p) => p.id === existingCaptainId)
  );
  // First person joining a team without an active captain becomes the sole controlling operator;
  // every subsequent person entering the same team joins as a read-only spectator.
  const isCaptain = !hasActiveCaptain;
  const participant: Participant = {
    id: params.participantId ?? makeId('usr'),
    sessionId: session.id,
    name: params.name.trim(),
    companyId: params.companyId,
    isCaptain,
    connected: true,
    joinedAt: createdAt,
    lastSeenAt: createdAt,
  };

  if (isCaptain) {
    session.teams[params.companyId].captainParticipantId = participant.id;
  }

  session.participants.push(participant);
  session.version += 1;
  session.updatedAt = createdAt;

  appendEvent(session, {
    type: 'participant.joined',
    title: `${participant.name} se unió a ${COMPANIES[params.companyId].name}`,
    detail: isCaptain
      ? 'Designado como Operador Principal (Capitán) del equipo.'
      : 'Conectado como Espectador del equipo (solo lectura).',
    actorId: params.companyId,
    createdAt,
  });

  return {
    ok: true,
    requestId: 'join',
    data: participant,
    sessionVersion: session.version,
  };
}

export function assignTeamCaptain(
  session: GameSession,
  params: { companyId: CompanyId; participantId: string },
  ctx: EngineActionContext
): ActionAck<Participant> {
  if (ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede reasignar el capitán del equipo.',
    };
  }
  const target = session.participants.find(
    (p) => p.id === params.participantId && p.companyId === params.companyId
  );
  if (!target) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'PARTICIPANT_NOT_FOUND',
      error: 'Integrante no encontrado en esa empresa.',
    };
  }

  const createdAt = nowIso(ctx);
  for (const p of session.participants) {
    if (p.companyId === params.companyId) {
      p.isCaptain = p.id === target.id;
    }
  }
  session.teams[params.companyId].captainParticipantId = target.id;
  session.version += 1;
  session.updatedAt = createdAt;

  appendAuditLog(session, {
    actorId: 'ADMIN',
    role: 'ADMIN',
    action: 'CAPTAIN_REASSIGNED',
    reason: `Capitán de ${COMPANIES[params.companyId].name} asignado a ${target.name}`,
    metadata: { companyId: params.companyId, participantId: target.id },
    createdAt,
  });

  return {
    ok: true,
    requestId: ctx.requestId,
    data: target,
    sessionVersion: session.version,
  };
}

/**
 * Audited removal/expulsion of a participant by Admin (Section 2.4).
 * If the removed participant was the team captain, automatically promotes the next remaining member.
 */
export function kickParticipant(
  session: GameSession,
  params: { participantId: string; reason?: string },
  ctx: EngineActionContext
): ActionAck<{ removedId: string; companyId: CompanyId }> {
  if (ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede expulsar participantes.',
    };
  }
  const idx = session.participants.findIndex((p) => p.id === params.participantId);
  if (idx === -1) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'PARTICIPANT_NOT_FOUND',
      error: 'Participante no encontrado.',
    };
  }

  const createdAt = nowIso(ctx);
  const [removed] = session.participants.splice(idx, 1);
  const cid = removed.companyId;
  const remaining = session.participants.filter((p) => p.companyId === cid);

  if (session.teams[cid].captainParticipantId === removed.id) {
    if (remaining.length > 0) {
      remaining[0].isCaptain = true;
      session.teams[cid].captainParticipantId = remaining[0].id;
    } else {
      session.teams[cid].captainParticipantId = null;
    }
  }

  appendAuditLog(session, {
    actorId: 'ADMIN',
    role: 'ADMIN',
    action: 'PARTICIPANT_EXPELLED',
    reason: params.reason || `Expulsión administrativa de ${removed.name}`,
    metadata: { participantId: removed.id, name: removed.name, companyId: cid },
    createdAt,
  });

  session.version += 1;
  session.updatedAt = createdAt;
  return {
    ok: true,
    requestId: ctx.requestId,
    data: { removedId: removed.id, companyId: cid },
    sessionVersion: session.version,
  };
}

/**
 * Allows the organizer to edit a product's name, acquisition price, and base rent in the LOBBY before round 1 starts (Section 1.1).
 */
export function updateProductCatalogItem(
  session: GameSession,
  params: {
    tileIndex: number;
    name?: string;
    priceCents?: number;
    baseRentCents?: number;
  },
  ctx: EngineActionContext
): ActionAck<Product> {
  if (ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede editar el catálogo de productos.',
    };
  }
  if (session.phase !== 'LOBBY' || session.currentRoundId > 0) {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'CATALOG_FROZEN',
      error: 'El catálogo de productos solo puede editarse en el Lobby antes de abrir la Ronda 1.',
    };
  }

  const product = session.products[params.tileIndex];
  const tile = session.tiles[params.tileIndex];
  if (!product || !tile || tile.type !== 'PRODUCT') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'NOT_A_PRODUCT',
      error: 'La casilla seleccionada no corresponde a un producto.',
    };
  }

  const createdAt = nowIso(ctx);
  if (params.name && params.name.trim()) {
    product.name = params.name.trim();
    tile.name = params.name.trim();
  }
  if (params.priceCents !== undefined && params.priceCents > 0) {
    product.priceCents = params.priceCents;
    tile.priceCents = params.priceCents;
  }
  if (params.baseRentCents !== undefined && params.baseRentCents > 0) {
    product.baseRentCents = params.baseRentCents;
    tile.baseRentCents = params.baseRentCents;
  }

  appendAuditLog(session, {
    actorId: 'ADMIN',
    role: 'ADMIN',
    action: 'PRODUCT_CATALOG_UPDATED',
    reason: `Producto #${params.tileIndex} actualizado en Lobby (${product.name})`,
    metadata: {
      tileIndex: params.tileIndex,
      name: product.name,
      priceCents: product.priceCents,
      baseRentCents: product.baseRentCents,
    },
    createdAt,
  });

  session.version += 1;
  session.updatedAt = createdAt;
  return {
    ok: true,
    requestId: ctx.requestId,
    data: product,
    sessionVersion: session.version,
  };
}

export function updateSessionRules(
  session: GameSession,
  patch: Partial<RuleConfig>,
  reason: string,
  ctx: EngineActionContext
): ActionAck<RuleConfig> {
  if (ctx.role !== 'ADMIN') {
    return {
      ok: false,
      requestId: ctx.requestId,
      code: 'FORBIDDEN_ROLE',
      error: 'Solo Administración puede editar parámetros de reglas.',
    };
  }

  const sanitized: Partial<RuleConfig> = { ...patch };

  if (sanitized.maxRounds !== undefined) {
    const parsedMax = Math.round(Number(sanitized.maxRounds));
    const minAllowed = Math.max(1, session.currentRoundId);
    if (!Number.isFinite(parsedMax) || parsedMax < minAllowed || parsedMax > 99) {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'INVALID_MAX_ROUNDS',
        error: `El máximo de rondas debe estar entre ${minAllowed} y 99.`,
      };
    }
    sanitized.maxRounds = parsedMax;
  }

  if (sanitized.maxServersPerProduct !== undefined) {
    const parsedSrv = Math.round(Number(sanitized.maxServersPerProduct));
    const highestInstalled = Object.values(session.products).reduce(
      (max, p) => Math.max(max, p.servers + p.pendingServersNextRound),
      1
    );
    if (!Number.isFinite(parsedSrv) || parsedSrv < highestInstalled || parsedSrv > 6) {
      return {
        ok: false,
        requestId: ctx.requestId,
        code: 'INVALID_MAX_SERVERS',
        error: `El máximo de servidores por producto debe estar entre ${highestInstalled} y 6.`,
      };
    }
    sanitized.maxServersPerProduct = parsedSrv;
  }

  for (const timerKey of [
    'rollPhaseSeconds',
    'moveSettlePhaseSeconds',
    'investPhaseSeconds',
    'roundClosePhaseSeconds',
  ] as const) {
    if (sanitized[timerKey] !== undefined) {
      const parsedSec = Math.round(Number(sanitized[timerKey]));
      if (!Number.isFinite(parsedSec) || parsedSec < 10 || parsedSec > 3600) {
        return {
          ok: false,
          requestId: ctx.requestId,
          code: 'INVALID_TIMER',
          error: 'Los tiempos de fase deben estar entre 10 y 3600 segundos.',
        };
      }
      sanitized[timerKey] = parsedSec;
    }
  }

  const createdAt = nowIso(ctx);
  const inLobby = session.phase === 'LOBBY' && session.currentRoundId === 0;

  if (inLobby) {
    session.rules = {
      ...session.rules,
      ...sanitized,
      version: session.rules.version + 1,
    };
  } else {
    // Session-level operational settings (maxRounds, timers, maxServersPerProduct, resale toggle, language)
    // take effect immediately without altering any already-frozen current-round economic snapshot.
    const immediateKeys: (keyof RuleConfig)[] = [
      'maxRounds',
      'rollPhaseSeconds',
      'moveSettlePhaseSeconds',
      'investPhaseSeconds',
      'roundClosePhaseSeconds',
      'maxServersPerProduct',
      'allowSecondaryResale',
      'allowServerHacking',
      'language',
    ];
    const immediatePatch: Partial<RuleConfig> = {};
    const deferredPatch: Partial<RuleConfig> = {};
    for (const [k, v] of Object.entries(sanitized) as [keyof RuleConfig, unknown][]) {
      if (v === undefined) continue;
      if (immediateKeys.includes(k)) {
        (immediatePatch as Record<string, unknown>)[k] = v;
      } else {
        (deferredPatch as Record<string, unknown>)[k] = v;
      }
    }

    if (Object.keys(immediatePatch).length > 0) {
      session.rules = {
        ...session.rules,
        ...immediatePatch,
        version: session.rules.version + 1,
      };
    }
    if (Object.keys(deferredPatch).length > 0) {
      session.pendingRulesNextRound = {
        ...(session.pendingRulesNextRound ?? {}),
        ...deferredPatch,
      };
    }
  }

  appendAuditLog(session, {
    actorId: 'ADMIN',
    role: 'ADMIN',
    action: 'RULES_UPDATED',
    reason,
    metadata: {
      appliedImmediately: true,
      patch: sanitized,
    },
    createdAt,
  });

  session.version += 1;
  session.updatedAt = createdAt;
  return {
    ok: true,
    requestId: ctx.requestId,
    data: session.rules,
    sessionVersion: session.version,
  };
}

export function buildRoleSessionView(
  session: GameSession,
  viewer: { role: RoleType; companyId?: CompanyId; participantId?: string },
  now = new Date()
): PublicSessionView {
  const currentRoundObj = session.rounds[session.currentRoundId] ?? null;
  let currentRoundView: PublicSessionView['currentRound'] = null;

  if (currentRoundObj) {
    const rolledCompanies = COMPANY_IDS.filter((cid) => currentRoundObj.rolls[cid] !== null);
    const shouldRevealRolls =
      session.phase !== 'ROLL' && session.phase !== 'ROUND_OPEN';
    currentRoundView = {
      roundId: currentRoundObj.roundId,
      snapshot: currentRoundObj.snapshot,
      rolledCompanies,
      revealedRolls: shouldRevealRolls ? currentRoundObj.rolls : null,
      settlementExecuted: currentRoundObj.settlementExecuted,
      settlementTransfers: currentRoundObj.settlementTransfers,
      innovationEventsTriggered: currentRoundObj.innovationEventsTriggered,
    };
  }

  const publicEvents = session.events
    .filter((e) => e.public || viewer.role === 'ADMIN')
    .slice(-40);

  const myParticipantRecord =
    viewer.role === 'TEAM' && viewer.companyId && viewer.participantId
      ? session.participants.find(
          (p) => p.id === viewer.participantId && p.companyId === viewer.companyId
        )
      : undefined;
  const myIsSpectator =
    viewer.role === 'TEAM' && viewer.companyId
      ? Boolean(
          viewer.participantId &&
            (!myParticipantRecord ||
              !myParticipantRecord.isCaptain ||
              (session.teams[viewer.companyId].captainParticipantId &&
                session.teams[viewer.companyId].captainParticipantId !== viewer.participantId))
        )
      : false;

  const view: PublicSessionView = {
    id: session.id,
    joinCode: session.joinCode,
    name: session.name,
    isDemo: session.isDemo,
    boardVersion: session.boardVersion ?? inferBoardVersion(session.tiles.length),
    version: session.version,
    serverNow: now.toISOString(),
    phase: session.phase,
    paused: session.paused,
    phaseStartedAt: session.phaseStartedAt,
    phaseDeadlineAt: session.phaseDeadlineAt,
    pausedRemainingMs: session.pausedRemainingMs,
    gameStartedAt: session.gameStartedAt ?? null,
    gameDeadlineAt: session.gameDeadlineAt ?? null,
    gamePausedRemainingMs: session.gamePausedRemainingMs ?? null,
    currentRoundId: session.currentRoundId,
    finishScheduledAfterRound: session.finishScheduledAfterRound,
    rules: session.rules,
    tiles: session.tiles,
    teams: session.teams,
    bankCashCents: session.bankCashCents,
    products: session.products,
    currentRound: currentRoundView,
    participants: session.participants,
    ranking: session.ranking,
    display: {
      ...session.display,
      cameraMode: session.display.cameraMode ?? 'OVERVIEW',
      cameraFocusCompanyId: session.display.cameraFocusCompanyId ?? null,
      qr: normalizeQrConfig(session.display.qr),
    },
    recentEvents: publicEvents,
    myRole: viewer.role,
    myCompanyId: viewer.companyId,
    myParticipantId: viewer.participantId,
    myIsSpectator,
  };

  const lang: AppLanguage = session.rules?.language === 'en' ? 'en' : 'es';

  if (viewer.role === 'TEAM' && viewer.companyId) {
    const cid = viewer.companyId;
    view.teamOffers = session.offers.filter(
      (o) => o.buyerCompanyId === cid || o.sellerCompanyId === cid
    );
    view.teamLoans = session.loans.filter((l) => l.borrowerCompanyId === cid);
    view.teamReceivables = session.receivables.filter(
      (r) => r.debtorCompanyId === cid || r.beneficiaryId === cid
    );
    view.teamServerUpgrades = session.serverUpgrades.filter(
      (u) => u.companyId === cid || u.hackedByCompanyId === cid
    );
    view.teamServerQuizzes = (session.serverQuizChallenges ?? [])
      .filter(
        (q) =>
          q.companyId === cid &&
          (q.roundId === session.currentRoundId || q.status === 'WON_AWAITING_CODE')
      )
      .map((q) => toPublicServerQuiz(q, lang));
    view.teamBankDilemmas = (session.bankInvoiceDilemmas ?? [])
      .filter((d) => d.companyId === cid && d.roundId === session.currentRoundId)
      .map((d) => toPublicBankDilemma(d, lang, true));
    // Strict secrecy: teams ONLY see fines actually issued by Police, NEVER unfined detections!
    view.teamPoliceFines = (session.policeAlerts ?? []).filter(
      (a) => a.companyId === cid && a.status === 'FINED'
    );
  } else if (viewer.role === 'POLICE') {
    view.policeAlerts = session.policeAlerts ?? [];
  } else if (viewer.role === 'BANK') {
    view.bankLoans = session.loans;
    view.bankReceivables = session.receivables;
    view.bankServerUpgrades = session.serverUpgrades;
    view.journalEntries = session.journalEntries.slice(-150);
  } else if (viewer.role === 'ADMIN') {
    view.teamOffers = session.offers;
    view.bankLoans = session.loans;
    view.bankReceivables = session.receivables;
    view.bankServerUpgrades = session.serverUpgrades;
    view.policeAlerts = session.policeAlerts ?? [];
    view.teamServerQuizzes = (session.serverQuizChallenges ?? [])
      .filter((q) => q.roundId === session.currentRoundId || q.status === 'WON_AWAITING_CODE')
      .map((q) => toPublicServerQuiz(q, lang));
    view.teamBankDilemmas = (session.bankInvoiceDilemmas ?? [])
      .filter((d) => d.roundId === session.currentRoundId)
      .map((d) => toPublicBankDilemma(d, lang));
    view.usedServerCodesCount = (session.usedServerCodes ?? []).length;
    view.usedProductCodesCount = (session.usedProductCodes ?? []).length;
    view.journalEntries = session.journalEntries.slice(-200);
    view.auditLogs = session.auditLogs.slice(-100);
  }

  return view;
}
