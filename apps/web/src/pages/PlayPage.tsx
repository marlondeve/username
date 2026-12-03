import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BankInvoiceDecision,
  COMPANIES,
  COMPANY_IDS,
  CompanyId,
  MAX_OPERATORS_PER_TEAM,
  PRODUCT_PITY_ROLL_THRESHOLD,
  PublicBankInvoiceDilemma,
  PublicServerQuizChallenge,
  Roll,
  formatGameCountdown,
  getCompanyProductNumber,
  toCents,
} from '@meritum/protocol';
import { useGameSocket } from '../useGameSocket.js';
import { useI18n } from '../i18n.js';
import { CompanyLogo } from '../components/CompanyLogo.js';
import {
  MobileDiceStage,
  MobileDiceStatus,
  playMobileDiceFeedback,
} from '../components/MobileDiceStage.js';
import { MobileFullBoard } from '../components/MobileFullBoard.js';
import { ZoomedMobileBoard } from '../components/ZoomedMobileBoard.js';
import { soundFX } from '../sound.js';
import { withBase } from '../basePath.js';

type MobileTab = 'TURN' | 'ASSETS' | 'MARKET' | 'BANK';

interface AvailabilityResponse {
  ok: boolean;
  maxOperatorsPerTeam?: number;
  maxParticipantsPerTeam: number;
  occupiedCompanies: CompanyId[];
  participantCounts: Record<CompanyId, number>;
  spectatorCounts?: Record<CompanyId, number>;
  hasCaptainByCompany?: Record<CompanyId, boolean>;
  captainNames?: Record<CompanyId, string | null>;
}

export const PlayPage: React.FC = () => {
  const { isEn, tr, tPhase, tPhaseShort, tCornerTheme, tTileName, tMc } = useI18n();
  const [searchParams] = useSearchParams();
  const joinFromUrl = searchParams.get('join') || 'MERITUM';
  const teamParamKey = searchParams.get('slot') || 'default';

  const {
    token,
    setToken,
    sessionView,
    setSessionView,
    connected,
    remainingSeconds,
    gameRemainingSeconds,
    lastError,
    setLastError,
    emitAction,
  } = useGameSocket({
    role: 'TEAM',
    tokenKey: `meritum_team_token_${teamParamKey}`,
    defaultSessionId: joinFromUrl,
  });

  const [joinCodeInput, setJoinCodeInput] = useState(joinFromUrl);
  const [playerName, setPlayerName] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<CompanyId>('OPENAI');
  const [occupiedCompanies, setOccupiedCompanies] = useState<CompanyId[]>([]);
  const [spectatorCounts, setSpectatorCounts] = useState<Partial<Record<CompanyId, number>>>({});
  const [joinError, setJoinError] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<MobileTab>('TURN');
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showFullBoardModal, setShowFullBoardModal] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<PublicServerQuizChallenge | null>(null);
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [productCodeInput, setProductCodeInput] = useState<string>('');
  const [productCodeError, setProductCodeError] = useState<string | null>(null);
  const [productCodeSubmitting, setProductCodeSubmitting] = useState(false);
  const [serverCodeTargetTile, setServerCodeTargetTile] = useState<number | null>(null);
  const [serverCodeInput, setServerCodeInput] = useState<string>('');
  const [serverCodeError, setServerCodeError] = useState<string | null>(null);
  const [serverCodeSubmitting, setServerCodeSubmitting] = useState(false);
  const [reassignFromTile, setReassignFromTile] = useState<number | null>(null);
  const [reassignSubmitting, setReassignSubmitting] = useState(false);
  const [showHackModal, setShowHackModal] = useState(false);
  const [hackCodeInput, setHackCodeInput] = useState<string>('');
  const [hackTargetTile, setHackTargetTile] = useState<number | null>(null);
  const [hackError, setHackError] = useState<string | null>(null);
  const [hackSubmitting, setHackSubmitting] = useState(false);
  const [recoveringUpgradeId, setRecoveringUpgradeId] = useState<string | null>(null);
  const [dismissedHackedIds, setDismissedHackedIds] = useState<string[]>([]);
  const [dismissedPoliceFineIds, setDismissedPoliceFineIds] = useState<string[]>([]);
  const [dismissedRejectedLoanIds, setDismissedRejectedLoanIds] = useState<string[]>([]);
  const [dismissedSpectatorDilemmaId, setDismissedSpectatorDilemmaId] = useState<string | null>(
    null
  );
  const [resolvedBankDilemma, setResolvedBankDilemma] =
    useState<PublicBankInvoiceDilemma | null>(null);
  const [bankDilemmaSubmitting, setBankDilemmaSubmitting] = useState(false);

  // 3D Mobile Dice Animation State (persists cleanly across ROLL -> MOVE_SETTLE)
  const [diceAnim, setDiceAnim] = useState<{
    roundId: number;
    status: MobileDiceStatus;
    die1: number;
    die2: number;
    total: number;
    spinCount: number;
  }>({
    roundId: 0,
    status: 'IDLE',
    die1: 3,
    die2: 5,
    total: 8,
    spinCount: 0,
  });
  const diceTimerRef = useRef<number | null>(null);
  const diceSpinCounterRef = useRef<number>(0);

  // Clean up dice settle timer on unmount
  useEffect(() => {
    return () => {
      if (diceTimerRef.current !== null) {
        window.clearTimeout(diceTimerRef.current);
      }
    };
  }, []);

  // Share Offer form state
  const [offerTileIndex, setOfferTileIndex] = useState<number>(2);
  const [offerSellerId, setOfferSellerId] = useState<CompanyId>('OPENAI');
  const [offerPriceMc, setOfferPriceMc] = useState<string>('80');

  // Loan request form state
  const [loanPrincipalMc, setLoanPrincipalMc] = useState<string>('200');

  // Poll team availability while on join screen so operator vs spectator slots stay accurate in real time
  const refreshAvailability = async (code: string) => {
    try {
      const res: AvailabilityResponse = await fetch(
        withBase(`/api/sessions/availability?joinCode=${encodeURIComponent(code.trim().toUpperCase())}`)
      ).then((r) => r.json());
      if (res.ok && Array.isArray(res.occupiedCompanies)) {
        setOccupiedCompanies(res.occupiedCompanies);
        if (res.spectatorCounts) {
          setSpectatorCounts(res.spectatorCounts);
        }
      }
    } catch {
      // Ignore transient network errors during poll
    }
  };

  useEffect(() => {
    if (token && sessionView?.myCompanyId) return;
    refreshAvailability(joinCodeInput);
    const id = window.setInterval(() => refreshAvailability(joinCodeInput), 4000);
    return () => window.clearInterval(id);
  }, [token, sessionView?.myCompanyId, joinCodeInput]);

  // Keep share offer selector synced to a valid active product with at least one non-self 25% seller
  useEffect(() => {
    if (!sessionView?.myCompanyId) return;
    const myCid = sessionView.myCompanyId;
    const negotiable = Object.values(sessionView.products).filter(
      (p) => p.active && p.blocks.some((b) => b.ownerCompanyId !== myCid)
    );
    if (negotiable.length === 0) return;

    const current = sessionView.products[offerTileIndex];
    const currentValidSellers = current?.active
      ? Array.from(
          new Set(
            current.blocks
              .map((b) => b.ownerCompanyId)
              .filter((owner) => owner !== myCid)
          )
        )
      : [];

    if (!current || !current.active || currentValidSellers.length === 0) {
      const preferred =
        negotiable.find((p) => p.founderCompanyId !== myCid) ?? negotiable[0];
      const preferredSellers = Array.from(
        new Set(
          preferred.blocks
            .map((b) => b.ownerCompanyId)
            .filter((owner) => owner !== myCid)
        )
      );
      setOfferTileIndex(preferred.tileIndex);
      if (preferredSellers.length > 0) {
        setOfferSellerId(
          preferredSellers.includes(preferred.founderCompanyId)
            ? preferred.founderCompanyId
            : preferredSellers[0]
        );
      }
      return;
    }

    if (!currentValidSellers.includes(offerSellerId)) {
      setOfferSellerId(
        currentValidSellers.includes(current.founderCompanyId)
          ? current.founderCompanyId
          : currentValidSellers[0]
      );
    }
  }, [sessionView?.products, sessionView?.myCompanyId, offerTileIndex, offerSellerId]);

  // Automatically bring player to Turn tab when a new ROLL window opens and close stale quiz outside INVEST
  useEffect(() => {
    if (!sessionView) return;
    const rId = sessionView.currentRoundId;
    if (sessionView.phase === 'ROLL') {
      setActiveTab('TURN');
      const rolledAlready =
        sessionView.myCompanyId &&
        sessionView.currentRound?.rolledCompanies.includes(sessionView.myCompanyId);
      setDiceAnim((prev) => {
        if (prev.roundId === rId) return prev;
        if (diceTimerRef.current !== null) {
          window.clearTimeout(diceTimerRef.current);
          diceTimerRef.current = null;
        }
        return {
          roundId: rId,
          status: rolledAlready ? 'LANDED' : 'IDLE',
          die1: 3,
          die2: 5,
          total: 8,
          spinCount: prev.spinCount,
        };
      });
    }
    if (sessionView.phase && sessionView.phase !== 'INVEST') {
      setActiveQuiz(null);
      setProductCodeInput('');
      setProductCodeError(null);
      setServerCodeTargetTile(null);
      setServerCodeInput('');
      setServerCodeError(null);
      setReassignFromTile(null);
      setShowHackModal(false);
      setHackCodeInput('');
      setHackError(null);
    }
    if (sessionView.phase === 'ROLL' || sessionView.phase === 'FINISHED') {
      setResolvedBankDilemma(null);
    }
  }, [sessionView?.phase, sessionView?.currentRoundId]);

  // Sound alert on player phone when a brand-new mandatory Police fine arrives
  const alertedPoliceFineIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const fines = sessionView?.teamPoliceFines ?? [];
    for (const f of fines) {
      if (!alertedPoliceFineIdsRef.current.has(f.id)) {
        alertedPoliceFineIdsRef.current.add(f.id);
        soundFX.playPoliceAlert(false);
      }
    }
  }, [sessionView?.teamPoliceFines]);

  // If the server auto-rolled for this team when entering MOVE_SETTLE, animate the revealed dice cleanly
  useEffect(() => {
    if (!sessionView?.myCompanyId) return;
    const rId = sessionView.currentRoundId;
    const rev = sessionView.currentRound?.revealedRolls?.[sessionView.myCompanyId];
    if (!rev || rId <= 0) return;

    setDiceAnim((prev) => {
      if (prev.roundId === rId && (prev.status === 'ROLLING' || prev.status === 'LANDED')) {
        if (prev.die1 !== rev.die1 || prev.die2 !== rev.die2) {
          return { ...prev, die1: rev.die1, die2: rev.die2, total: rev.total };
        }
        return prev;
      }
      diceSpinCounterRef.current += 1;
      const nextSpin = diceSpinCounterRef.current;
      if (diceTimerRef.current !== null) {
        window.clearTimeout(diceTimerRef.current);
      }
      diceTimerRef.current = window.setTimeout(() => {
        setDiceAnim((cur) =>
          cur.roundId === rId ? { ...cur, status: 'LANDED' } : cur
        );
        diceTimerRef.current = null;
      }, 1220);

      return {
        roundId: rId,
        status: 'ROLLING',
        die1: rev.die1,
        die2: rev.die2,
        total: rev.total,
        spinCount: nextSpin,
      };
    });
  }, [
    sessionView?.currentRoundId,
    sessionView?.myCompanyId,
    sessionView?.currentRound?.revealedRolls,
  ]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    try {
      const res = await fetch(withBase('/api/sessions/join'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          joinCode: joinCodeInput.trim().toUpperCase(),
          name: playerName.trim(),
          companyId: selectedCompany,
        }),
      }).then((r) => r.json());

      if (!res.ok) {
        setJoinError(res.error || tr('No fue posible unirse al equipo.', 'Could not join the team.'));
        refreshAvailability(joinCodeInput);
        return;
      }

      setToken(res.token);
      setSessionView(res.view);
    } catch (err) {
      setJoinError(String(err));
    }
  };

  // ZERO-SCROLL MOBILE JOIN SCREEN (fits cleanly inside 390x844)
  if (!token || !sessionView || !sessionView.myCompanyId) {
    return (
      <div className="flex h-[100dvh] max-h-[100dvh] w-full items-center justify-center overflow-hidden bg-[#040814] p-2.5">
        <form
          onSubmit={handleJoinSubmit}
          data-testid="play-join-form"
          className="glass-panel flex h-full max-h-[780px] w-full max-w-md flex-col justify-between rounded-2xl p-3.5"
        >
          <div className="text-center">
            <div className="font-display text-sm font-black tracking-wide text-cyan-400">
              MERITUM MARKET CONQUERORS
            </div>
            <p className="mt-0.5 text-[11px] text-slate-400">
              <strong>{tr('1.º = Operador con control', '1st = Controlling Operator')}</strong> •{' '}
              {tr('Siguientes =', 'Next =')}{' '}
              <span className="text-sky-300 font-semibold">
                {tr('Espectadores (solo ver)', 'Spectators (view only)')}
              </span>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-300">
                {tr('Código Sala', 'Room Code')}
              </label>
              <input
                data-testid="play-joincode-input"
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono-num text-xs font-bold text-white"
                required
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-300">
                {tr('Tu Nombre', 'Your Name')}
              </label>
              <input
                data-testid="play-name-input"
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder={tr('Ej. Carlos Mendoza', 'e.g. Alex Rivera')}
                className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                required
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 flex flex-col justify-center my-2">
            <label className="block text-[10px] font-bold uppercase text-slate-300 mb-1.5">
              {tr(
                `Corporaciones (12 Equipos • ${MAX_OPERATORS_PER_TEAM} Operador + Espectadores)`,
                `Corporations (12 Teams • ${MAX_OPERATORS_PER_TEAM} Operator + Spectators)`
              )}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {COMPANY_IDS.map((cid) => {
                const c = COMPANIES[cid];
                const isOccupied = occupiedCompanies.includes(cid);
                const specCnt = spectatorCounts[cid] ?? 0;
                const isSelected = selectedCompany === cid;
                return (
                  <button
                    key={cid}
                    type="button"
                    data-testid={`play-select-company-${cid}`}
                    onClick={() => setSelectedCompany(cid)}
                    style={{
                      borderColor: isSelected
                        ? c.color
                        : isOccupied
                          ? 'rgba(56,189,248,0.42)'
                          : 'rgba(148,163,184,0.25)',
                      backgroundColor: isSelected
                        ? `${c.color}28`
                        : isOccupied
                          ? 'rgba(12,26,48,0.82)'
                          : 'rgba(15,23,42,0.85)',
                    }}
                    className="flex flex-col items-center rounded-xl border-2 px-1.5 py-2 text-center transition-all"
                  >
                    <CompanyLogo companyId={cid} size="sm" />
                    <span className="mt-1 text-[11px] font-extrabold text-white truncate w-full leading-tight">
                      {c.shortName}
                    </span>
                    <span
                      className={`font-mono-num text-[9px] font-bold ${
                        isOccupied ? 'text-sky-300' : 'text-emerald-400'
                      }`}
                    >
                      {isOccupied
                        ? specCnt > 0
                          ? tr(`👁 Ver (+${specCnt})`, `👁 Watch (+${specCnt})`)
                          : tr('👁 Espectador', '👁 Spectator')
                        : tr('★ Operador', '★ Operator')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            {joinError && (
              <div
                data-testid="play-join-error"
                className="mb-2 rounded-lg border border-rose-500/50 bg-rose-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200"
              >
                {joinError}
              </div>
            )}

            <button
              data-testid="play-join-submit"
              type="submit"
              className={`w-full py-2.5 text-sm font-black ${
                occupiedCompanies.includes(selectedCompany)
                  ? 'rounded-xl border border-sky-400/60 bg-sky-600 text-white shadow-lg shadow-sky-950/50 hover:bg-sky-500 transition-colors'
                  : 'btn-primary'
              }`}
            >
              {occupiedCompanies.includes(selectedCompany)
                ? tr(
                    `👁 Entrar como Espectador — ${COMPANIES[selectedCompany].shortName}`,
                    `👁 Join as Spectator — ${COMPANIES[selectedCompany].shortName}`
                  )
                : tr(
                    `★ Ingresar como Operador — ${COMPANIES[selectedCompany].shortName}`,
                    `★ Join as Operator — ${COMPANIES[selectedCompany].shortName}`
                  )}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const myCompanyId = sessionView.myCompanyId;
  const company = COMPANIES[myCompanyId];
  const myTeam = sessionView.teams[myCompanyId];
  const myRanking = sessionView.ranking.find((r) => r.companyId === myCompanyId);
  const myParticipant = sessionView.participants.find(
    (p) => p.id === sessionView.myParticipantId
  );
  const isCaptain = Boolean(
    !sessionView.myIsSpectator &&
      myParticipant?.isCaptain &&
      (!myTeam.captainParticipantId ||
        myTeam.captainParticipantId === sessionView.myParticipantId)
  );
  const isSpectator = !isCaptain;
  const teamCaptainName =
    sessionView.participants.find(
      (p) => p.companyId === myCompanyId && p.isCaptain
    )?.name ?? null;

  const hasRolledThisRound =
    sessionView.currentRound?.rolledCompanies.includes(myCompanyId) ?? false;
  const myRevealedRoll =
    sessionView.currentRound?.revealedRolls?.[myCompanyId] ?? null;

  const landedTile = sessionView.tiles[myTeam.position];
  const landedProduct = sessionView.products[myTeam.position];
  const hasLandedOwnInactive =
    sessionView.phase === 'INVEST' &&
    !sessionView.paused &&
    !myTeam.inDefault &&
    Boolean(
      landedProduct &&
        landedProduct.founderCompanyId === myCompanyId &&
        !landedProduct.active
    );
  const canBuyLandedProduct = isCaptain && hasLandedOwnInactive;

  const ownAllProducts = Object.values(sessionView.products)
    .filter((p) => p.founderCompanyId === myCompanyId)
    .sort((a, b) => a.tileIndex - b.tileIndex);
  const ownActiveProducts = ownAllProducts.filter((p) => p.active);
  const ownInactiveProducts = ownAllProducts.filter((p) => !p.active);
  const rollsWithoutOwn = myTeam.rollsWithoutOwnProduct ?? 0;
  const hasPityProductUnlocked =
    sessionView.phase === 'INVEST' &&
    !sessionView.paused &&
    !myTeam.inDefault &&
    ownInactiveProducts.length > 0 &&
    rollsWithoutOwn >= PRODUCT_PITY_ROLL_THRESHOLD;
  const isPityProductUnlocked = isCaptain && hasPityProductUnlocked;
  const failedRemotePityThisRound = (sessionView.teamServerQuizzes ?? []).some(
    (q) => q.status === 'FAILED' && q.tileIndex !== myTeam.position
  );
  const allActiveProducts = Object.values(sessionView.products)
    .filter((p) => p.active)
    .sort((a, b) => a.tileIndex - b.tileIndex);
  const negotiableActiveProducts = allActiveProducts.filter((p) =>
    p.blocks.some((b) => b.ownerCompanyId !== myCompanyId)
  );
  const rivalShareProducts = allActiveProducts.filter(
    (p) =>
      p.founderCompanyId !== myCompanyId &&
      p.blocks.some((b) => b.ownerCompanyId === myCompanyId)
  );

  // Server purchase allowance: 1 purchasable server slot per own active product (freely assignable up to 4/product)
  const myTeamUpgrades = sessionView.teamServerUpgrades ?? [];
  const pendingBankServerCount = myTeamUpgrades.filter(
    (u) => u.companyId === myCompanyId && u.status === 'PENDING_BANK'
  ).length;
  const hackedBonusServersCount = myTeamUpgrades.filter(
    (u) =>
      u.status === 'HACKED' &&
      u.hackedByCompanyId === myCompanyId &&
      u.hackedToTileIndex !== undefined &&
      u.hackedToTileIndex !== null
  ).length;
  const myHackedVictimUpgrades = myTeamUpgrades
    .filter((u) => u.companyId === myCompanyId && u.status === 'HACKED')
    .sort((a, b) => (b.hackedAt ?? '').localeCompare(a.hackedAt ?? ''));
  const myShieldedServers = myTeamUpgrades
    .filter(
      (u) =>
        u.companyId === myCompanyId &&
        (u.status === 'RECOVERED_SHIELDED' || Boolean(u.shielded))
    )
    .sort((a, b) => (b.recoveredAt ?? '').localeCompare(a.recoveredAt ?? ''));
  const myExecutedHacks = myTeamUpgrades
    .filter(
      (u) =>
        u.hackedByCompanyId === myCompanyId &&
        (u.status === 'HACKED' || u.status === 'RECOVERED_SHIELDED')
    )
    .sort((a, b) => (b.hackedAt ?? '').localeCompare(a.hackedAt ?? ''));
  const unseenHackedVictim =
    myHackedVictimUpgrades.find((u) => !dismissedHackedIds.includes(u.id)) ?? null;
  const serverRecoveryCostCents = sessionView.rules.serverRecoveryCostCents ?? 7500;
  const isServerHackingAllowed = sessionView.rules.allowServerHacking !== false;
  const ownProductsWithServerSpace = ownActiveProducts.filter(
    (p) => p.servers + p.pendingServersNextRound < sessionView.rules.maxServersPerProduct
  );
  const installedOwnServersTotal = ownActiveProducts.reduce(
    (sum, p) => sum + p.servers + p.pendingServersNextRound,
    0
  );
  const teamCommittedServers =
    Math.max(0, installedOwnServersTotal - hackedBonusServersCount) + pendingBankServerCount;
  const serverAllowanceMax = ownActiveProducts.length;
  const remainingServerSlots = Math.max(0, serverAllowanceMax - teamCommittedServers);

  const selectedOfferProduct = sessionView.products[offerTileIndex];
  const validOfferSellers = selectedOfferProduct?.active
    ? Array.from(
        new Set(
          selectedOfferProduct.blocks
            .map((b) => b.ownerCompanyId)
            .filter((owner) => owner !== myCompanyId)
        )
      )
    : [];

  const canQuickOfferLanded =
    sessionView.phase === 'INVEST' &&
    !sessionView.paused &&
    isCaptain &&
    !myTeam.inDefault &&
    Boolean(
      landedProduct &&
        landedProduct.active &&
        landedProduct.blocks.some((b) => b.ownerCompanyId !== myCompanyId)
    );

  const myOffers = sessionView.teamOffers ?? [];
  const incomingOffers = myOffers.filter(
    (o) =>
      (o.status === 'PENDING' && o.sellerCompanyId === myCompanyId) ||
      (o.status === 'COUNTERED' && o.buyerCompanyId === myCompanyId)
  );
  const myAllSentOffers = myOffers.filter((o) => o.buyerCompanyId === myCompanyId);
  const myPendingSentOffer =
    myAllSentOffers.find((o) => o.status === 'PENDING' || o.status === 'COUNTERED') ?? null;
  const myOfferThisRound =
    myAllSentOffers.find((o) => o.roundCreated === sessionView.currentRoundId) ?? null;
  const offerLockedThisRound = Boolean(myPendingSentOffer || myOfferThisRound);
  const mySentOffers = myAllSentOffers.slice(-5).reverse();

  const myLoans = sessionView.teamLoans ?? [];
  const pendingLoans = myLoans.filter((l) => l.status === 'PENDING');
  const myPendingLoan = pendingLoans[0] ?? null;
  const myLoanThisRound =
    myLoans.find((l) => l.roundRequested === sessionView.currentRoundId) ?? null;
  const loanLockedThisRound = Boolean(myPendingLoan || myLoanThisRound);
  const activeLoans = myLoans.filter((l) => l.status === 'ACTIVE');
  const rejectedLoans = myLoans
    .filter((l) => l.status === 'REJECTED')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const expiredLoans = myLoans
    .filter((l) => l.status === 'EXPIRED')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const unseenRejectedLoan =
    rejectedLoans.find((l) => !dismissedRejectedLoanIds.includes(l.id)) ?? null;
  const myPoliceFines = (sessionView.teamPoliceFines ?? [])
    .slice()
    .sort((a, b) => (b.finedAt ?? '').localeCompare(a.finedAt ?? ''));
  const unseenPoliceFine =
    myPoliceFines.find((f) => !dismissedPoliceFineIds.includes(f.id)) ?? null;
  const myReceivables = sessionView.teamReceivables ?? [];
  const myOpenDebts = myReceivables.filter(
    (r) => r.debtorCompanyId === myCompanyId && r.status === 'OPEN'
  );
  const myTransfersThisRound = (sessionView.currentRound?.settlementTransfers ?? []).filter(
    (xfer) => xfer.fromId === myCompanyId || xfer.toId === myCompanyId
  );
  const myRoundQuizzes = sessionView.teamServerQuizzes ?? [];
  const pendingProductCodeQuizzes = myRoundQuizzes.filter(
    (q) => q.status === 'WON_AWAITING_CODE' && !sessionView.products[q.tileIndex]?.active
  );
  const pendingBankDilemma =
    (sessionView.teamBankDilemmas ?? []).find((d) => d.status === 'PENDING') ?? null;

  const availableCash = myTeam.cashCents - myTeam.reservedCashCents;

  const isDiceForCurrentRound = diceAnim.roundId === sessionView.currentRoundId;
  const effectiveDiceStatus: MobileDiceStatus = isDiceForCurrentRound
    ? diceAnim.status
    : myRevealedRoll || hasRolledThisRound
      ? 'LANDED'
      : 'IDLE';
  const effectiveDie1 = myRevealedRoll?.die1 ?? (isDiceForCurrentRound ? diceAnim.die1 : 3);
  const effectiveDie2 = myRevealedRoll?.die2 ?? (isDiceForCurrentRound ? diceAnim.die2 : 5);
  const rolledCount = sessionView.currentRound?.rolledCompanies.length ?? 0;

  const rawActiveBankDilemma =
    resolvedBankDilemma && resolvedBankDilemma.roundId === sessionView.currentRoundId
      ? resolvedBankDilemma
      : (sessionView.phase === 'MOVE_SETTLE' || sessionView.phase === 'INVEST') &&
          effectiveDiceStatus !== 'ROLLING'
        ? pendingBankDilemma
        : null;
  const activeBankDilemma =
    rawActiveBankDilemma &&
    !(isSpectator && dismissedSpectatorDilemmaId === rawActiveBankDilemma.id)
      ? rawActiveBankDilemma
      : null;

  const handleRollDice = async () => {
    if (!connected || sessionView.paused || hasRolledThisRound || !isCaptain) return;
    if (diceAnim.roundId === sessionView.currentRoundId && diceAnim.status === 'ROLLING') return;

    const roundId = sessionView.currentRoundId;
    playMobileDiceFeedback();
    diceSpinCounterRef.current += 1;
    const nextSpin = diceSpinCounterRef.current;

    if (diceTimerRef.current !== null) {
      window.clearTimeout(diceTimerRef.current);
      diceTimerRef.current = null;
    }

    setDiceAnim({
      roundId,
      status: 'ROLLING',
      die1: ((nextSpin + myTeam.position) % 6) + 1,
      die2: ((nextSpin * 2 + myTeam.position + 2) % 6) + 1,
      total: 0,
      spinCount: nextSpin,
    });

    const ack = await emitAction<Roll>('roll.request', {
      companyId: myCompanyId,
    });

    if (ack.ok && ack.data) {
      const rolled = ack.data;
      setDiceAnim((prev) => ({
        ...prev,
        roundId,
        status: 'ROLLING',
        die1: rolled.die1,
        die2: rolled.die2,
        total: rolled.total,
        spinCount: nextSpin,
      }));
      diceTimerRef.current = window.setTimeout(() => {
        setDiceAnim((cur) =>
          cur.roundId === roundId
            ? {
                ...cur,
                status: 'LANDED',
                die1: rolled.die1,
                die2: rolled.die2,
                total: rolled.total,
              }
            : cur
        );
        setFeedbackMsg(
          tr(
            `🎲 Dados: ${rolled.die1} + ${rolled.die2} = ${rolled.total} casillas.`,
            `🎲 Dice: ${rolled.die1} + ${rolled.die2} = ${rolled.total} tiles.`
          )
        );
        diceTimerRef.current = null;
      }, 1180);
    } else {
      setDiceAnim((prev) =>
        prev.roundId === roundId ? { ...prev, status: 'IDLE' } : prev
      );
    }
  };

  const handleStartProductQuiz = async (tileIndex: number) => {
    if (!isCaptain) return;
    const ack = await emitAction<PublicServerQuizChallenge>('product.quiz.start', {
      companyId: myCompanyId,
      tileIndex,
    });
    if (ack.ok && ack.data) {
      setProductCodeInput('');
      setProductCodeError(null);
      setActiveQuiz(ack.data);
    }
  };

  const handleOpenServerCodeModal = (tileIndex: number) => {
    if (!isCaptain) return;
    setServerCodeTargetTile(tileIndex);
    setServerCodeInput('');
    setServerCodeError(null);
  };

  const handleReassignServer = async (fromTileIndex: number, toTileIndex: number) => {
    if (!isCaptain || reassignSubmitting) return;
    setReassignSubmitting(true);
    try {
      const ack = await emitAction('server.reassign', {
        companyId: myCompanyId,
        fromTileIndex,
        toTileIndex,
      });
      if (ack.ok) {
        const fromName = sessionView.products[fromTileIndex]?.name ?? `#${fromTileIndex}`;
        const toName = sessionView.products[toTileIndex]?.name ?? `#${toTileIndex}`;
        setFeedbackMsg(
          tr(
            `⇄ Servidor reasignado de ${fromName} → ${toName} (efectivo R${sessionView.currentRoundId + 1}).`,
            `⇄ Server reassigned from ${fromName} → ${toName} (effective R${sessionView.currentRoundId + 1}).`
          )
        );
        setReassignFromTile(null);
      }
    } finally {
      setReassignSubmitting(false);
    }
  };

  const handleQuickSelectOfferProduct = (tileIndex: number) => {
    if (!isCaptain) return;
    const prod = sessionView.products[tileIndex];
    if (!prod || !prod.active) return;
    const sellers = Array.from(
      new Set(
        prod.blocks
          .map((b) => b.ownerCompanyId)
          .filter((owner) => owner !== myCompanyId)
      )
    );
    if (sellers.length === 0) return;
    setOfferTileIndex(tileIndex);
    setOfferSellerId(
      sellers.includes(prod.founderCompanyId) ? prod.founderCompanyId : sellers[0]
    );
    setOfferPriceMc(String(Math.max(40, Math.round(prod.priceCents / 4 / 100))));
    setActiveTab('MARKET');
  };

  const handleSubmitServerCodePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCaptain || serverCodeTargetTile === null || serverCodeSubmitting) return;
    const cleaned = serverCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length !== 4) {
      setServerCodeError(
        tr(
          'El código debe tener exactamente 4 caracteres (letras mayúsculas y números).',
          'Code must be exactly 4 characters (uppercase letters and numbers).'
        )
      );
      return;
    }
    setServerCodeSubmitting(true);
    setServerCodeError(null);
    try {
      const ack = await emitAction('server.purchase.request', {
        companyId: myCompanyId,
        tileIndex: serverCodeTargetTile,
        code: cleaned,
      });
      if (ack.ok) {
        const prodName = sessionView.products[serverCodeTargetTile]?.name ?? `#${serverCodeTargetTile}`;
        setFeedbackMsg(
          tr(
            `🔑 Servidor comprado en ${prodName} con código ${cleaned} (efectivo R${sessionView.currentRoundId + 1}).`,
            `🔑 Server purchased on ${prodName} with code ${cleaned} (effective R${sessionView.currentRoundId + 1}).`
          )
        );
        setServerCodeTargetTile(null);
        setServerCodeInput('');
        setServerCodeError(null);
      } else {
        setServerCodeError(
          ack.error || tr('Código inválido o ya utilizado.', 'Invalid or already used code.')
        );
      }
    } finally {
      setServerCodeSubmitting(false);
    }
  };

  const handleOpenHackModal = () => {
    if (!isCaptain) return;
    const defaultTarget = ownProductsWithServerSpace[0]?.tileIndex ?? null;
    setHackTargetTile(defaultTarget);
    setHackCodeInput('');
    setHackError(null);
    setShowHackModal(true);
  };

  const handleSubmitServerHack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCaptain || hackSubmitting) return;
    const cleaned = hackCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length !== 4) {
      setHackError(
        tr(
          'El código debe tener exactamente 4 caracteres (letras mayúsculas y números).',
          'Code must be exactly 4 characters (uppercase letters and numbers).'
        )
      );
      return;
    }
    setHackSubmitting(true);
    setHackError(null);
    try {
      const ack = await emitAction<{
        mode: 'STEAL' | 'SABOTAGE';
        codeUsed: string;
        victimCompanyId: CompanyId;
        victimProductName: string;
        targetProductName: string | null;
        effectiveFromRound: number;
      }>('server.hack', {
        companyId: myCompanyId,
        targetTileIndex: hackTargetTile,
        code: cleaned,
      });
      if (ack.ok && ack.data) {
        const victimName = COMPANIES[ack.data.victimCompanyId].shortName;
        setFeedbackMsg(
          ack.data.mode === 'STEAL' && ack.data.targetProductName
            ? tr(
                `👾 ¡Hackeo exitoso! Robaste 1 servidor (${cleaned}) de ${victimName} (${ack.data.victimProductName}) hacia ${ack.data.targetProductName} (efectivo R${ack.data.effectiveFromRound}).`,
                `👾 Hack successful! Stole 1 server (${cleaned}) from ${victimName} (${ack.data.victimProductName}) to ${ack.data.targetProductName} (effective R${ack.data.effectiveFromRound}).`
              )
            : tr(
                `👾 ¡Sabotaje exitoso! Desactivaste 1 servidor (${cleaned}) de ${victimName} (${ack.data.victimProductName}) (efectivo R${ack.data.effectiveFromRound}).`,
                `👾 Sabotage successful! Disabled 1 server (${cleaned}) from ${victimName} (${ack.data.victimProductName}) (effective R${ack.data.effectiveFromRound}).`
              )
        );
        setShowHackModal(false);
        setHackCodeInput('');
        setHackError(null);
      } else {
        setHackError(
          ack.error ||
            tr('No se pudo hackear ese código de servidor.', 'Could not hack that server code.')
        );
      }
    } finally {
      setHackSubmitting(false);
    }
  };

  const handleRecoverHackedServer = async (upgradeId: string) => {
    if (!isCaptain || recoveringUpgradeId) return;
    setRecoveringUpgradeId(upgradeId);
    try {
      const ack = await emitAction<{
        codeUsed: string;
        targetProductName: string;
        costCents: number;
        attackerCompanyId: CompanyId | null;
        attackerLostServer: boolean;
        effectiveFromRound: number;
      }>('server.recover', {
        companyId: myCompanyId,
        upgradeId,
      });
      if (ack.ok && ack.data) {
        const fromAttacker =
          ack.data.attackerLostServer && ack.data.attackerCompanyId
            ? tr(
                ` (retirado de ${COMPANIES[ack.data.attackerCompanyId].shortName})`,
                ` (removed from ${COMPANIES[ack.data.attackerCompanyId].shortName})`
              )
            : '';
        setFeedbackMsg(
          tr(
            `🛡️ ¡Servidor recuperado y blindado por ${tMc(ack.data.costCents)} en ${ack.data.targetProductName}${fromAttacker}! Nunca más podrá ser robado (efectivo R${ack.data.effectiveFromRound}).`,
            `🛡️ Server recovered and shielded for ${tMc(ack.data.costCents)} on ${ack.data.targetProductName}${fromAttacker}! It can never be stolen again (effective R${ack.data.effectiveFromRound}).`
          )
        );
      }
    } finally {
      setRecoveringUpgradeId(null);
    }
  };

  const handleBankDilemmaDecision = async (decision: BankInvoiceDecision) => {
    if (
      !isCaptain ||
      !activeBankDilemma ||
      activeBankDilemma.status !== 'PENDING' ||
      bankDilemmaSubmitting
    ) {
      return;
    }
    setBankDilemmaSubmitting(true);
    try {
      const ack = await emitAction<{
        dilemma: PublicBankInvoiceDilemma;
        caught: boolean;
      }>('bank.dilemma.decide', {
        companyId: myCompanyId,
        dilemmaId: activeBankDilemma.id,
        decision,
      });
      if (ack.ok && ack.data) {
        const resDil = ack.data.dilemma;
        const isGain = resDil.outcomeKind === 'GAIN';
        const cLabel = tCornerTheme(resDil.cornerTheme);
        const cIcon =
          resDil.cornerTheme === 'GOVERNMENT'
            ? '🏛️'
            : resDil.cornerTheme === 'MARKET'
              ? '📈'
              : '🏦';
        setResolvedBankDilemma(resDil);
        if (isGain) {
          const gained = Math.max(0, resDil.netDeltaCents ?? 0);
          if (resDil.status === 'PAID_ETHICAL') {
            setFeedbackMsg(
              tr(
                `${cIcon} Ganancia ética asegurada en ${cLabel}: +${tMc(gained)}.`,
                `${cIcon} Ethical gain secured at ${cLabel}: +${tMc(gained)}.`
              )
            );
          } else if (resDil.status === 'EVADED_CAUGHT') {
            setFeedbackMsg(
              tr(
                `🚨 ¡Salió mal en ${cLabel}! Tu ganancia se redujo a solo +${tMc(gained)}.`,
                `🚨 Backfired at ${cLabel}! Your gain was reduced to only +${tMc(gained)}.`
              )
            );
          } else {
            setFeedbackMsg(
              tr(
                `🕶 Ganancia ampliada en ${cLabel}: +${tMc(gained)}.`,
                `🕶 Boosted gain at ${cLabel}: +${tMc(gained)}.`
              )
            );
          }
        } else if (resDil.status === 'PAID_ETHICAL') {
          setFeedbackMsg(
            tr(
              `${cIcon} Pago ético completado en ${cLabel} (${tMc(resDil.paidAmountCents)}).`,
              `${cIcon} Ethical payment completed at ${cLabel} (${tMc(resDil.paidAmountCents)}).`
            )
          );
        } else if (resDil.status === 'EVADED_CAUGHT') {
          setFeedbackMsg(
            tr(
              `🚨 ¡Salió mal en ${cLabel}! Pago aumentado: -${tMc(resDil.paidAmountCents)}.`,
              `🚨 Backfired at ${cLabel}! Increased payment: -${tMc(resDil.paidAmountCents)}.`
            )
          );
        } else {
          setFeedbackMsg(
            tr(
              `🕶 Pago evadido sin detección en ${cLabel} (0 MC).`,
              `🕶 Payment evaded undetected at ${cLabel} (0 MC).`
            )
          );
        }
      }
    } finally {
      setBankDilemmaSubmitting(false);
    }
  };

  const handleSubmitProductQuizAnswer = async (selectedOptionIndex: number) => {
    if (!isCaptain || !activeQuiz || activeQuiz.status !== 'PENDING' || quizSubmitting) return;
    setQuizSubmitting(true);
    try {
      const ack = await emitAction<{
        correct: boolean;
        challenge: PublicServerQuizChallenge;
      }>('product.quiz.answer', {
        companyId: myCompanyId,
        challengeId: activeQuiz.id,
        selectedOptionIndex,
      });
      if (ack.ok && ack.data) {
        setProductCodeInput('');
        setProductCodeError(null);
        setActiveQuiz(ack.data.challenge);
        if (ack.data.correct) {
          setFeedbackMsg(
            tr(
              `🧠 ¡Correcto! Ahora ingresa el código físico de 3 caracteres para activar ${ack.data.challenge.productName}.`,
              `🧠 Correct! Now enter the 3-character physical code to activate ${ack.data.challenge.productName}.`
            )
          );
        } else {
          setFeedbackMsg(
            tr(
              `❌ Respuesta incorrecta en ${ack.data.challenge.productName}: no adquiriste la casilla en esta ronda.`,
              `❌ Incorrect answer on ${ack.data.challenge.productName}: tile was not acquired this round.`
            )
          );
        }
      }
    } finally {
      setQuizSubmitting(false);
    }
  };

  const handleActivateWonProductCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !isCaptain ||
      !activeQuiz ||
      activeQuiz.status !== 'WON_AWAITING_CODE' ||
      productCodeSubmitting
    ) {
      return;
    }
    const cleaned = productCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length !== 3) {
      setProductCodeError(
        tr(
          'El código debe tener exactamente 3 caracteres (letras mayúsculas y números).',
          'Code must be exactly 3 characters (uppercase letters and numbers).'
        )
      );
      return;
    }
    setProductCodeSubmitting(true);
    setProductCodeError(null);
    try {
      const ack = await emitAction<{
        challenge: PublicServerQuizChallenge;
      }>('product.quiz.activate', {
        companyId: myCompanyId,
        challengeId: activeQuiz.id,
        code: cleaned,
      });
      if (ack.ok && ack.data) {
        setActiveQuiz(ack.data.challenge);
        setProductCodeInput('');
        setProductCodeError(null);
        setFeedbackMsg(
          tr(
            `🔑 ¡${ack.data.challenge.productName} activado con código ${cleaned}! (0 MC, efectivo R${sessionView.currentRoundId + 1}).`,
            `🔑 ${ack.data.challenge.productName} activated with code ${cleaned}! (0 MC, effective R${sessionView.currentRoundId + 1}).`
          )
        );
      } else {
        setProductCodeError(
          ack.error || tr('Código inválido o ya utilizado.', 'Invalid or already used code.')
        );
      }
    } finally {
      setProductCodeSubmitting(false);
    }
  };

  return (
    <div
      data-testid="play-screen"
      className="mx-auto flex h-[100dvh] max-h-[100dvh] w-full max-w-md flex-col overflow-hidden bg-[#040814] text-slate-100"
    >
      {/* Offline Reconnection Banner */}
      {!connected && (
        <div
          data-testid="offline-banner"
          className="shrink-0 bg-rose-600 px-3 py-1 text-center text-[10px] font-extrabold text-white"
        >
          {tr(
            '⚠ Sin conexión. Reconectando automáticamente...',
            '⚠ Offline. Reconnecting automatically...'
          )}
        </div>
      )}

      {/* ZONE 1: COMPACT STICKY HEADER + 4 KPIs */}
      <header
        style={{ borderBottomColor: company.color }}
        className="shrink-0 border-b-2 bg-slate-950/95 px-3 py-2"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CompanyLogo companyId={myCompanyId} size="sm" />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <span
                  data-testid="play-company-name"
                  className="text-sm font-black text-white truncate"
                >
                  {company.name}
                </span>
                <span
                  style={{ backgroundColor: company.color, color: '#020617' }}
                  className="rounded px-1 py-[1px] text-[8px] font-black shrink-0"
                >
                  {company.badge}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {myParticipant?.name || tr('Participante', 'Participant')} •{' '}
                {isCaptain ? (
                  <strong data-testid="play-captain-badge" className="text-amber-300">
                    {tr('★ Control Activo', '★ Active Control')}
                  </strong>
                ) : (
                  <strong data-testid="play-spectator-badge" className="text-sky-300">
                    {tr('👁 Espectador (Solo Ver)', '👁 Spectator (View Only)')}
                  </strong>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div
              className="rounded-lg border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-right leading-tight"
              title={tPhase(sessionView.phase)}
            >
              <div className="text-[8px] font-bold uppercase text-slate-400">
                R{sessionView.currentRoundId} • {tPhaseShort(sessionView.phase)}
              </div>
              <div
                data-testid="play-timer"
                className="font-mono-num text-xs font-black text-amber-400"
              >
                {remainingSeconds !== null
                  ? `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')}`
                  : '—'}
              </div>
            </div>
            <div
              className="rounded-lg border border-emerald-500/50 bg-emerald-950/40 px-1.5 py-0.5 text-right leading-tight"
              title={tr('Tiempo total restante de partida (1h 30m)', 'Total game time remaining (1h 30m)')}
            >
              <div className="text-[8px] font-bold uppercase text-emerald-300">
                {tr('Total', 'Total')}
              </div>
              <div
                data-testid="play-game-timer"
                className="font-mono-num text-xs font-black text-emerald-400"
              >
                {formatGameCountdown(gameRemainingSeconds)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowRulesModal(true)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-black text-slate-200"
              title={tr('Guía rápida de reglas', 'Quick rules guide')}
            >
              ?
            </button>
          </div>
        </div>

        {/* Compact 4 KPI Strip */}
        <div className="mt-1.5 grid grid-cols-4 gap-1 text-center font-mono-num">
          <div className="rounded-lg border border-slate-800 bg-slate-900/90 py-1 px-1">
            <div className="text-[8px] font-sans text-slate-400 leading-none">
              {tr('Efectivo', 'Cash')}
            </div>
            <div
              data-testid="play-cash"
              className="mt-0.5 text-[11px] font-black text-emerald-400 leading-none"
            >
              {tMc(availableCash, false)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/90 py-1 px-1">
            <div className="text-[8px] font-sans text-slate-400 leading-none">
              {tr('Patrimonio', 'Net Worth')}
            </div>
            <div
              data-testid="play-networth"
              className="mt-0.5 text-[11px] font-black text-white leading-none"
            >
              {tMc(myRanking?.netWorthCents ?? myTeam.cashCents, false)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/90 py-1 px-1">
            <div className="text-[8px] font-sans text-slate-400 leading-none">
              {tr('Puesto / Blq', 'Rank / Blk')}
            </div>
            <div className="mt-0.5 text-[11px] font-black text-cyan-300 leading-none">
              #{myRanking?.rank ?? 1} · {myRanking?.shareBlocksCount ?? 0}b
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/90 py-1 px-1">
            <div className="text-[8px] font-sans text-slate-400 leading-none">
              {tr('Casilla', 'Tile')}
            </div>
            <div
              data-testid="play-position"
              className="mt-0.5 text-[11px] font-black text-amber-300 leading-none"
            >
              #{myTeam.position}
            </div>
          </div>
        </div>
      </header>

      {/* ZONE 2: ZOOMED TABLE VIEW CENTERED ON PLAYER'S TOKEN */}
      <ZoomedMobileBoard
        view={sessionView}
        myCompanyId={myCompanyId}
        onOpenFullBoard={() => setShowFullBoardModal(true)}
        onSelectActiveProduct={
          isCaptain
            ? (tileIdx) => {
                handleQuickSelectOfferProduct(tileIdx);
              }
            : undefined
        }
      />

      {/* ZONE 3: COMPACT ALERT / SPECTATOR / INCOMING OFFER / MORA / HACK STRIP */}
      {(isSpectator ||
        lastError ||
        feedbackMsg ||
        myTeam.inDefault ||
        unseenHackedVictim ||
        (incomingOffers.length > 0 && activeTab !== 'MARKET')) && (
        <div className="shrink-0 space-y-1 px-2.5 pt-1.5">
          {isSpectator && (
            <div
              data-testid="play-spectator-banner"
              className="flex items-center justify-between gap-2 rounded-lg border border-sky-400/50 bg-sky-950/65 px-2.5 py-1 text-[10px] font-bold text-sky-200"
            >
              <span className="truncate">
                {tr('👁 Modo Espectador (solo lectura) — Opera:', '👁 Spectator Mode (read-only) — Operator:')}{' '}
                <strong className="text-white">{teamCaptainName ?? tr('Capitán', 'Captain')}</strong>
              </span>
              <span className="shrink-0 rounded bg-sky-500/25 px-1.5 py-[1px] text-[8px] font-black text-sky-300">
                {tr('SOLO VER', 'VIEW ONLY')}
              </span>
            </div>
          )}
          {(lastError || feedbackMsg) && (
            <div className="flex items-center justify-between rounded-lg border border-cyan-500/40 bg-slate-900 px-2.5 py-1 text-[11px]">
              <span className={lastError ? 'text-rose-400 font-bold truncate' : 'text-emerald-300 font-bold truncate'}>
                {lastError || feedbackMsg}
              </span>
              <button
                type="button"
                onClick={() => {
                  setLastError(null);
                  setFeedbackMsg(null);
                }}
                className="ml-2 text-slate-400"
              >
                ✕
              </button>
            </div>
          )}

          {myTeam.inDefault && (
            <button
              type="button"
              data-testid="play-default-warning"
              onClick={() => setActiveTab('BANK')}
              className="flex w-full items-center justify-between rounded-lg border border-rose-500/60 bg-rose-950/60 px-2.5 py-1 text-[10px] font-bold text-rose-200"
            >
              <span>
                {tr('⚠ OBLIGACIÓN EN MORA — Compras bloqueadas', '⚠ OVERDUE DEBT — Purchases locked')}
              </span>
              <span className="underline text-amber-300">{tr('Saldar →', 'Settle →')}</span>
            </button>
          )}

          {incomingOffers.length > 0 && activeTab !== 'MARKET' && (
            <button
              type="button"
              data-testid="play-offer-alert-pill"
              onClick={() => setActiveTab('MARKET')}
              className="flex w-full items-center justify-between rounded-lg border border-amber-400/60 bg-amber-950/40 px-2.5 py-1 text-[10px] font-bold text-amber-200"
            >
              <span>
                {tr(
                  `📩 Tienes ${incomingOffers.length} oferta(s) de 25% pendiente`,
                  `📩 You have ${incomingOffers.length} pending 25% offer(s)`
                )}
              </span>
              <span className="underline text-amber-300">{tr('Responder →', 'Respond →')}</span>
            </button>
          )}

          {unseenHackedVictim && (
            <div
              data-testid="play-hacked-victim-banner"
              className="flex items-center justify-between gap-2 rounded-lg border border-fuchsia-500/65 bg-fuchsia-950/75 px-2.5 py-1.5 text-[10px] font-bold text-fuchsia-100"
            >
              <span className="truncate">
                {tr('👾 ¡ALERTA!', '👾 ALERT!')}{' '}
                <strong className="text-fuchsia-300">
                  {unseenHackedVictim.hackedByCompanyId
                    ? COMPANIES[unseenHackedVictim.hackedByCompanyId].shortName
                    : tr('Un rival', 'A rival')}
                </strong>{' '}
                {tr('hackeó tu servidor', 'hacked your server')} ({unseenHackedVictim.codeUsed}){' '}
                {tr('en', 'on')}{' '}
                {sessionView.products[unseenHackedVictim.tileIndex]?.name ??
                  `#${unseenHackedVictim.tileIndex}`}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {isCaptain && sessionView.phase === 'INVEST' && !myTeam.inDefault ? (
                  <button
                    type="button"
                    data-testid={`play-banner-recover-${unseenHackedVictim.id}`}
                    disabled={
                      !connected ||
                      recoveringUpgradeId !== null ||
                      availableCash < serverRecoveryCostCents ||
                      ownProductsWithServerSpace.length === 0
                    }
                    onClick={() => handleRecoverHackedServer(unseenHackedVictim.id)}
                    className="rounded bg-emerald-600 px-2 py-0.5 text-[9px] font-black text-white hover:bg-emerald-500 disabled:opacity-45"
                    title={tr(
                      `Pagar ${tMc(serverRecoveryCostCents)} para recuperar y blindar permanentemente`,
                      `Pay ${tMc(serverRecoveryCostCents)} to recover and permanently shield`
                    )}
                  >
                    {tr(
                      `🛡️ Recuperar (${tMc(serverRecoveryCostCents, false)} MC)`,
                      `🛡️ Recover (${tMc(serverRecoveryCostCents, false)} MC)`
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab('ASSETS')}
                    className="rounded bg-emerald-900/80 px-1.5 py-0.5 text-[9px] text-emerald-200 underline"
                  >
                    {tr('Ver →', 'View →')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setDismissedHackedIds((prev) => [...prev, unseenHackedVictim.id])
                  }
                  className="rounded bg-fuchsia-900/80 px-1.5 py-0.5 text-[9px] text-fuchsia-200 hover:text-white"
                >
                  ✕
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ZONE 4: ZERO-SCROLL MAIN TAB WORKSPACE */}
      <main className="min-h-0 flex-1 overflow-y-auto px-2.5 py-2">
        {/* TAB 1: TURNO (Roll, Move/Settle, Quick Invest & Landed Product Activation) */}
        {activeTab === 'TURN' && (
          <div className="flex h-full flex-col gap-2">
            {sessionView.phase === 'LOBBY' && (
              <section className="glass-card flex flex-1 flex-col items-center justify-center p-4 text-center">
                <CompanyLogo companyId={myCompanyId} size="lg" />
                <div className="font-display mt-2 text-sm font-black text-cyan-300">
                  {tr('LISTO EN SALA DE ESPERA', 'READY IN LOBBY')}
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  {tr(
                    `${sessionView.participants.length} / ${COMPANY_IDS.length} corporaciones conectadas. Espera a que Dirección inicie la Ronda 1.`,
                    `${sessionView.participants.length} / ${COMPANY_IDS.length} corporations connected. Waiting for Admin to start Round 1.`
                  )}
                </p>
              </section>
            )}

            {(sessionView.phase === 'ROLL' || sessionView.phase === 'MOVE_SETTLE') && (
              <section
                data-testid={sessionView.phase === 'ROLL' ? 'play-roll-section' : 'play-move-settle-section'}
                className={`glass-card flex flex-1 flex-col justify-between gap-2 p-3 text-xs ${
                  sessionView.phase === 'ROLL'
                    ? 'border-2 border-amber-400/60 text-center'
                    : 'border border-cyan-500/40'
                }`}
              >
                {sessionView.phase === 'ROLL' ? (
                  <div>
                    <div className="font-display text-xs font-black text-amber-300">
                      {tr('FASE DE LANZAMIENTO SIMULTÁNEO', 'SIMULTANEOUS ROLL PHASE')}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-300">
                      {tr('Estás en', 'You are on')}{' '}
                      <strong>
                        #{myTeam.position} ({landedTile ? tTileName(landedTile) : ''})
                      </strong>
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-cyan-300">
                      {tr(
                        `Resultado Ronda ${sessionView.currentRoundId}`,
                        `Round ${sessionView.currentRoundId} Result`
                      )}
                    </span>
                    {myRevealedRoll && (
                      <span
                        data-testid="play-roll-result"
                        className="font-mono-num text-sm font-black text-white"
                      >
                        🎲 {myRevealedRoll.die1} + {myRevealedRoll.die2} = {myRevealedRoll.total}
                      </span>
                    )}
                  </div>
                )}

                {/* Live 3D Tumbling Dice Stage (stays mounted seamlessly across ROLL -> MOVE_SETTLE) */}
                <MobileDiceStage
                  status={effectiveDiceStatus}
                  die1={effectiveDie1}
                  die2={effectiveDie2}
                  spinCount={diceAnim.spinCount}
                  accentColor={company.color}
                  compact={sessionView.phase === 'MOVE_SETTLE'}
                />

                {sessionView.phase === 'ROLL' ? (
                  <button
                    type="button"
                    data-testid="play-roll-btn"
                    disabled={
                      !connected ||
                      sessionView.paused ||
                      hasRolledThisRound ||
                      !isCaptain ||
                      effectiveDiceStatus === 'ROLLING'
                    }
                    onClick={handleRollDice}
                    className="btn-primary w-full py-3.5 text-sm font-black tracking-wide"
                  >
                    {effectiveDiceStatus === 'ROLLING'
                      ? tr('🎲 LANZANDO DADOS...', '🎲 ROLLING DICE...')
                      : hasRolledThisRound
                        ? tr(
                            `✓ DADOS LANZADOS (${rolledCount}/${COMPANY_IDS.length})`,
                            `✓ DICE ROLLED (${rolledCount}/${COMPANY_IDS.length})`
                          )
                        : isSpectator
                          ? tr(
                              `👁 SOLO LECTURA — LANZA ${teamCaptainName ?? 'OPERADOR'}`,
                              `👁 READ-ONLY — ${teamCaptainName ?? 'OPERATOR'} ROLLS`
                            )
                          : tr('🎲 LANZAR DADOS (2D6)', '🎲 ROLL DICE (2D6)')}
                  </button>
                ) : (
                  <div className="space-y-1.5 min-h-0">
                    {myRevealedRoll && (
                      <div className="rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[11px] text-slate-200">
                        {tr('Avance:', 'Move:')} #{myRevealedRoll.fromPosition} →{' '}
                        <strong className="text-amber-300">
                          #{myRevealedRoll.toPosition} ({landedTile ? tTileName(landedTile) : ''})
                        </strong>
                        {myRevealedRoll.crossedStart && (
                          <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            +{tMc(sessionView.rules.lapBonusCents)} START
                          </span>
                        )}
                      </div>
                    )}

                    {myTransfersThisRound.length > 0 ? (
                      <div className="space-y-1 max-h-20 overflow-y-auto">
                        {myTransfersThisRound.map((xfer, i) => (
                          <div
                            key={i}
                            className="rounded border border-slate-800 bg-slate-900/70 px-2 py-1 text-[10px] text-slate-300"
                          >
                            • {xfer.description}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center text-[10px] text-slate-400">
                        {tr(
                          'Sin cobros ni cargos directos en esta liquidación.',
                          'No direct collections or charges in this settlement.'
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {sessionView.phase === 'ROUND_CLOSE' && (
              <section className="glass-card flex flex-1 flex-col justify-center p-3.5 text-xs space-y-2">
                {myRevealedRoll ? (
                  <>
                    <div className="flex items-center justify-between font-bold">
                      <span className="text-cyan-300">
                        {tr(
                          `Cierre Ronda ${sessionView.currentRoundId}`,
                          `Round ${sessionView.currentRoundId} Close`
                        )}
                      </span>
                      <span
                        data-testid="play-roll-result"
                        className="font-mono-num text-base font-black text-white"
                      >
                        🎲 {myRevealedRoll.die1} + {myRevealedRoll.die2} = {myRevealedRoll.total}
                      </span>
                    </div>
                    <div className="rounded-lg bg-slate-900/90 p-2 text-slate-200">
                      {tr('Avance:', 'Move:')} #{myRevealedRoll.fromPosition} →{' '}
                      <strong className="text-amber-300">
                        #{myRevealedRoll.toPosition} ({landedTile ? tTileName(landedTile) : ''})
                      </strong>
                      {myRevealedRoll.crossedStart && (
                        <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          +{tMc(sessionView.rules.lapBonusCents)} START
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-center font-semibold text-slate-300">
                    {tr(
                      `Cierre de ronda — Posición actual #${myTeam.position} (${landedTile ? tTileName(landedTile) : ''})`,
                      `Round closing — Current position #${myTeam.position} (${landedTile ? tTileName(landedTile) : ''})`
                    )}
                  </div>
                )}

                {myTransfersThisRound.length > 0 ? (
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {myTransfersThisRound.map((xfer, i) => (
                      <div
                        key={i}
                        className="rounded border border-slate-800 bg-slate-900/70 px-2 py-1 text-[11px] text-slate-300"
                      >
                        • {xfer.description}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center text-[11px] text-slate-400">
                    {tr(
                      'Sin cobros ni cargos directos en esta liquidación.',
                      'No direct collections or charges in this settlement.'
                    )}
                  </div>
                )}
              </section>
            )}

            {sessionView.phase === 'INVEST' && (
              <div data-testid="play-invest-section" className="flex flex-1 flex-col gap-2">
                {/* Pending 3-Char Physical Code Banner if team answered right and closed modal */}
                {pendingProductCodeQuizzes.length > 0 && (
                  <div className="space-y-1">
                    {pendingProductCodeQuizzes.map((pq) => (
                      <button
                        key={pq.id}
                        type="button"
                        data-testid={`play-pending-product-code-btn-${pq.tileIndex}`}
                        disabled={!isCaptain}
                        onClick={() => {
                          if (!isCaptain) return;
                          setProductCodeInput('');
                          setProductCodeError(null);
                          setActiveQuiz(pq);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border-2 border-amber-400/75 bg-gradient-to-r from-amber-950/80 to-emerald-950/80 px-3 py-2 text-left text-xs shadow-lg disabled:opacity-70 disabled:cursor-not-allowed"
                      >
                        <div className="min-w-0 leading-tight">
                          <div className="font-display text-[10px] font-black uppercase text-amber-300">
                            {tr('🔑 Código de 3 cifras pendiente', '🔑 Pending 3-character code')}
                          </div>
                          <div className="font-extrabold text-white truncate">
                            {tr('Activar', 'Activate')} #{pq.tileIndex} {pq.productName}
                          </div>
                        </div>
                        <span className="rounded-lg bg-amber-400 px-2 py-1 text-[10px] font-black text-slate-950 shrink-0">
                          {isCaptain ? tr('Ingresar →', 'Enter →') : tr('Solo operador', 'Operator only')}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Primary Opportunity: Acquire Own Landed Product via Multiple-Choice Question + 3-Char Code (0 MC) */}
                {hasLandedOwnInactive && landedProduct ? (
                  (() => {
                    const failedLandedThisRound = myRoundQuizzes.some(
                      (q) => q.tileIndex === landedProduct.tileIndex && q.status === 'FAILED'
                    );
                    return (
                      <section className="glass-card border-2 border-emerald-400/70 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-[11px] font-black uppercase text-emerald-400">
                            {tr('🧠 Adquirir Casilla Propia', '🧠 Acquire Own Tile')}
                          </span>
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                            {tr(
                              `0 MC • Efectivo R${sessionView.currentRoundId + 1}`,
                              `0 MC • Effective R${sessionView.currentRoundId + 1}`
                            )}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-1 text-xs">
                          <strong className="flex items-center gap-1.5 text-white min-w-0">
                            <span
                              style={{ borderColor: company.color }}
                              className="shrink-0 rounded border bg-slate-950 px-1.5 py-[1px] font-mono-num text-[10px] font-black text-white"
                            >
                              P{getCompanyProductNumber(myCompanyId, landedProduct.tileIndex, sessionView.tiles) ?? 1}
                            </span>
                            <span className="truncate">
                              #{landedProduct.tileIndex} {landedProduct.name}
                            </span>
                          </strong>
                          <span className="font-mono-num text-emerald-300 font-bold shrink-0">
                            {tr('Renta', 'Rent')} {tMc(landedProduct.baseRentCents)}
                          </span>
                        </div>
                        <button
                          type="button"
                          data-testid="play-buy-product-btn"
                          disabled={!connected || !isCaptain || failedLandedThisRound}
                          onClick={() => handleStartProductQuiz(landedProduct.tileIndex)}
                          className={`mt-2 w-full py-2 text-xs font-black ${
                            failedLandedThisRound || isSpectator
                              ? 'btn-secondary opacity-65'
                              : 'btn-success'
                          }`}
                        >
                          {failedLandedThisRound
                            ? tr('✕ Pregunta fallada en esta ronda', '✕ Question missed this round')
                            : isSpectator
                              ? tr('👁 Solo lectura — Adquiere el operador', '👁 Read-only — Operator acquires')
                              : tr('🧠 Responder Pregunta para Adquirir (0 MC)', '🧠 Answer Question to Acquire (0 MC)')}
                        </button>
                      </section>
                    );
                  })()
                ) : hasPityProductUnlocked ? (
                  <section
                    data-testid="play-pity-unlock-card"
                    className="glass-card border-2 border-emerald-400/75 bg-gradient-to-br from-emerald-950/60 via-slate-900/95 to-slate-950 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-display text-[10px] font-black uppercase text-emerald-300">
                        {tr('🎯 Garantía 3 Tiradas Desbloqueada', '🎯 3-Roll Guarantee Unlocked')}
                      </span>
                      <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono-num text-[9px] font-black text-amber-300 shrink-0">
                        {isSpectator ? tr('Solo operador', 'Operator only') : tr('Elige 1 • 0 MC', 'Pick 1 • 0 MC')}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] leading-snug text-slate-300">
                      {tr(
                        `Completaste ${rollsWithoutOwn} tiradas sin caer en un producto propio. `,
                        `You completed ${rollsWithoutOwn} rolls without landing on an own product. `
                      )}
                      {isSpectator
                        ? tr(
                            'El operador puede elegir 1 producto disponible:',
                            'The operator can choose 1 available product:'
                          )
                        : tr(
                            'Elige 1 producto disponible y responde su pregunta para adquirirlo:',
                            'Pick 1 available product and answer its question to acquire it:'
                          )}
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      {ownInactiveProducts.map((p) => (
                        <button
                          key={p.tileIndex}
                          type="button"
                          data-testid={`play-pity-acquire-${p.tileIndex}`}
                          disabled={!connected || !isCaptain || failedRemotePityThisRound}
                          onClick={() => handleStartProductQuiz(p.tileIndex)}
                          className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-left transition-all active:scale-[0.98] disabled:cursor-not-allowed ${
                            failedRemotePityThisRound || isSpectator
                              ? 'border-slate-700 bg-slate-900/60 text-slate-400 opacity-60'
                              : 'border-emerald-400/60 bg-emerald-950/70 text-white hover:border-emerald-300'
                          }`}
                        >
                          <div className="min-w-0 leading-tight">
                            <div className="flex items-center gap-1 font-mono-num text-[9px] font-black text-emerald-300">
                              <span
                                style={{ borderColor: company.color }}
                                className="rounded border bg-slate-950 px-1 py-[0.5px] text-[8px] text-white"
                              >
                                P{getCompanyProductNumber(myCompanyId, p.tileIndex, sessionView.tiles) ?? 1}
                              </span>
                              <span>#{p.tileIndex}</span>
                            </div>
                            <div className="truncate text-[10px] font-extrabold">{p.name}</div>
                          </div>
                          <span className="text-[11px] shrink-0">
                            {failedRemotePityThisRound ? '✕' : isSpectator ? '👁' : '🧠'}
                          </span>
                        </button>
                      ))}
                    </div>
                    {failedRemotePityThisRound && (
                      <div className="mt-1.5 text-center text-[10px] font-bold text-rose-300">
                        {tr(
                          'Intento de garantía fallado en esta ronda (se reintenta en la siguiente).',
                          'Guarantee attempt missed this round (retry next round).'
                        )}
                      </div>
                    )}
                  </section>
                ) : (
                  <section className="glass-card border border-slate-700/80 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-[10px] font-extrabold uppercase text-cyan-400">
                        {tr('Fase de Inversión Activa', 'Investment Phase Active')}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {ownInactiveProducts.length > 0 && (
                          <span
                            data-testid="play-pity-progress-badge"
                            className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono-num text-[9px] font-black text-amber-300"
                            title={tr(
                              'Tras 3 tiradas sin caer en un producto propio disponible se habilita elegir 1',
                              'After 3 rolls without landing on an available own product you unlock picking 1'
                            )}
                          >
                            🎯 {rollsWithoutOwn}/{PRODUCT_PITY_ROLL_THRESHOLD}
                          </span>
                        )}
                        {myRevealedRoll && (
                          <span className="font-mono-num text-[10px] text-slate-300">
                            🎲 {myRevealedRoll.total} → #{myTeam.position}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-300">
                      {tr('Casilla actual:', 'Current tile:')}{' '}
                      <strong className="text-white">
                        #{myTeam.position} {landedTile ? tTileName(landedTile) : ''}
                      </strong>
                      {landedProduct && landedProduct.founderCompanyId === myCompanyId && landedProduct.active
                        ? tr(' (Producto propio ya activo)', ' (Own product already active)')
                        : tr(' — Usa Servidores, Bolsa 25% o Banca.', ' — Use Servers, 25% Market, or Bank.')}
                    </div>
                    {canQuickOfferLanded && landedProduct && (
                      <button
                        type="button"
                        data-testid="play-quick-offer-landed-btn"
                        onClick={() => handleQuickSelectOfferProduct(landedProduct.tileIndex)}
                        className="mt-2 flex w-full items-center justify-between rounded-lg border border-cyan-400/50 bg-cyan-950/60 px-2.5 py-1.5 text-[11px] font-extrabold text-cyan-200 hover:border-cyan-300"
                      >
                        <span>
                          {tr(
                            `🤝 Ofertar 25% por #${landedProduct.tileIndex} ${landedProduct.name}`,
                            `🤝 Offer 25% for #${landedProduct.tileIndex} ${landedProduct.name}`
                          )}
                        </span>
                        <span>→</span>
                      </button>
                    )}
                  </section>
                )}

                {/* Quick Server Purchase & Rival Server Hack */}
                <section className="glass-card flex-1 p-2.5 flex flex-col min-h-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display text-[10px] font-extrabold uppercase text-cyan-400 truncate">
                      {tr(
                        `🖥 Servidores • Cupo ${teamCommittedServers}/${serverAllowanceMax}`,
                        `🖥 Servers • Quota ${teamCommittedServers}/${serverAllowanceMax}`
                      )}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {isServerHackingAllowed && (
                        <button
                          type="button"
                          data-testid="play-turn-hack-server-btn"
                          disabled={!connected || !isCaptain || myTeam.inDefault}
                          onClick={handleOpenHackModal}
                          className="rounded-md border border-fuchsia-400/60 bg-fuchsia-950/75 px-1.5 py-0.5 text-[9px] font-black text-fuchsia-200 hover:bg-fuchsia-900/80 disabled:opacity-50"
                          title={tr(
                            'Hackear un servidor activado por otra empresa usando su código de 4 caracteres',
                            'Hack a server activated by another company using its 4-character code'
                          )}
                        >
                          {tr('👾 Hackear', '👾 Hack')}
                        </button>
                      )}
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                        {tMc(sessionView.rules.serverPriceCents, false)} MC • +50%
                      </span>
                    </div>
                  </div>

                  {ownActiveProducts.length === 0 ? (
                    <div
                      data-testid="play-no-products-hub"
                      className="mt-2 flex flex-1 flex-col justify-between gap-2.5"
                    >
                      <div className="rounded-xl border border-slate-700/70 bg-gradient-to-br from-slate-900/95 via-[#0b1930] to-slate-950 p-2.5 text-center">
                        <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/15 text-base shadow-inner shadow-cyan-500/20">
                          🏗️
                        </div>
                        <div className="mt-1 text-xs font-extrabold text-white">
                          {tr('Sin productos propios activos aún', 'No active own products yet')}
                        </div>
                        <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
                          {tr(
                            'Aterriza en tus casillas para activarlos y desbloquear servidores:',
                            'Land on your tiles to activate them and unlock servers:'
                          )}
                        </p>
                        <div className="mt-2 grid grid-cols-2 gap-1">
                          {ownAllProducts.map((p) => {
                            const pNum =
                              getCompanyProductNumber(myCompanyId, p.tileIndex, sessionView.tiles) ?? 1;
                            return (
                              <div
                                key={p.tileIndex}
                                className="flex items-center justify-between gap-1 rounded-lg border border-slate-800 bg-slate-950/80 px-1.5 py-1 text-[10px]"
                              >
                                <span className="flex items-center gap-1 shrink-0">
                                  <span
                                    style={{ borderColor: company.color }}
                                    className="rounded border bg-slate-900 px-1 font-mono-num text-[8px] font-black text-white"
                                  >
                                    P{pNum}
                                  </span>
                                  <span className="font-mono-num font-black text-cyan-300">
                                    #{p.tileIndex}
                                  </span>
                                </span>
                                <span className="truncate font-semibold text-slate-200">
                                  {p.name}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          data-testid="play-empty-goto-market"
                          onClick={() => setActiveTab('MARKET')}
                          className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-cyan-400/45 bg-gradient-to-br from-cyan-950/90 via-sky-950/75 to-slate-950 p-2.5 text-left shadow-lg shadow-cyan-950/40 transition-all hover:border-cyan-300 active:scale-[0.98]"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-400/40 bg-cyan-400/15 text-sm">
                              🤝
                            </span>
                            <span className="rounded-full bg-cyan-500/20 px-1.5 py-0.5 font-mono-num text-[8px] font-black text-cyan-300">
                              {tr(
                                `${negotiableActiveProducts.length} activos`,
                                `${negotiableActiveProducts.length} active`
                              )}
                            </span>
                          </div>
                          <div className="mt-2">
                            <div className="font-display text-[11px] font-black text-white">
                              {tr('Bolsa 25%', '25% Market')}
                            </div>
                            <div className="mt-0.5 text-[9px] leading-tight text-slate-300">
                              {tr('Compra acciones de rivales', 'Buy rival share blocks')}
                            </div>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[9px] font-extrabold text-cyan-300">
                            <span>{tr('Explorar', 'Explore')}</span>
                            <span className="transition-transform group-hover:translate-x-0.5">→</span>
                          </div>
                        </button>

                        <button
                          type="button"
                          data-testid="play-empty-goto-bank"
                          onClick={() => setActiveTab('BANK')}
                          className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-amber-400/45 bg-gradient-to-br from-amber-950/85 via-slate-900/90 to-slate-950 p-2.5 text-left shadow-lg shadow-amber-950/30 transition-all hover:border-amber-300 active:scale-[0.98]"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-400/15 text-sm">
                              🏦
                            </span>
                            <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 font-mono-num text-[8px] font-black text-amber-300">
                              10% • {sessionView.rules.loanTermRounds}R
                            </span>
                          </div>
                          <div className="mt-2">
                            <div className="font-display text-[11px] font-black text-white">
                              {tr('Préstamos', 'Loans')}
                            </div>
                            <div className="mt-0.5 text-[9px] leading-tight text-slate-300">
                              {tr('Liquidez en Banca', 'Bank liquidity')}
                            </div>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[9px] font-extrabold text-amber-300">
                            <span>{isSpectator ? tr('Ver Banca', 'View Bank') : tr('Solicitar', 'Request')}</span>
                            <span className="transition-transform group-hover:translate-x-0.5">→</span>
                          </div>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1.5 space-y-1.5 overflow-y-auto">
                      {ownActiveProducts.map((prod) => {
                        const totalSrv = prod.servers + prod.pendingServersNextRound;
                        const ownBlocks = prod.blocks.filter(
                          (b) => b.ownerCompanyId === myCompanyId
                        ).length;
                        const atMax = totalSrv >= sessionView.rules.maxServersPerProduct;
                        const hasAllowance = remainingServerSlots > 0;
                        const canAfford = availableCash >= sessionView.rules.serverPriceCents;
                        const canReassignFromHere =
                          ownActiveProducts.length >= 2 && totalSrv > 0 && !myTeam.inDefault && isCaptain;
                        return (
                          <div
                            key={prod.tileIndex}
                            className="flex items-center justify-between gap-1.5 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 font-bold text-white truncate">
                                <span
                                  style={{ borderColor: company.color }}
                                  className="shrink-0 rounded border bg-slate-950 px-1 py-[0.5px] font-mono-num text-[9px] font-black text-white"
                                >
                                  P{getCompanyProductNumber(myCompanyId, prod.tileIndex, sessionView.tiles) ?? 1}
                                </span>
                                <span className="truncate">
                                  #{prod.tileIndex} {prod.name} (🖥 {totalSrv}/{sessionView.rules.maxServersPerProduct})
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {tr('Renta:', 'Rent:')}{' '}
                                <strong className="text-emerald-300">
                                  {tMc(Math.round(prod.baseRentCents * (1 + 0.5 * totalSrv)))}
                                </strong>{' '}
                                • {tr('Tus bloques:', 'Your blocks:')} {ownBlocks * 25}%
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {canReassignFromHere && (
                                <button
                                  type="button"
                                  data-testid={`play-reassign-server-${prod.tileIndex}`}
                                  disabled={!connected}
                                  onClick={() => setReassignFromTile(prod.tileIndex)}
                                  className="btn-secondary text-[10px] py-1 px-2"
                                  title={tr(
                                    'Reasignar servidor a otro producto propio',
                                    'Reassign server to another own product'
                                  )}
                                >
                                  {tr('⇄ Mover', '⇄ Move')}
                                </button>
                              )}
                              <button
                                type="button"
                                data-testid={`play-buy-server-${prod.tileIndex}`}
                                disabled={
                                  !connected ||
                                  !isCaptain ||
                                  myTeam.inDefault ||
                                  atMax ||
                                  !hasAllowance ||
                                  !canAfford
                                }
                                onClick={() => handleOpenServerCodeModal(prod.tileIndex)}
                                className={`text-[11px] py-1 px-2 ${
                                  isSpectator || (!hasAllowance && !atMax)
                                    ? 'btn-secondary opacity-65'
                                    : 'btn-primary'
                                }`}
                              >
                                {isSpectator
                                  ? tr('👁 Solo ver', '👁 View only')
                                  : atMax
                                    ? tr(
                                        `✓ Máx (${sessionView.rules.maxServersPerProduct})`,
                                        `✓ Max (${sessionView.rules.maxServersPerProduct})`
                                      )
                                    : !hasAllowance
                                      ? tr(
                                          `Cupo ${teamCommittedServers}/${serverAllowanceMax}`,
                                          `Quota ${teamCommittedServers}/${serverAllowanceMax}`
                                        )
                                      : `🔑 +Srv (${tMc(sessionView.rules.serverPriceCents, false)})`}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {sessionView.phase === 'FINISHED' && (
              <section className="glass-card flex flex-1 flex-col items-center justify-center p-4 text-center">
                <div className="text-3xl">🏆</div>
                <div className="font-display mt-1 text-base font-black text-amber-300">
                  {tr('PARTIDA FINALIZADA', 'GAME FINISHED')}
                </div>
                <div className="mt-1 text-xs text-slate-200">
                  {tr('Puesto Final:', 'Final Rank:')}{' '}
                  <strong className="text-white">#{myRanking?.rank ?? 1}</strong> •{' '}
                  {tr('Patrimonio:', 'Net Worth:')}{' '}
                  <strong className="font-mono-num text-emerald-400">
                    {tMc(myRanking?.netWorthCents ?? myTeam.cashCents)}
                  </strong>
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: ACTIVOS (All 4 Own Products + Rival 25% Shareholdings) */}
        {activeTab === 'ASSETS' && (
          <div data-testid="play-assets-panel" className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-display font-extrabold uppercase text-cyan-400">
                {tr(
                  `Tus 4 Productos (${ownActiveProducts.length}/4 Activos)`,
                  `Your 4 Products (${ownActiveProducts.length}/4 Active)`
                )}
              </span>
              <span className="text-[10px] text-emerald-300">
                {tr(
                  `Cupo Srv: ${teamCommittedServers}/${serverAllowanceMax} (1/producto • reasignables)`,
                  `Srv Quota: ${teamCommittedServers}/${serverAllowanceMax} (1/product • reassignable)`
                )}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {ownAllProducts.map((prod) => {
                const totalSrv = prod.servers + prod.pendingServersNextRound;
                const shieldedCount = myShieldedServers.filter(
                  (u) => u.tileIndex === prod.tileIndex
                ).length;
                const ownBlocks = prod.blocks.filter(
                  (b) => b.ownerCompanyId === myCompanyId
                ).length;
                const atMax = totalSrv >= sessionView.rules.maxServersPerProduct;
                const hasAllowance = remainingServerSlots > 0;
                const canAfford = availableCash >= sessionView.rules.serverPriceCents;
                const canReassignFromHere =
                  prod.active &&
                  ownActiveProducts.length >= 2 &&
                  totalSrv > 0 &&
                  !myTeam.inDefault &&
                  isCaptain;
                return (
                  <div
                    key={prod.tileIndex}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs ${
                      prod.active
                        ? 'border-emerald-500/40 bg-slate-900/95'
                        : 'border-slate-800 bg-slate-900/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          style={{ borderColor: company.color }}
                          className="shrink-0 rounded border bg-slate-950 px-1.5 py-[1px] font-mono-num text-[9px] font-black text-white"
                        >
                          P{getCompanyProductNumber(myCompanyId, prod.tileIndex, sessionView.tiles) ?? 1}
                        </span>
                        <span className="font-mono-num text-[10px] font-bold text-cyan-300">
                          #{prod.tileIndex}
                        </span>
                        <span className="font-extrabold text-white truncate">{prod.name}</span>
                        <span
                          className={`rounded px-1 py-[1px] text-[8px] font-black ${
                            prod.active
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {prod.active ? tr('ACTIVO', 'ACTIVE') : tr('INACTIVO', 'INACTIVE')}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono-num text-[10px] text-slate-400">
                        {tr('Valor', 'Value')} {tMc(prod.priceCents)} • {tr('Renta', 'Rent')}{' '}
                        <strong className="text-emerald-300">
                          {tMc(Math.round(prod.baseRentCents * (1 + 0.5 * totalSrv)))}
                        </strong>
                        {prod.active && ` • 🖥 ${totalSrv}/${sessionView.rules.maxServersPerProduct} • ${ownBlocks * 25}%`}
                        {shieldedCount > 0 && (
                          <span
                            className="ml-1 rounded bg-emerald-500/20 px-1 py-[0.5px] text-[9px] font-black text-emerald-300"
                            title={tr(
                              'Servidor recuperado y blindado (inmune a robos)',
                              'Recovered and shielded server (immune to theft)'
                            )}
                          >
                            🛡️×{shieldedCount}
                          </span>
                        )}
                      </div>
                    </div>

                    {!prod.active &&
                      (() => {
                        const awaitingForProd = pendingProductCodeQuizzes.find(
                          (pq) => pq.tileIndex === prod.tileIndex
                        );
                        if (awaitingForProd && sessionView.phase === 'INVEST') {
                          return (
                            <button
                              type="button"
                              disabled={!isCaptain}
                              onClick={() => {
                                if (!isCaptain) return;
                                setProductCodeInput('');
                                setProductCodeError(null);
                                setActiveQuiz(awaitingForProd);
                              }}
                              className={`text-[10px] py-1 px-2 shrink-0 ${
                                isCaptain ? 'btn-success' : 'btn-secondary opacity-60'
                              }`}
                            >
                              {isCaptain ? tr('🔑 Código (3)', '🔑 Code (3)') : tr('👁 Pendiente', '👁 Pending')}
                            </button>
                          );
                        }
                        if (hasPityProductUnlocked) {
                          return (
                            <button
                              type="button"
                              disabled={!connected || !isCaptain || failedRemotePityThisRound}
                              onClick={() => handleStartProductQuiz(prod.tileIndex)}
                              className={`text-[10px] py-1 px-2 shrink-0 ${
                                failedRemotePityThisRound || isSpectator
                                  ? 'btn-secondary opacity-60'
                                  : 'btn-success'
                              }`}
                            >
                              {failedRemotePityThisRound
                                ? tr('Fallado', 'Missed')
                                : isSpectator
                                  ? tr('👁 Solo ver', '👁 View only')
                                  : tr('🧠 Adquirir', '🧠 Acquire')}
                            </button>
                          );
                        }
                        return null;
                      })()}

                    {prod.active && sessionView.phase === 'INVEST' && (
                      <div className="flex items-center gap-1 shrink-0">
                        {canReassignFromHere && (
                          <button
                            type="button"
                            disabled={!connected}
                            onClick={() => setReassignFromTile(prod.tileIndex)}
                            className="btn-secondary text-[10px] py-1 px-1.5"
                          >
                            ⇄
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={
                            !connected ||
                            !isCaptain ||
                            myTeam.inDefault ||
                            atMax ||
                            !hasAllowance ||
                            !canAfford
                          }
                          onClick={() => handleOpenServerCodeModal(prod.tileIndex)}
                          className={`text-[10px] py-1 px-2 ${
                            isSpectator ? 'btn-secondary opacity-60' : 'btn-primary'
                          }`}
                        >
                          {isSpectator
                            ? tr('Solo ver', 'View only')
                            : atMax
                              ? tr('Máx', 'Max')
                              : !hasAllowance
                                ? tr('Cupo', 'Quota')
                                : '🔑 +Srv'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {(isServerHackingAllowed ||
              myHackedVictimUpgrades.length > 0 ||
              myShieldedServers.length > 0 ||
              myExecutedHacks.length > 0) && (
              <section
                data-testid="play-assets-hack-card"
                className="rounded-xl border border-fuchsia-500/50 bg-gradient-to-r from-fuchsia-950/60 via-purple-950/50 to-slate-950/90 p-2.5 text-xs space-y-2"
              >
                {isServerHackingAllowed && (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display text-[10px] font-extrabold uppercase text-fuchsia-300">
                        {tr('👾 Hackear Servidor Rival (0 MC)', '👾 Hack Rival Server (0 MC)')}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-300 leading-snug">
                        {ownProductsWithServerSpace.length > 0
                          ? tr(
                              'Ingresa el código de 4 caracteres activado por otra empresa para robar su servidor a uno de tus productos activos.',
                              'Enter the 4-character code activated by another company to steal its server onto one of your active products.'
                            )
                          : tr(
                              'Ingresa el código de 4 caracteres activado por otra empresa para sabotear/desactivar su servidor (activa un producto propio para robarlo).',
                              'Enter the 4-character code activated by another company to sabotage/disable its server (activate an own product to steal it).'
                            )}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="play-assets-hack-server-btn"
                      disabled={
                        !connected ||
                        !isCaptain ||
                        myTeam.inDefault ||
                        sessionView.phase !== 'INVEST'
                      }
                      onClick={handleOpenHackModal}
                      className="shrink-0 rounded-lg border border-fuchsia-400/70 bg-fuchsia-600/85 px-2.5 py-1.5 text-[10px] font-black text-white shadow hover:bg-fuchsia-500 disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {isSpectator
                        ? tr('👁 Solo ver', '👁 View only')
                        : sessionView.phase !== 'INVEST'
                          ? tr('Fase INVEST', 'INVEST Phase')
                          : tr('👾 Hackear', '👾 Hack')}
                    </button>
                  </div>
                )}

                {myHackedVictimUpgrades.length > 0 && (
                  <div
                    data-testid="play-recoverable-servers-list"
                    className="space-y-1.5 border-t border-fuchsia-500/25 pt-2"
                  >
                    <div className="flex items-center justify-between text-[10px] font-extrabold uppercase text-rose-300">
                      <span>
                        {tr(
                          '⚠ Servidores Hackeados — Recuperables',
                          '⚠ Hacked Servers — Recoverable'
                        )}
                      </span>
                      <span className="font-mono-num text-emerald-300">
                        {tr('Blindaje:', 'Shield:')} {tMc(serverRecoveryCostCents)}
                      </span>
                    </div>
                    {myHackedVictimUpgrades.map((h) => {
                      const canRecoverNow =
                        connected &&
                        isCaptain &&
                        !myTeam.inDefault &&
                        sessionView.phase === 'INVEST' &&
                        availableCash >= serverRecoveryCostCents &&
                        ownProductsWithServerSpace.length > 0 &&
                        recoveringUpgradeId === null;
                      return (
                        <div
                          key={`vic_${h.id}`}
                          data-testid={`play-hacked-server-item-${h.id}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/50 bg-rose-950/65 px-2.5 py-1.5 text-[10px]"
                        >
                          <div className="min-w-0 flex-1 text-rose-100">
                            <div className="font-bold truncate">
                              👾{' '}
                              {h.hackedByCompanyId
                                ? COMPANIES[h.hackedByCompanyId].shortName
                                : tr('Rival', 'Rival')}{' '}
                              {tr('hackeó', 'hacked')}{' '}
                              <strong className="font-mono-num">{h.codeUsed}</strong>{' '}
                              {tr('en', 'on')}{' '}
                              {sessionView.products[h.tileIndex]?.name ?? `#${h.tileIndex}`}
                            </div>
                            <div className="text-[9px] text-rose-200/85">
                              {tr(
                                `Paga ${tMc(serverRecoveryCostCents)} en INVEST para recuperarlo y blindarlo (no podrá volver a ser robado).`,
                                `Pay ${tMc(serverRecoveryCostCents)} during INVEST to recover and permanently shield it (cannot be stolen again).`
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid={`play-recover-server-btn-${h.id}`}
                            disabled={!canRecoverNow}
                            onClick={() => handleRecoverHackedServer(h.id)}
                            className="shrink-0 rounded-lg border border-emerald-400/70 bg-emerald-600 px-2.5 py-1.5 text-[10px] font-black text-white shadow hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            {recoveringUpgradeId === h.id
                              ? tr('Blindando...', 'Shielding...')
                              : isSpectator
                                ? tr('👁 Solo ver', '👁 View only')
                                : sessionView.phase !== 'INVEST'
                                  ? tr('En INVEST', 'In INVEST')
                                  : tr(
                                      `🛡️ Recuperar (${tMc(serverRecoveryCostCents, false)} MC)`,
                                      `🛡️ Recover (${tMc(serverRecoveryCostCents, false)} MC)`
                                    )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {myShieldedServers.length > 0 && (
                  <div
                    data-testid="play-shielded-servers-list"
                    className="space-y-1 border-t border-emerald-500/25 pt-1.5 text-[10px]"
                  >
                    <div className="font-extrabold uppercase text-emerald-300">
                      {tr(
                        `🛡️ Servidores Recuperados y Blindados (${myShieldedServers.length})`,
                        `🛡️ Recovered & Shielded Servers (${myShieldedServers.length})`
                      )}
                    </div>
                    {myShieldedServers.slice(0, 4).map((h) => (
                      <div
                        key={`shd_${h.id}`}
                        className="flex items-center justify-between gap-2 rounded bg-emerald-950/60 border border-emerald-500/35 px-2 py-1 text-emerald-200"
                      >
                        <span className="truncate">
                          🛡️ <strong className="font-mono-num">{h.codeUsed}</strong>{' '}
                          {tr('en', 'on')}{' '}
                          {sessionView.products[h.tileIndex]?.name ?? `#${h.tileIndex}`} —{' '}
                          {tr('Inmune a robos', 'Immune to theft')}
                        </span>
                        <span className="font-mono-num text-[9px] text-emerald-300 shrink-0">
                          R{h.recoveredAtRound ?? h.roundId}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {myExecutedHacks.length > 0 && (
                  <div className="space-y-1 border-t border-fuchsia-500/25 pt-1.5 text-[10px]">
                    {myExecutedHacks.slice(0, 3).map((h) => (
                      <div
                        key={`atk_${h.id}`}
                        className="flex items-center justify-between gap-2 rounded bg-slate-950/75 px-2 py-1 text-emerald-200"
                      >
                        <span className="truncate">
                          {tr('✓ Hackeaste', '✓ Hacked')}{' '}
                          <strong className="font-mono-num">{h.codeUsed}</strong>{' '}
                          {tr('de', 'from')} {COMPANIES[h.companyId].shortName}
                          {h.status === 'RECOVERED_SHIELDED'
                            ? tr(' (Recuperado por víctima)', ' (Recovered by victim)')
                            : h.hackedToTileIndex != null
                              ? ` → ${sessionView.products[h.hackedToTileIndex]?.name ?? `#${h.hackedToTileIndex}`}`
                              : tr(' (Sabotaje)', ' (Sabotage)')}
                        </span>
                        <span className="font-mono-num text-[9px] text-slate-400 shrink-0">
                          R{h.hackedAtRound ?? h.roundId}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {rivalShareProducts.length > 0 && (
              <div className="pt-1 border-t border-slate-800">
                <div className="text-[10px] font-bold uppercase text-amber-300 mb-1">
                  {tr('Participaciones 25% en Rivales', '25% Stakes in Rivals')}
                </div>
                <div className="space-y-1">
                  {rivalShareProducts.map((p) => {
                    const cnt = p.blocks.filter((b) => b.ownerCompanyId === myCompanyId).length;
                    return (
                      <div
                        key={p.tileIndex}
                        className="flex items-center justify-between rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="truncate font-bold text-slate-200">
                          #{p.tileIndex} {p.name} ({COMPANIES[p.founderCompanyId].shortName})
                        </span>
                        <span className="font-mono-num font-black text-amber-300 shrink-0">
                          {cnt * 25}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: BOLSA 25% (Incoming Offers & Send New Offer) */}
        {activeTab === 'MARKET' && (
          <div data-testid="play-market-panel" className="space-y-2.5">
            {incomingOffers.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-[10px] font-extrabold uppercase text-amber-400">
                    {tr(
                      `Ofertas Recibidas (${incomingOffers.length})`,
                      `Incoming Offers (${incomingOffers.length})`
                    )}
                  </span>
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                    {tr('Máx 1 por empresa', 'Max 1 per company')}
                  </span>
                </div>
                {incomingOffers.map((off) => {
                  const pName = sessionView.products[off.tileIndex]?.name ?? `#${off.tileIndex}`;
                  const buyerMeta = COMPANIES[off.buyerCompanyId];
                  return (
                    <div
                      key={off.id}
                      data-testid={`play-incoming-offer-${off.id}`}
                      style={{ borderColor: `${buyerMeta.color}88` }}
                      className="rounded-xl border bg-amber-950/30 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 font-bold text-white">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <CompanyLogo companyId={off.buyerCompanyId} size="xs" />
                          <span className="truncate">{tr(`25% de ${pName}`, `25% of ${pName}`)}</span>
                        </span>
                        <span className="font-mono-num text-amber-300 shrink-0">
                          {tMc(off.priceCents)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-300">
                        {tr('De:', 'From:')}{' '}
                        <strong style={{ color: buyerMeta.color }}>{buyerMeta.name}</strong>{' '}
                        {tr(
                          `(Efectivo R${sessionView.currentRoundId + 1})`,
                          `(Effective R${sessionView.currentRoundId + 1})`
                        )}
                      </div>
                      <div className="mt-0.5 text-[9px] text-amber-200/85">
                        {tr(
                          '⌛ Responde antes de que cierre la ventana INVEST o expirará automáticamente.',
                          '⌛ Respond before the INVEST window closes or it will expire automatically.'
                        )}
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          data-testid={`play-accept-offer-${off.id}`}
                          disabled={!connected || !isCaptain || sessionView.phase !== 'INVEST'}
                          onClick={async () => {
                            if (!isCaptain) return;
                            const ack = await emitAction('offer.respond', {
                              offerId: off.id,
                              actorCompanyId: myCompanyId,
                              decision: 'ACCEPT',
                            });
                            if (ack.ok) {
                              setFeedbackMsg(
                                tr(
                                  'Oferta de 25% aceptada (efectivo próxima ronda).',
                                  '25% offer accepted (effective next round).'
                                )
                              );
                            }
                          }}
                          className="btn-success text-xs py-1.5"
                        >
                          {tr('✓ Aceptar', '✓ Accept')}
                        </button>
                        <button
                          type="button"
                          data-testid={`play-reject-offer-${off.id}`}
                          disabled={!connected || !isCaptain || sessionView.phase !== 'INVEST'}
                          onClick={() => {
                            if (!isCaptain) return;
                            emitAction('offer.respond', {
                              offerId: off.id,
                              actorCompanyId: myCompanyId,
                              decision: 'REJECT',
                            });
                          }}
                          className="btn-danger text-xs py-1.5"
                        >
                          {tr('✕ Rechazar', '✕ Reject')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <section className="glass-card p-3 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-[10px] font-extrabold uppercase text-cyan-400">
                  {tr('Ofertar 25% en Productos Activos', 'Offer 25% on Active Products')}
                  {sessionView.phase !== 'INVEST' ? tr(' (Fase INVEST)', ' (INVEST Phase)') : ''}
                </span>
                <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono-num text-[9px] font-bold text-cyan-300">
                  {tr(
                    `Máx 1/ronda · ${negotiableActiveProducts.length} disp.`,
                    `Max 1/round · ${negotiableActiveProducts.length} avail.`
                  )}
                </span>
              </div>

              {offerLockedThisRound && (
                <div
                  data-testid="play-offer-limit-banner"
                  className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold ${
                    myPendingSentOffer
                      ? 'border-amber-400/50 bg-amber-950/40 text-amber-200'
                      : 'border-slate-700 bg-slate-900/90 text-slate-300'
                  }`}
                >
                  {myPendingSentOffer ? (
                    <>
                      ⏳ <strong>{tr('Oferta pendiente de respuesta', 'Offer awaiting response')}</strong> (
                      {tr(
                        `25% de ${sessionView.products[myPendingSentOffer.tileIndex]?.name ?? `#${myPendingSentOffer.tileIndex}`}`,
                        `25% of ${sessionView.products[myPendingSentOffer.tileIndex]?.name ?? `#${myPendingSentOffer.tileIndex}`}`
                      )}
                      ).{' '}
                      {tr(
                        'No puedes enviar otra oferta hasta recibir respuesta o cerrar la ventana de inversión (si no responden antes del cierre, expirará automáticamente).',
                        'You cannot send another offer until you receive a response or the investment window closes (if unanswered before close, it expires automatically).'
                      )}
                    </>
                  ) : myOfferThisRound ? (
                    <>
                      🔒{' '}
                      <strong>
                        {tr(
                          `Cupo de oferta utilizado en Ronda ${sessionView.currentRoundId}`,
                          `Offer quota used in Round ${sessionView.currentRoundId}`
                        )}
                      </strong>{' '}
                      (
                      {myOfferThisRound.status === 'ACCEPTED'
                        ? tr('Aceptada', 'Accepted')
                        : myOfferThisRound.status === 'REJECTED'
                          ? tr('Rechazada', 'Rejected')
                          : tr('Expirada', 'Expired')}
                      ).{' '}
                      {tr(
                        'Espera a que se habilite la próxima fase de inversión para enviar otra oferta.',
                        'Wait until the next investment phase opens to send another offer.'
                      )}
                    </>
                  ) : null}
                </div>
              )}

              {negotiableActiveProducts.length > 0 ? (
                <>
                  {/* Quick Visual Picker of Active Rival Products */}
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {negotiableActiveProducts.map((p) => {
                      const isPicked = p.tileIndex === offerTileIndex;
                      const fc = COMPANIES[p.founderCompanyId];
                      return (
                        <button
                          key={p.tileIndex}
                          type="button"
                          data-testid={`play-market-product-pill-${p.tileIndex}`}
                          disabled={!isCaptain || offerLockedThisRound}
                          onClick={() => handleQuickSelectOfferProduct(p.tileIndex)}
                          style={{
                            borderColor: isPicked ? fc.color : 'rgba(148,163,184,0.28)',
                            backgroundColor: isPicked ? `${fc.color}24` : 'rgba(15,23,42,0.85)',
                          }}
                          className="flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-left transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
                        >
                          <CompanyLogo companyId={p.founderCompanyId} size="xs" />
                          <div className="leading-tight">
                            <div className="text-[10px] font-extrabold text-white whitespace-nowrap">
                              <span className="font-mono-num text-cyan-300">
                                P{getCompanyProductNumber(p.founderCompanyId, p.tileIndex, sessionView.tiles) ?? 1}
                              </span>{' '}
                              #{p.tileIndex} {p.name}
                            </div>
                            <div className="font-mono-num text-[8px] text-slate-300">
                              {fc.badge} • R:{tMc(Math.round(p.baseRentCents * (1 + 0.5 * (p.servers + p.pendingServersNextRound))), false)} MC
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1.5">
                    <select
                      data-testid="play-offer-product-select"
                      disabled={!isCaptain || offerLockedThisRound}
                      value={offerTileIndex}
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        handleQuickSelectOfferProduct(idx);
                      }}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white disabled:opacity-55 disabled:cursor-not-allowed"
                    >
                      {negotiableActiveProducts.map((p) => (
                        <option key={p.tileIndex} value={p.tileIndex}>
                          #{p.tileIndex} {p.name} ({COMPANIES[p.founderCompanyId].shortName})
                        </option>
                      ))}
                    </select>

                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        data-testid="play-offer-seller-select"
                        disabled={!isCaptain || offerLockedThisRound}
                        value={offerSellerId}
                        onChange={(e) => setOfferSellerId(e.target.value as CompanyId)}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-white disabled:opacity-55 disabled:cursor-not-allowed"
                      >
                        {validOfferSellers.map((cid) => {
                          const sellerBlocksCnt =
                            selectedOfferProduct?.blocks.filter((b) => b.ownerCompanyId === cid)
                              .length ?? 0;
                          return (
                            <option key={cid} value={cid}>
                              {tr('Vende:', 'Seller:')} {COMPANIES[cid].shortName} ({sellerBlocksCnt * 25}%)
                            </option>
                          );
                        })}
                      </select>

                      <input
                        data-testid="play-offer-price-input"
                        type="number"
                        min={1}
                        disabled={!isCaptain || offerLockedThisRound}
                        value={offerPriceMc}
                        onChange={(e) => setOfferPriceMc(e.target.value)}
                        placeholder={tr('Precio MC', 'Price MC')}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 font-mono-num text-xs text-white disabled:opacity-55 disabled:cursor-not-allowed"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="play-send-offer-btn"
                    disabled={
                      !connected ||
                      !isCaptain ||
                      myTeam.inDefault ||
                      sessionView.phase !== 'INVEST' ||
                      offerLockedThisRound ||
                      validOfferSellers.length === 0
                    }
                    onClick={async () => {
                      if (!isCaptain || offerLockedThisRound) return;
                      const ack = await emitAction('offer.create', {
                        buyerCompanyId: myCompanyId,
                        sellerCompanyId: offerSellerId,
                        tileIndex: offerTileIndex,
                        priceCents: toCents(Number(offerPriceMc)),
                      });
                      if (ack.ok) {
                        setFeedbackMsg(
                          tr(
                            `Oferta privada de 25% enviada a ${COMPANIES[offerSellerId].shortName}.`,
                            `Private 25% offer sent to ${COMPANIES[offerSellerId].shortName}.`
                          )
                        );
                      }
                    }}
                    className="btn-primary w-full py-2 text-xs"
                  >
                    {isSpectator
                      ? tr('👁 Modo Espectador (Solo Ver)', '👁 Spectator Mode (View Only)')
                      : myPendingSentOffer
                        ? tr('⏳ Esperando respuesta de tu oferta...', '⏳ Waiting for offer response...')
                        : myOfferThisRound
                          ? tr(
                              `🔒 1 oferta ya usada en Ronda ${sessionView.currentRoundId}`,
                              `🔒 1 offer already used in Round ${sessionView.currentRoundId}`
                            )
                          : tr(
                              `Enviar Oferta (${offerPriceMc} MC por 25%)`,
                              `Send Offer (${offerPriceMc} MC for 25%)`
                            )}
                  </button>
                </>
              ) : (
                <div className="text-[11px] italic text-slate-400">
                  {tr(
                    'Aún no hay productos activos de otras empresas disponibles para ofertar el 25%.',
                    'No active products from other companies are available for 25% offers yet.'
                  )}
                </div>
              )}
            </section>

            {mySentOffers.length > 0 && (
              <section className="glass-card p-2.5 text-xs space-y-1.5">
                <div className="font-display text-[10px] font-extrabold uppercase text-slate-400">
                  {tr(
                    `Mis Ofertas Enviadas (${mySentOffers.length})`,
                    `My Sent Offers (${mySentOffers.length})`
                  )}
                </div>
                <div className="space-y-1">
                  {mySentOffers.map((off) => {
                    const pName = sessionView.products[off.tileIndex]?.name ?? `#${off.tileIndex}`;
                    return (
                      <div
                        key={off.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/90 px-2 py-1.5 text-[11px]"
                      >
                        <span className="truncate text-slate-200">
                          <span className="font-mono-num text-[9px] text-slate-400">
                            R{off.roundCreated}
                          </span>{' '}
                          25% {pName} ({COMPANIES[off.sellerCompanyId].badge}) ·{' '}
                          <strong className="font-mono-num text-white">
                            {tMc(off.priceCents, false)} MC
                          </strong>
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-black shrink-0 ${
                            off.status === 'ACCEPTED'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : off.status === 'REJECTED'
                                ? 'bg-rose-500/20 text-rose-300'
                                : off.status === 'PENDING'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : off.status === 'EXPIRED'
                                    ? 'bg-slate-700/80 text-slate-300'
                                    : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {off.status === 'ACCEPTED'
                            ? tr('✓ ACEPTADA', '✓ ACCEPTED')
                            : off.status === 'REJECTED'
                              ? tr('✕ RECHAZADA', '✕ REJECTED')
                              : off.status === 'PENDING'
                                ? tr('⏳ PENDIENTE', '⏳ PENDING')
                                : off.status === 'COUNTERED'
                                  ? tr('⇄ CONTRAOFERTA', '⇄ COUNTERED')
                                  : off.status === 'EXPIRED'
                                    ? tr('⌛ EXPIRADA', '⌛ EXPIRED')
                                    : off.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 4: BANCA (Debts, Loans, Repayment) */}
        {activeTab === 'BANK' && (
          <div data-testid="play-bank-panel" className="space-y-2.5">
            {myOpenDebts.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-display text-[10px] font-extrabold uppercase text-rose-400">
                  {tr(
                    `Obligaciones en Mora (${myOpenDebts.length})`,
                    `Overdue Obligations (${myOpenDebts.length})`
                  )}
                </div>
                {myOpenDebts.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/50 bg-rose-950/40 p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-rose-200 truncate">
                        {tr('A', 'To')} {rec.beneficiaryId}: {tMc(rec.remainingAmountCents)}
                      </div>
                      <div className="text-[10px] text-rose-300 truncate">{rec.description}</div>
                    </div>
                    <button
                      type="button"
                      data-testid={`play-pay-receivable-${rec.id}`}
                      disabled={!connected || !isCaptain || availableCash <= 0 || sessionView.phase !== 'INVEST'}
                      onClick={async () => {
                        if (!isCaptain) return;
                        const ack = await emitAction('receivable.pay', {
                          companyId: myCompanyId,
                          receivableId: rec.id,
                        });
                        if (ack.ok) {
                          setFeedbackMsg(
                            tr(
                              'Abono a obligación en mora registrado.',
                              'Overdue obligation payment recorded.'
                            )
                          );
                        }
                      }}
                      className="btn-success text-[11px] py-1.5 px-2.5 shrink-0"
                    >
                      {tr('Saldar', 'Settle')}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {myPoliceFines.length > 0 && (
              <div data-testid="play-police-fines-list" className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-blue-300">
                  {tr(
                    `🚔 Multas Policiales Recibidas (${myPoliceFines.length})`,
                    `🚔 Police Fines Received (${myPoliceFines.length})`
                  )}
                </div>
                {myPoliceFines.slice(0, 4).map((f) => (
                  <div
                    key={f.id}
                    className="rounded-xl border border-blue-500/45 bg-blue-950/40 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between font-bold text-blue-100">
                      <span>
                        {tr('🚔 Multa obligatoria:', '🚔 Mandatory fine:')} -{tMc(f.finedAmountCents ?? 0)}
                      </span>
                      <span className="font-mono-num text-[9px] text-blue-300">
                        R{f.finedAtRound ?? f.roundId}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-300">
                      {f.fineReason || (isEn && f.titleEn ? f.titleEn : f.title)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <section className="glass-card p-3 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display text-[10px] font-extrabold uppercase text-cyan-400">
                  {tr('Solicitar Préstamo Bancario', 'Request Bank Loan')}
                </span>
                <span className="text-[10px] text-slate-400">
                  {tr(
                    `Máx 1/ronda · 10% • ${sessionView.rules.loanTermRounds} rondas`,
                    `Max 1/round · 10% • ${sessionView.rules.loanTermRounds} rounds`
                  )}
                </span>
              </div>

              {loanLockedThisRound && (
                <div
                  data-testid="play-loan-limit-banner"
                  className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold ${
                    myPendingLoan
                      ? 'border-amber-400/50 bg-amber-950/40 text-amber-200'
                      : 'border-slate-700 bg-slate-900/90 text-slate-300'
                  }`}
                >
                  {myPendingLoan ? (
                    <>
                      ⏳ <strong>{tr('Solicitud en revisión por la Banca', 'Request under Bank review')}</strong> (
                      {tMc(myPendingLoan.principalCents)}).{' '}
                      {tr(
                        'No puedes solicitar otro préstamo hasta que responda o cierre la ventana de inversión (si no responde antes del cierre, expirará automáticamente).',
                        'You cannot request another loan until the Bank responds or the investment window closes (if unanswered before close, it expires automatically).'
                      )}
                    </>
                  ) : myLoanThisRound ? (
                    <>
                      🔒{' '}
                      <strong>
                        {tr(
                          `Cupo de préstamo utilizado en Ronda ${sessionView.currentRoundId}`,
                          `Loan quota used in Round ${sessionView.currentRoundId}`
                        )}
                      </strong>{' '}
                      (
                      {myLoanThisRound.status === 'ACTIVE' || myLoanThisRound.status === 'REPAID'
                        ? tr('Aprobado', 'Approved')
                        : myLoanThisRound.status === 'REJECTED'
                          ? tr('Rechazado', 'Rejected')
                          : myLoanThisRound.status === 'EXPIRED'
                            ? tr('Expirado sin respuesta', 'Expired unanswered')
                            : myLoanThisRound.status}
                      ).{' '}
                      {tr(
                        'Espera a que se habilite la próxima fase de inversión para solicitar otro.',
                        'Wait until the next investment phase opens to request another.'
                      )}
                    </>
                  ) : null}
                </div>
              )}

              <div className="grid grid-cols-4 gap-1">
                {['100', '200', '300', '500'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={!isCaptain || loanLockedThisRound}
                    onClick={() => setLoanPrincipalMc(amt)}
                    className={`rounded-lg border py-1 font-mono-num text-[11px] font-bold disabled:opacity-55 disabled:cursor-not-allowed ${
                      loanPrincipalMc === amt
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {amt} MC
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  data-testid="play-loan-amount-input"
                  type="number"
                  min={100}
                  max={500}
                  step={50}
                  disabled={!isCaptain || loanLockedThisRound}
                  value={loanPrincipalMc}
                  onChange={(e) => setLoanPrincipalMc(e.target.value)}
                  className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 font-mono-num text-xs text-white disabled:opacity-55 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  data-testid="play-request-loan-btn"
                  disabled={
                    !connected ||
                    !isCaptain ||
                    sessionView.phase !== 'INVEST' ||
                    loanLockedThisRound
                  }
                  onClick={async () => {
                    if (!isCaptain || loanLockedThisRound) return;
                    const ack = await emitAction('loan.request', {
                      companyId: myCompanyId,
                      principalCents: toCents(Number(loanPrincipalMc)),
                    });
                    if (ack.ok) {
                      setFeedbackMsg(
                        tr(
                          'Solicitud de préstamo enviada a la Banca (/bank).',
                          'Loan request sent to the Bank (/bank).'
                        )
                      );
                    }
                  }}
                  className="btn-primary flex-1 py-2 text-xs"
                >
                  {isSpectator
                    ? tr('👁 Modo Espectador (Solo Ver)', '👁 Spectator Mode (View Only)')
                    : myPendingLoan
                      ? tr('⏳ Esperando respuesta de Banca...', '⏳ Waiting for Bank response...')
                      : myLoanThisRound
                        ? tr(
                            `🔒 1 préstamo ya usado en Ronda ${sessionView.currentRoundId}`,
                            `🔒 1 loan already used in Round ${sessionView.currentRoundId}`
                          )
                        : tr(
                            `Pedir ${loanPrincipalMc} MC (Dev. ${Math.round(Number(loanPrincipalMc) * 1.1)})`,
                            `Borrow ${loanPrincipalMc} MC (Repay ${Math.round(Number(loanPrincipalMc) * 1.1)})`
                          )}
                </button>
              </div>
            </section>

            {pendingLoans.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-amber-300">
                  {tr(
                    `Solicitudes en Revisión (${pendingLoans.length})`,
                    `Requests Under Review (${pendingLoans.length})`
                  )}
                </div>
                {pendingLoans.map((ln) => (
                  <div
                    key={ln.id}
                    className="flex items-center justify-between rounded-xl border border-amber-400/40 bg-amber-950/30 px-2.5 py-1.5 text-xs"
                  >
                    <span className="text-amber-100">
                      {tr('⏳ Solicitud de', '⏳ Request for')}{' '}
                      <strong>{tMc(ln.principalCents)}</strong> (R{ln.roundRequested})
                    </span>
                    <span className="text-[10px] font-bold text-amber-300">
                      {tr('En Banca...', 'At Bank...')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {activeLoans.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {tr(`Préstamos Activos (${activeLoans.length})`, `Active Loans (${activeLoans.length})`)}
                </div>
                {activeLoans.map((ln) => (
                  <div
                    key={ln.id}
                    className="flex items-center justify-between rounded-xl bg-slate-900/90 px-2.5 py-2 text-xs"
                  >
                    <span>
                      {tr('Saldo:', 'Balance:')} <strong>{tMc(ln.remainingDueCents)}</strong> (
                      {tr(`Vence R${ln.dueRound}`, `Due R${ln.dueRound}`)})
                    </span>
                    <button
                      type="button"
                      data-testid={`play-repay-loan-${ln.id}`}
                      disabled={
                        !connected ||
                        !isCaptain ||
                        sessionView.phase !== 'INVEST' ||
                        availableCash < ln.remainingDueCents
                      }
                      onClick={() => {
                        if (!isCaptain) return;
                        emitAction('loan.repay', {
                          companyId: myCompanyId,
                          loanId: ln.id,
                        });
                      }}
                      className="btn-secondary text-[10px] py-1 px-2"
                    >
                      {tr('Amortizar', 'Repay')}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {expiredLoans.length > 0 && (
              <div data-testid="play-expired-loans-list" className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {tr(
                    `Solicitudes Expiradas sin Respuesta (${expiredLoans.length})`,
                    `Unanswered Expired Requests (${expiredLoans.length})`
                  )}
                </div>
                {expiredLoans.slice(0, 3).map((ln) => (
                  <div
                    key={ln.id}
                    className="rounded-xl border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between font-bold text-slate-300">
                      <span>
                        {tr(
                          `⌛ Préstamo ${tMc(ln.principalCents)} expirado`,
                          `⌛ Loan ${tMc(ln.principalCents)} expired`
                        )}
                      </span>
                      <span className="font-mono-num text-[9px] text-slate-400">
                        R{ln.roundRequested}
                      </span>
                    </div>
                    {ln.reason && (
                      <div className="mt-0.5 text-[10px] text-slate-400">{ln.reason}</div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {rejectedLoans.length > 0 && (
              <div data-testid="play-rejected-loans-list" className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-rose-400">
                  {tr(
                    `Solicitudes Rechazadas (${rejectedLoans.length})`,
                    `Rejected Requests (${rejectedLoans.length})`
                  )}
                </div>
                {rejectedLoans.slice(0, 3).map((ln) => (
                  <div
                    key={ln.id}
                    className="rounded-xl border border-rose-500/45 bg-rose-950/40 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between font-bold text-rose-200">
                      <span>
                        {tr(
                          `🚫 Préstamo ${tMc(ln.principalCents)} rechazado`,
                          `🚫 Loan ${tMc(ln.principalCents)} rejected`
                        )}
                      </span>
                      <span className="font-mono-num text-[9px] text-rose-300">
                        R{ln.roundRequested}
                      </span>
                    </div>
                    {ln.reason && (
                      <div className="mt-0.5 text-[10px] text-rose-300">{ln.reason}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* ZONE 5: FIXED BOTTOM NAVIGATION DOCK (ALL OPTIONS 1-TAP, ZERO PAGE SCROLL) */}
      <nav
        data-testid="play-bottom-nav"
        className="shrink-0 grid grid-cols-4 border-t border-slate-800 bg-slate-950/95 px-1.5 py-1.5 gap-1"
      >
        {(
          [
            {
              id: 'TURN' as const,
              icon: '🎯',
              label: tr('Turno', 'Turn'),
              badge:
                isCaptain &&
                ((sessionView.phase === 'ROLL' && !hasRolledThisRound) ||
                  canBuyLandedProduct ||
                  (isPityProductUnlocked && !failedRemotePityThisRound))
                  ? '!'
                  : null,
              badgeColor: 'bg-amber-400 text-slate-950',
            },
            {
              id: 'ASSETS' as const,
              icon: '🏢',
              label: tr('Activos', 'Assets'),
              badge: `${ownActiveProducts.length}/4`,
              badgeColor: 'bg-slate-800 text-cyan-300',
            },
            {
              id: 'MARKET' as const,
              icon: '🤝',
              label: tr('Bolsa 25%', '25% Market'),
              badge: incomingOffers.length > 0 ? String(incomingOffers.length) : null,
              badgeColor: 'bg-amber-400 text-slate-950',
            },
            {
              id: 'BANK' as const,
              icon: '🏦',
              label: tr('Banca', 'Bank'),
              badge: myOpenDebts.length > 0 ? String(myOpenDebts.length) : null,
              badgeColor: 'bg-rose-500 text-white',
            },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`play-tab-${tab.id.toLowerCase()}`}
              onClick={() => setActiveTab(tab.id)}
              className={`relative flex flex-col items-center justify-center rounded-xl py-1.5 transition-all ${
                isActive
                  ? 'bg-cyan-500/20 border border-cyan-400/60 text-cyan-300'
                  : 'border border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="text-sm leading-none">{tab.icon}</span>
              <span className="mt-0.5 text-[10px] font-extrabold leading-none">{tab.label}</span>
              {tab.badge && (
                <span
                  className={`absolute right-1.5 top-0.5 rounded-full px-1 py-[1px] font-mono-num text-[8px] font-black leading-none ${tab.badgeColor}`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* FULL 52-TILE BOARD MODAL OVERLAY (100% FIT, ZERO HORIZONTAL OR VERTICAL SCROLL) */}
      {showFullBoardModal && (
        <MobileFullBoard
          view={sessionView}
          myCompanyId={myCompanyId}
          initialTileIndex={myTeam.position}
          onClose={() => setShowFullBoardModal(false)}
          onSelectActiveProduct={
            isCaptain
              ? (idx) => {
                  setShowFullBoardModal(false);
                  handleQuickSelectOfferProduct(idx);
                }
              : undefined
          }
        />
      )}

      {/* MULTIPLE-CHOICE PRODUCT ACQUISITION QUIZ MODAL (0 MC, ZERO PAGE SCROLL) */}
      {activeQuiz && (
        <div
          data-testid="play-product-quiz-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-md"
        >
          <div className="glass-panel w-full max-w-md rounded-2xl border-2 border-emerald-400/55 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CompanyLogo companyId={myCompanyId} size="sm" />
                <div className="min-w-0 leading-tight">
                  <div className="font-display text-[11px] font-black uppercase text-emerald-400">
                    {tr('🧠 Adquirir Casilla (0 MC)', '🧠 Acquire Tile (0 MC)')}
                  </div>
                  <div className="text-xs font-extrabold text-white truncate">
                    P{getCompanyProductNumber(myCompanyId, activeQuiz.tileIndex, sessionView.tiles) ?? 1} • #{activeQuiz.tileIndex} {activeQuiz.productName}
                  </div>
                </div>
              </div>
              {activeQuiz.status !== 'PENDING' && (
                <button
                  type="button"
                  onClick={() => setActiveQuiz(null)}
                  className="text-slate-400 hover:text-white text-sm font-bold"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="rounded-xl border border-slate-700/80 bg-slate-900/95 p-3 text-xs font-bold leading-snug text-white">
              {activeQuiz.question}
            </div>

            {activeQuiz.status === 'PENDING' ? (
              <div className="space-y-1.5">
                {activeQuiz.options.map((opt, idx) => {
                  const letter = ['A', 'B', 'C', 'D'][idx];
                  return (
                    <button
                      key={idx}
                      type="button"
                      data-testid={`play-quiz-option-${idx}`}
                      disabled={quizSubmitting || !connected}
                      onClick={() => handleSubmitProductQuizAnswer(idx)}
                      className="flex w-full items-start gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2.5 text-left text-xs text-slate-100 transition-all hover:border-emerald-400 hover:bg-emerald-950/40 active:scale-[0.99]"
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono-num text-[10px] font-black text-emerald-300 border border-emerald-400/50">
                        {letter}
                      </span>
                      <span className="leading-snug font-semibold">{opt}</span>
                    </button>
                  );
                })}
              </div>
            ) : activeQuiz.status === 'WON_AWAITING_CODE' ? (
              <form onSubmit={handleActivateWonProductCode} className="space-y-2.5">
                <div
                  data-testid="play-quiz-result-banner"
                  className="rounded-xl border-2 border-emerald-400 bg-emerald-950/60 p-2.5 text-center text-emerald-200"
                >
                  <div className="font-display text-xs font-black">
                    {tr('✅ ¡RESPUESTA CORRECTA!', '✅ CORRECT ANSWER!')}
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold">
                    {tr(
                      `Aprobaste ${activeQuiz.productName}. Ingresa el código físico de 3 cifras para activarlo (0 MC).`,
                      `You passed ${activeQuiz.productName}. Enter the 3-character physical code to activate it (0 MC).`
                    )}
                  </div>
                </div>

                {activeQuiz.explanation && (
                  <div className="rounded-lg border border-slate-700 bg-slate-900/90 p-2 text-[10px] text-slate-300">
                    <strong className="text-cyan-300">{tr('Dato clave:', 'Key fact:')}</strong>{' '}
                    {activeQuiz.explanation}
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    {tr(
                      '🔑 Código Físico de 3 Caracteres (MAYÚSCULAS + Números)',
                      '🔑 3-Character Physical Code (UPPERCASE + Numbers)'
                    )}
                  </label>
                  <input
                    data-testid="play-product-code-input"
                    type="text"
                    inputMode="text"
                    autoCapitalize="characters"
                    autoComplete="off"
                    maxLength={3}
                    value={productCodeInput}
                    onChange={(e) => {
                      const next = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 3);
                      setProductCodeInput(next);
                      setProductCodeError(null);
                    }}
                    placeholder={tr('EJ. 6VD', 'E.G. 6VD')}
                    className="mt-1 w-full rounded-xl border-2 border-amber-400/60 bg-slate-950 px-3 py-2.5 text-center font-mono-num text-2xl font-black tracking-[0.55em] text-white uppercase placeholder:tracking-[0.2em] placeholder:text-slate-600 focus:border-emerald-400 focus:outline-none"
                    required
                  />
                </div>

                {productCodeError && (
                  <div
                    data-testid="play-product-code-error"
                    className="rounded-lg border border-rose-500/60 bg-rose-950/60 px-2.5 py-1.5 text-[11px] font-bold text-rose-200"
                  >
                    ⚠ {productCodeError}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveQuiz(null)}
                    className="btn-secondary py-2 text-xs font-bold"
                  >
                    {tr('Luego', 'Later')}
                  </button>
                  <button
                    type="submit"
                    data-testid="play-product-code-submit"
                    disabled={
                      productCodeSubmitting ||
                      !connected ||
                      productCodeInput.trim().length !== 3
                    }
                    className="btn-success py-2 text-xs font-black"
                  >
                    {productCodeSubmitting
                      ? tr('Validando...', 'Validating...')
                      : tr('✓ Activar (0 MC)', '✓ Activate (0 MC)')}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2.5">
                <div
                  data-testid="play-quiz-result-banner"
                  className={`rounded-xl border-2 p-3 text-center ${
                    activeQuiz.status === 'WON'
                      ? 'border-emerald-400 bg-emerald-950/60 text-emerald-200'
                      : 'border-rose-500 bg-rose-950/60 text-rose-200'
                  }`}
                >
                  <div className="font-display text-sm font-black">
                    {activeQuiz.status === 'WON'
                      ? tr('🎉 ¡CASILLA ADQUIRIDA Y ACTIVADA!', '🎉 TILE ACQUIRED & ACTIVATED!')
                      : tr('❌ RESPUESTA INCORRECTA', '❌ INCORRECT ANSWER')}
                  </div>
                  <div className="mt-1 text-xs font-semibold">
                    {activeQuiz.status === 'WON'
                      ? tr(
                          `Activaste ${activeQuiz.productName} con el código ${activeQuiz.codeUsed ?? ''} (0 MC, renta desde Ronda ${sessionView.currentRoundId + 1}).`,
                          `You activated ${activeQuiz.productName} with code ${activeQuiz.codeUsed ?? ''} (0 MC, rent starts Round ${sessionView.currentRoundId + 1}).`
                        )
                      : tr(
                          `No adquiriste ${activeQuiz.productName} durante esta ronda.`,
                          `You did not acquire ${activeQuiz.productName} this round.`
                        )}
                  </div>
                </div>

                {activeQuiz.explanation && (
                  <div className="rounded-lg border border-slate-700 bg-slate-900/90 p-2.5 text-[11px] text-slate-300">
                    <strong className="text-cyan-300">{tr('Dato clave:', 'Key fact:')}</strong>{' '}
                    {activeQuiz.explanation}
                  </div>
                )}

                <button
                  type="button"
                  data-testid="play-quiz-close-btn"
                  onClick={() => setActiveQuiz(null)}
                  className="btn-primary w-full py-2.5 text-xs font-black"
                >
                  {tr('Continuar', 'Continue')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SERVER PURCHASE + 4-CHAR PHYSICAL CODE MODAL (ZERO PAGE SCROLL) */}
      {serverCodeTargetTile !== null && sessionView.products[serverCodeTargetTile] && (
        (() => {
          const srvProd = sessionView.products[serverCodeTargetTile];
          const curSrv = srvProd.servers + srvProd.pendingServersNextRound;
          const srvCost = sessionView.rules.serverPriceCents;
          return (
            <div
              data-testid="play-server-code-modal"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-md"
            >
              <form
                onSubmit={handleSubmitServerCodePurchase}
                className="glass-panel w-full max-w-md rounded-2xl border-2 border-cyan-400/55 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/50 bg-cyan-500/20 text-lg">
                      🔑
                    </span>
                    <div className="min-w-0 leading-tight">
                      <div className="font-display text-[11px] font-black uppercase text-cyan-400">
                        {tr(
                          `Comprar Servidor (${curSrv + 1}/${sessionView.rules.maxServersPerProduct})`,
                          `Buy Server (${curSrv + 1}/${sessionView.rules.maxServersPerProduct})`
                        )}
                      </div>
                      <div className="text-xs font-extrabold text-white truncate">
                        P{getCompanyProductNumber(myCompanyId, srvProd.tileIndex, sessionView.tiles) ?? 1} • #{srvProd.tileIndex} {srvProd.name}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setServerCodeTargetTile(null);
                      setServerCodeInput('');
                      setServerCodeError(null);
                    }}
                    className="text-slate-400 hover:text-white text-sm font-bold"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-700/80 bg-slate-900/90 p-2.5 text-center font-mono-num">
                  <div>
                    <div className="font-sans text-[9px] text-slate-400">
                      {tr('Costo del Servidor', 'Server Cost')}
                    </div>
                    <div className="text-sm font-black text-amber-300">{tMc(srvCost)}</div>
                  </div>
                  <div>
                    <div className="font-sans text-[9px] text-slate-400">
                      {tr('Bono de Renta (R+1)', 'Rent Bonus (R+1)')}
                    </div>
                    <div className="text-sm font-black text-emerald-300">
                      {tr('+50% base', '+50% base')}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                    {tr(
                      'Código Físico de 4 Caracteres (MAYÚSCULAS + Números)',
                      '4-Character Physical Code (UPPERCASE + Numbers)'
                    )}
                  </label>
                  <input
                    data-testid="play-server-code-input"
                    type="text"
                    inputMode="text"
                    autoCapitalize="characters"
                    autoComplete="off"
                    maxLength={4}
                    value={serverCodeInput}
                    onChange={(e) => {
                      const next = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
                      setServerCodeInput(next);
                      setServerCodeError(null);
                    }}
                    placeholder={tr('EJ. 5RG6', 'E.G. 5RG6')}
                    className="mt-1.5 w-full rounded-xl border-2 border-cyan-500/50 bg-slate-950 px-3 py-3 text-center font-mono-num text-2xl font-black tracking-[0.45em] text-white uppercase placeholder:tracking-[0.2em] placeholder:text-slate-600 focus:border-cyan-300 focus:outline-none"
                    required
                  />
                  <p className="mt-1 text-center text-[10px] text-slate-400">
                    {tr(
                      'Código de uso único entregado en físico por la dirección del evento.',
                      'Single-use physical code provided by the event host.'
                    )}
                  </p>
                </div>

                {serverCodeError && (
                  <div
                    data-testid="play-server-code-error"
                    className="rounded-lg border border-rose-500/60 bg-rose-950/60 px-3 py-2 text-[11px] font-bold text-rose-200"
                  >
                    ⚠ {serverCodeError}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setServerCodeTargetTile(null);
                      setServerCodeInput('');
                      setServerCodeError(null);
                    }}
                    className="btn-secondary py-2.5 text-xs font-bold"
                  >
                    {tr('Cancelar', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    data-testid="play-server-code-submit"
                    disabled={
                      serverCodeSubmitting ||
                      !connected ||
                      serverCodeInput.trim().length !== 4 ||
                      availableCash < srvCost
                    }
                    className="btn-primary py-2.5 text-xs font-black"
                  >
                    {serverCodeSubmitting
                      ? tr('Validando...', 'Validating...')
                      : tr(`✓ Pagar ${tMc(srvCost, false)} MC`, `✓ Pay ${tMc(srvCost, false)} MC`)}
                  </button>
                </div>
              </form>
            </div>
          );
        })()
      )}

      {/* HACK RIVAL SERVER MODAL (4-CHAR ACTIVATED CODE FROM ANOTHER COMPANY) */}
      {showHackModal && (
        <div
          data-testid="play-hack-server-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-md"
        >
          <form
            onSubmit={handleSubmitServerHack}
            className="glass-panel w-full max-w-md rounded-2xl border-2 border-fuchsia-400/65 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-fuchsia-400/60 bg-fuchsia-500/20 text-lg">
                  👾
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="font-display text-[11px] font-black uppercase text-fuchsia-300">
                    {tr('Hackear Servidor Rival', 'Hack Rival Server')}
                  </div>
                  <div className="text-xs font-extrabold text-white truncate">
                    {hackTargetTile !== null
                      ? tr(
                          'Modo Robo • Transfiere el servidor a tu producto',
                          'Steal Mode • Transfers the server to your product'
                        )
                      : tr(
                          'Modo Sabotaje • Desactiva el servidor rival',
                          'Sabotage Mode • Disables the rival server'
                        )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowHackModal(false);
                  setHackCodeInput('');
                  setHackError(null);
                }}
                className="text-slate-400 hover:text-white text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border border-fuchsia-500/30 bg-slate-900/90 p-2.5 text-center font-mono-num">
              <div>
                <div className="font-sans text-[9px] text-slate-400">
                  {tr('Costo del Hackeo', 'Hack Cost')}
                </div>
                <div className="text-sm font-black text-emerald-300">0 MC</div>
              </div>
              <div>
                <div className="font-sans text-[9px] text-slate-400">
                  {tr(
                    `Efecto (R${sessionView.currentRoundId + 1})`,
                    `Effect (R${sessionView.currentRoundId + 1})`
                  )}
                </div>
                <div className="text-sm font-black text-fuchsia-300">
                  {hackTargetTile !== null
                    ? tr('+1 Srv Propio / −1 Rival', '+1 Own Srv / −1 Rival')
                    : tr('−1 Srv Rival', '−1 Rival Srv')}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                {tr('1. Destino del Servidor Hackeado', '1. Hacked Server Destination')}
              </label>
              <select
                data-testid="play-hack-target-select"
                value={hackTargetTile === null ? 'SABOTAGE' : String(hackTargetTile)}
                onChange={(e) => {
                  setHackTargetTile(
                    e.target.value === 'SABOTAGE' ? null : Number(e.target.value)
                  );
                  setHackError(null);
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white"
              >
                {ownProductsWithServerSpace.map((p) => {
                  const totalSrv = p.servers + p.pendingServersNextRound;
                  return (
                    <option key={p.tileIndex} value={String(p.tileIndex)}>
                      {tr('Robar', 'Steal')} → P{getCompanyProductNumber(myCompanyId, p.tileIndex, sessionView.tiles) ?? 1} #{p.tileIndex} {p.name} (🖥 {totalSrv}/{sessionView.rules.maxServersPerProduct})
                    </option>
                  );
                })}
                <option value="SABOTAGE">
                  {tr(
                    '💥 Solo Sabotear (Desactivar servidor rival sin instalar)',
                    '💥 Sabotage Only (Disable rival server without installing)'
                  )}
                </option>
              </select>
              {ownProductsWithServerSpace.length === 0 && (
                <p className="mt-1 text-[10px] text-amber-300">
                  {tr(
                    `No tienes productos propios activos con espacio libre (<${sessionView.rules.maxServersPerProduct} srv): se ejecutará en modo Sabotaje.`,
                    `You have no active own products with free capacity (<${sessionView.rules.maxServersPerProduct} srv): will execute in Sabotage mode.`
                  )}
                </p>
              )}
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300">
                {tr(
                  '2. Código de 4 Caracteres Activado por Otra Empresa',
                  '2. 4-Character Code Activated by Another Company'
                )}
              </label>
              <input
                data-testid="play-hack-code-input"
                type="text"
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={4}
                value={hackCodeInput}
                onChange={(e) => {
                  const next = e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, '')
                    .slice(0, 4);
                  setHackCodeInput(next);
                  setHackError(null);
                }}
                placeholder={tr('EJ. 5RG6', 'E.G. 5RG6')}
                className="mt-1.5 w-full rounded-xl border-2 border-fuchsia-500/60 bg-slate-950 px-3 py-3 text-center font-mono-num text-2xl font-black tracking-[0.45em] text-white uppercase placeholder:tracking-[0.2em] placeholder:text-slate-600 focus:border-fuchsia-300 focus:outline-none"
                required
              />
              <p className="mt-1 text-center text-[10px] text-slate-400">
                {tr(
                  'Solo funciona con códigos físicos que otra empresa ya haya activado en un servidor. Cada código puede hackearse 1 sola vez.',
                  'Only works with physical codes already activated on a rival server. Each code can only be hacked once.'
                )}
              </p>
            </div>

            {hackError && (
              <div
                data-testid="play-hack-error"
                className="rounded-lg border border-rose-500/60 bg-rose-950/60 px-3 py-2 text-[11px] font-bold text-rose-200"
              >
                ⚠ {hackError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowHackModal(false);
                  setHackCodeInput('');
                  setHackError(null);
                }}
                className="btn-secondary py-2.5 text-xs font-bold"
              >
                {tr('Cancelar', 'Cancel')}
              </button>
              <button
                type="submit"
                data-testid="play-hack-submit"
                disabled={hackSubmitting || !connected || hackCodeInput.trim().length !== 4}
                className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-purple-600 py-2.5 text-xs font-black text-white shadow-lg hover:from-fuchsia-500 hover:to-purple-500 disabled:opacity-45"
              >
                {hackSubmitting
                  ? tr('Hackeando...', 'Hacking...')
                  : hackTargetTile !== null
                    ? tr('👾 Robar Servidor', '👾 Steal Server')
                    : tr('💥 Sabotear Servidor', '💥 Sabotage Server')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SERVER REASSIGNMENT MODAL (0 MC, FREELY ALLOCATE SERVERS ACROSS OWN ACTIVE PRODUCTS) */}
      {reassignFromTile !== null && sessionView.products[reassignFromTile] && (
        (() => {
          const srcProd = sessionView.products[reassignFromTile];
          const destinations = ownActiveProducts.filter(
            (p) =>
              p.tileIndex !== reassignFromTile &&
              p.servers + p.pendingServersNextRound < sessionView.rules.maxServersPerProduct
          );
          return (
            <div
              data-testid="play-server-reassign-modal"
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-md"
            >
              <div className="glass-panel w-full max-w-md rounded-2xl border-2 border-cyan-400/55 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 leading-tight">
                    <div className="font-display text-[11px] font-black uppercase text-cyan-400">
                      {tr('⇄ Reasignar Servidor (0 MC)', '⇄ Reassign Server (0 MC)')}
                    </div>
                    <div className="text-xs font-extrabold text-white truncate">
                      {tr('Origen:', 'Source:')} #{srcProd.tileIndex} {srcProd.name} (🖥{' '}
                      {srcProd.servers + srcProd.pendingServersNextRound}/
                      {sessionView.rules.maxServersPerProduct})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReassignFromTile(null)}
                    className="text-slate-400 hover:text-white text-sm font-bold"
                  >
                    ✕
                  </button>
                </div>

                <p className="text-[11px] text-slate-300">
                  {tr(
                    `Elige a cuál de tus otros productos activos deseas mover este servidor (efectivo desde Ronda ${sessionView.currentRoundId + 1}):`,
                    `Choose which of your other active products to move this server to (effective from Round ${sessionView.currentRoundId + 1}):`
                  )}
                </p>

                {destinations.length > 0 ? (
                  <div className="space-y-1.5">
                    {destinations.map((dest) => {
                      const dTotal = dest.servers + dest.pendingServersNextRound;
                      return (
                        <button
                          key={dest.tileIndex}
                          type="button"
                          data-testid={`play-reassign-target-${dest.tileIndex}`}
                          disabled={reassignSubmitting || !connected}
                          onClick={() => handleReassignServer(reassignFromTile, dest.tileIndex)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2.5 text-left text-xs transition-all hover:border-cyan-400 hover:bg-cyan-950/40 active:scale-[0.99]"
                        >
                          <div className="min-w-0">
                            <div className="font-extrabold text-white truncate">
                              #{dest.tileIndex} {dest.name}
                            </div>
                            <div className="font-mono-num text-[10px] text-slate-400">
                              {tr('Servidores:', 'Servers:')} {dTotal}/{sessionView.rules.maxServersPerProduct} →{' '}
                              <strong className="text-emerald-300">
                                {dTotal + 1}/{sessionView.rules.maxServersPerProduct}
                              </strong>
                            </div>
                          </div>
                          <span className="rounded-lg bg-cyan-500/20 px-2 py-1 text-[10px] font-black text-cyan-300 shrink-0">
                            {tr('Mover aquí →', 'Move here →')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-center text-xs text-slate-400">
                    {tr(
                      'Todos tus demás productos activos ya alcanzaron el límite de servidores.',
                      'All your other active products have already reached the server limit.'
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setReassignFromTile(null)}
                  className="btn-secondary w-full py-2 text-xs font-bold"
                >
                  {tr('Cancelar', 'Cancel')}
                </button>
              </div>
            </div>
          );
        })()
      )}

      {/* PROMINENT LOAN REJECTION ALERT MODAL (IMMEDIATE NOTIFICATION TO REQUESTING COMPANY) */}
      {unseenRejectedLoan && (
        <div
          data-testid="play-loan-rejected-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/92 p-3 backdrop-blur-md"
        >
          <div className="glass-panel w-full max-w-md rounded-2xl border-2 border-rose-500/75 p-4 space-y-3 shadow-2xl shadow-rose-950/50">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/60 bg-rose-500/20 text-xl">
                🚫
              </span>
              <div className="min-w-0 leading-tight">
                <div className="font-display text-xs font-black uppercase text-rose-400">
                  {tr('Alerta de Banca', 'Bank Alert')}
                </div>
                <div className="text-sm font-black text-white">
                  {tr('Préstamo Rechazado', 'Loan Rejected')}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-rose-500/40 bg-rose-950/45 p-3 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-rose-200">{tr('Monto solicitado:', 'Requested amount:')}</span>
                <strong className="font-mono-num text-sm text-white">
                  {tMc(unseenRejectedLoan.principalCents)}
                </strong>
              </div>
              <div className="flex items-center justify-between text-[11px] text-rose-300">
                <span>{tr('Ronda de solicitud:', 'Request round:')}</span>
                <span className="font-mono-num font-bold">
                  {tr(`Ronda ${unseenRejectedLoan.roundRequested}`, `Round ${unseenRejectedLoan.roundRequested}`)}
                </span>
              </div>
              <div className="border-t border-rose-500/30 pt-2 text-[11px] text-rose-100">
                <strong className="text-rose-300">{tr('Motivo de la Banca:', 'Bank Reason:')}</strong>{' '}
                {unseenRejectedLoan.reason ||
                  tr(
                    'La Banca rechazó tu solicitud de crédito en esta ronda.',
                    'The Bank rejected your credit request this round.'
                  )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setDismissedRejectedLoanIds((prev) => [...prev, unseenRejectedLoan.id]);
                  setActiveTab('BANK');
                }}
                className="btn-secondary py-2.5 text-xs font-bold"
              >
                {tr('🏦 Ir a Banca', '🏦 Go to Bank')}
              </button>
              <button
                type="button"
                data-testid="play-loan-rejected-close-btn"
                onClick={() =>
                  setDismissedRejectedLoanIds((prev) => [...prev, unseenRejectedLoan.id])
                }
                className="btn-danger py-2.5 text-xs font-black"
              >
                {tr('Entendido', 'Got it')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CORNER ETHICS CARD MODAL: BANK (#26), GOBIERNO (#39), MARKET (#13) */}
      {activeBankDilemma &&
        (() => {
          const theme = activeBankDilemma.cornerTheme ?? 'BANK';
          const isGainCard = activeBankDilemma.outcomeKind === 'GAIN';
          const cornerMeta =
            theme === 'GOVERNMENT'
              ? {
                  icon: '🏛️',
                  name: tr('Casilla Gobierno', 'Government Tile'),
                  borderCls: 'border-rose-400/65 shadow-rose-950/40',
                  iconCls: 'border-rose-400/50 bg-rose-500/20',
                  titleCls: 'text-rose-300',
                  pillCls: 'border-rose-400/40 bg-rose-950/60 text-rose-200',
                }
              : theme === 'MARKET'
                ? {
                    icon: '📈',
                    name: tr('Casilla Market', 'Market Tile'),
                    borderCls: 'border-purple-400/65 shadow-purple-950/40',
                    iconCls: 'border-purple-400/50 bg-purple-500/20',
                    titleCls: 'text-purple-300',
                    pillCls: 'border-purple-400/40 bg-purple-950/60 text-purple-200',
                  }
                : {
                    icon: '🏦',
                    name: tr('Casilla Bank', 'Bank Tile'),
                    borderCls: 'border-amber-400/60 shadow-amber-950/40',
                    iconCls: 'border-amber-400/50 bg-amber-500/20',
                    titleCls: 'text-amber-300',
                    pillCls: 'border-amber-400/40 bg-amber-950/60 text-amber-300',
                  };
          const resolvedDelta =
            activeBankDilemma.netDeltaCents !== undefined
              ? activeBankDilemma.netDeltaCents
              : -activeBankDilemma.paidAmountCents;

          return (
            <div
              data-testid="play-bank-dilemma-modal"
              data-corner-theme={theme}
              data-outcome-kind={isGainCard ? 'GAIN' : 'PAY'}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/92 p-3 backdrop-blur-md"
            >
              <div
                className={`glass-panel w-full max-w-md rounded-2xl border-2 p-4 space-y-3 shadow-2xl ${cornerMeta.borderCls}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-lg ${cornerMeta.iconCls}`}
                    >
                      {cornerMeta.icon}
                    </span>
                    <div className="min-w-0 leading-tight">
                      <div className={`font-display text-[11px] font-black uppercase ${cornerMeta.titleCls}`}>
                        {cornerMeta.name} • #{activeBankDilemma.tileIndex} •{' '}
                        {isGainCard ? tr('OPORTUNIDAD', 'OPPORTUNITY') : tr('OBLIGACIÓN', 'OBLIGATION')}
                      </div>
                      <div className="text-xs font-extrabold text-white truncate">
                        {activeBankDilemma.invoiceTitle}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`rounded-lg border px-2 py-1 font-mono-num text-[11px] font-black shrink-0 ${cornerMeta.pillCls}`}
                  >
                    {isGainCard ? '+' : '-'}
                    {tMc(activeBankDilemma.reasonableAmountCents)}
                  </span>
                </div>

                <div className="rounded-xl border border-slate-700/80 bg-slate-900/95 p-3 text-xs leading-relaxed text-slate-100">
                  {activeBankDilemma.prompt}
                </div>

                {activeBankDilemma.status === 'PENDING' ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      data-testid="play-bank-dilemma-ethical"
                      disabled={bankDilemmaSubmitting || !connected || !isCaptain}
                      onClick={() => handleBankDilemmaDecision('PAY_ETHICAL')}
                      className="w-full rounded-xl border-2 border-emerald-400/60 bg-gradient-to-br from-emerald-950/90 to-slate-950 p-3 text-left transition-all hover:border-emerald-300 active:scale-[0.99] disabled:opacity-50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 font-display text-[9px] font-black uppercase text-emerald-300">
                          {tr('✓ Opción Ética (Segura)', '✓ Ethical Option (Safe)')}
                        </span>
                        <span className="font-mono-num text-xs font-black text-emerald-300">
                          {isGainCard
                            ? `+${tMc(activeBankDilemma.reasonableAmountCents)}`
                            : `-${tMc(activeBankDilemma.reasonableAmountCents)}`}
                        </span>
                      </div>
                      <div className="mt-1.5 text-xs font-extrabold text-white">
                        {activeBankDilemma.ethicalOptionLabel}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-300">
                        {isGainCard
                          ? tr(
                              'Ganancia transparente y asegurada sin riesgo de recortes ni sanciones.',
                              'Transparent, guaranteed gain with zero risk of cuts or penalties.'
                            )
                          : tr(
                              'Cumplimiento justo acorde a la economía actual, sin riesgo de recargos.',
                              'Fair compliance aligned with the current economy, with no risk of surcharges.'
                            )}
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="play-bank-dilemma-unethical"
                      disabled={bankDilemmaSubmitting || !connected || !isCaptain}
                      onClick={() => handleBankDilemmaDecision('EVADE_UNETHICAL')}
                      className="w-full rounded-xl border-2 border-rose-500/50 bg-gradient-to-br from-rose-950/60 via-slate-900/90 to-slate-950 p-3 text-left transition-all hover:border-amber-400 active:scale-[0.99] disabled:opacity-50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-rose-500/25 px-1.5 py-0.5 font-display text-[9px] font-black uppercase text-rose-300">
                          {tr('🕶 Opción No Ética (Riesgo)', '🕶 Unethical Option (Risky)')}
                        </span>
                        <span className="font-mono-num text-xs font-black text-amber-300">
                          {isGainCard && activeBankDilemma.unethicalGainCents
                            ? tr(
                                `+${tMc(activeBankDilemma.unethicalGainCents)} (Riesgo)`,
                                `+${tMc(activeBankDilemma.unethicalGainCents)} (Risk)`
                              )
                            : tr('0 MC (Riesgo)', '0 MC (Risk)')}
                        </span>
                      </div>
                      <div className="mt-1.5 text-xs font-extrabold text-white">
                        {activeBankDilemma.unethicalOptionLabel}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-300">
                        {isGainCard
                          ? tr(
                              'Puedes ganar más si pasa desapercibida, pero si sale mal tu ganancia se reducirá drásticamente.',
                              'You can earn more if undetected, but if it backfires your gain drops drastically.'
                            )
                          : tr(
                              'No pagas nada (0 MC) si pasa desapercibida, pero si sale mal aumentará el monto a pagar.',
                              'Pay nothing (0 MC) if undetected, but if it backfires the amount owed increases.'
                            )}
                      </div>
                    </button>

                    {isSpectator && (
                      <button
                        type="button"
                        data-testid="play-bank-dilemma-spectator-close"
                        onClick={() => setDismissedSpectatorDilemmaId(activeBankDilemma.id)}
                        className="btn-secondary w-full py-2 text-xs font-bold"
                      >
                        {tr(
                          '👁 Cerrar vista previa (decide el operador)',
                          '👁 Close preview (operator decides)'
                        )}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div
                      data-testid="play-bank-dilemma-result"
                      data-dilemma-status={activeBankDilemma.status}
                      className={`rounded-xl border-2 p-3 text-center ${
                        activeBankDilemma.status === 'PAID_ETHICAL'
                          ? 'border-emerald-400 bg-emerald-950/60 text-emerald-200'
                          : activeBankDilemma.status === 'EVADED_CAUGHT'
                            ? 'border-rose-500 bg-rose-950/70 text-rose-200'
                            : 'border-amber-400/70 bg-amber-950/45 text-amber-200'
                      }`}
                    >
                      <div className="font-display text-sm font-black">
                        {isGainCard
                          ? activeBankDilemma.status === 'PAID_ETHICAL'
                            ? tr('✅ GANANCIA ÉTICA ACREDITADA', '✅ ETHICAL GAIN CREDITED')
                            : activeBankDilemma.status === 'EVADED_CAUGHT'
                              ? tr('🚨 ¡SALIÓ MAL! GANANCIA REDUCIDA', '🚨 BACKFIRED! REDUCED GAIN')
                              : tr('🕶 GANANCIA MAYOR OBTENIDA', '🕶 HIGHER GAIN EARNED')
                          : activeBankDilemma.status === 'PAID_ETHICAL'
                            ? tr('✅ PAGO ÉTICO REGISTRADO', '✅ ETHICAL PAYMENT RECORDED')
                            : activeBankDilemma.status === 'EVADED_CAUGHT'
                              ? tr('🚨 ¡SALIÓ MAL! AUMENTO EN EL PAGO', '🚨 BACKFIRED! INCREASED PAYMENT')
                              : tr('🕶 PAGO EVADIDO SIN CONSECUENCIAS', '🕶 PAYMENT EVADED UNDETECTED')}
                      </div>
                      <div className="mt-1 text-xs font-semibold">
                        {isEn && activeBankDilemma.outcomeMessageEn
                          ? activeBankDilemma.outcomeMessageEn
                          : activeBankDilemma.outcomeMessage}
                      </div>
                      <div className="mt-1.5 font-mono-num text-xs font-black">
                        {resolvedDelta > 0
                          ? tr(
                              `Ingreso acreditado: +${tMc(resolvedDelta)}`,
                              `Income credited: +${tMc(resolvedDelta)}`
                            )
                          : resolvedDelta < 0
                            ? tr(
                                `Desembolso registrado: -${tMc(Math.abs(resolvedDelta))}`,
                                `Payment recorded: -${tMc(Math.abs(resolvedDelta))}`
                              )
                            : tr('Movimiento registrado: 0 MC', 'Transaction recorded: 0 MC')}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="play-bank-dilemma-close-btn"
                      onClick={() => setResolvedBankDilemma(null)}
                      className="btn-primary w-full py-2.5 text-xs font-black"
                    >
                      {tr('Continuar', 'Continue')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

      {/* MANDATORY POLICE FINE NOTIFICATION MODAL */}
      {unseenPoliceFine && (
        <div
          data-testid="play-police-fine-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/92 p-3 backdrop-blur-md"
        >
          <div className="glass-panel w-full max-w-md rounded-2xl border-2 border-blue-400 p-4 space-y-3 shadow-2xl shadow-blue-950/60">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-400 bg-gradient-to-br from-blue-600/40 to-rose-600/40 text-xl">
                🚔
              </span>
              <div className="min-w-0 leading-tight">
                <div className="font-display text-[11px] font-black uppercase text-rose-300">
                  {tr('¡DETECTADO POR LA POLICÍA!', 'DETECTED BY POLICE!')}
                </div>
                <div className="text-sm font-black text-white truncate">
                  {tr('Multa Obligatoria Aplicada', 'Mandatory Fine Applied')}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-rose-500/50 bg-rose-950/45 p-3 text-center">
              <div className="text-[10px] font-bold uppercase text-rose-200">
                {tr('Monto de la Multa Obligatoria', 'Mandatory Fine Amount')}
              </div>
              <div className="mt-0.5 font-mono-num text-2xl font-black text-rose-300">
                -{tMc(unseenPoliceFine.finedAmountCents ?? 0)}
              </div>
              <div className="mt-1 font-mono-num text-[10px] text-slate-200">
                {tr('Descontado en efectivo:', 'Deducted from cash:')}{' '}
                {tMc(unseenPoliceFine.paidCashCents)}
                {unseenPoliceFine.unpaidReceivableCents > 0 && (
                  <span className="text-amber-300 font-bold">
                    {' '}
                    • {tr('Saldo en Mora:', 'Overdue Balance:')}{' '}
                    {tMc(unseenPoliceFine.unpaidReceivableCents)}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-700 bg-slate-900/95 p-3 text-xs space-y-1">
              <div className="font-extrabold text-blue-300">
                {isEn && unseenPoliceFine.titleEn ? unseenPoliceFine.titleEn : unseenPoliceFine.title}
              </div>
              <div className="text-slate-200 leading-relaxed">
                {isEn && unseenPoliceFine.detailEn
                  ? unseenPoliceFine.detailEn
                  : unseenPoliceFine.detail}
              </div>
              {unseenPoliceFine.fineReason && (
                <div className="mt-1 border-t border-slate-800 pt-1 text-[11px] text-amber-200">
                  <strong>{tr('Motivo Policial:', 'Police Reason:')}</strong>{' '}
                  {unseenPoliceFine.fineReason}
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="play-police-fine-ack-btn"
              onClick={() =>
                setDismissedPoliceFineIds((prev) => [...prev, unseenPoliceFine.id])
              }
              className="btn-primary w-full py-2.5 text-xs font-black"
            >
              {tr('Entendido (Multa Registrada)', 'Understood (Fine Recorded)')}
            </button>
          </div>
        </div>
      )}

      {/* 1-Page Participant Rules Modal */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="glass-panel max-w-md rounded-2xl p-5 text-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-black text-cyan-400">
                {tr(
                  'GUÍA RÁPIDA — MERITUM MARKET CONQUERORS',
                  'QUICK GUIDE — MERITUM MARKET CONQUERORS'
                )}
              </h3>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <ul className="list-disc pl-4 space-y-1.5 text-slate-300">
              {isEn ? (
                <>
                  <li>
                    <strong>Own Tile Acquisition (0 MC + 3-Char Code):</strong> When landing on one
                    of your corporation&apos;s{' '}
                    {Math.max(1, Math.floor((sessionView.tiles.length - 4) / COMPANY_IDS.length))}{' '}
                    products during <code>INVEST</code>, answer its multiple-choice question and
                    enter a <strong>3-character physical code</strong> (uppercase letters &amp;
                    numbers) to activate it at no cost. After{' '}
                    <strong>{PRODUCT_PITY_ROLL_THRESHOLD} consecutive rolls</strong> without landing
                    on any available own product, you unlock picking 1 available product until all 4
                    are active.
                  </li>
                  <li>
                    <strong>25% Share Blocks:</strong> Each active product issues 4 indivisible 25%
                    blocks. You can trade rival blocks; rent is distributed according to the
                    start-of-round snapshot.
                  </li>
                  <li>
                    <strong>Servers (1 quota per active product • Reassignable):</strong> Each
                    active own product unlocks buying 1 server (
                    {tMc(sessionView.rules.serverPriceCents)} +{' '}
                    <strong>4-character physical code</strong>), freely assignable or movable across
                    your active products (up to {sessionView.rules.maxServersPerProduct} on the same
                    product, <code>+50%</code> base rent each).
                  </li>
                  <li>
                    <strong>Next-Round Effective Timing:</strong> Every product activation, server
                    purchase, or 25% block trade executed during <code>INVEST</code> takes effect in
                    the <strong>next round&apos;s</strong> snapshot.
                  </li>
                  <li>
                    <strong>Corner Tiles (Bank / Government / Market):</strong> Landing on a corner
                    presents a corporate dilemma scaled to the current economy — choose between the
                    ethical option or taking a risky shortcut subject to audit or Police detection.
                  </li>
                  <li>
                    <strong>Team Control:</strong> The <strong>first person</strong> joining each
                    company becomes the controlling Operator; any additional teammates join as{' '}
                    <strong>Spectators (read-only)</strong> and can follow every tab and the live
                    board without interacting.
                  </li>
                  <li>
                    <strong>Victory:</strong> The corporation with the highest Net Worth at the
                    close of the final round wins.
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <strong>Adquisición de Casilla Propia (0 MC + Código 3 cifras):</strong> Al caer
                    en uno de los{' '}
                    {Math.max(1, Math.floor((sessionView.tiles.length - 4) / COMPANY_IDS.length))}{' '}
                    productos de tu propia corporación en fase <code>INVEST</code>, respondes su
                    pregunta de opción múltiple e ingresas un{' '}
                    <strong>código físico de 3 caracteres</strong> (letras mayúsculas y números)
                    para activarlo sin costo. Además, tras{' '}
                    <strong>{PRODUCT_PITY_ROLL_THRESHOLD} tiradas seguidas</strong> sin caer en
                    ningún producto propio disponible, se habilita elegir 1 de los disponibles hasta
                    completar los 4.
                  </li>
                  <li>
                    <strong>Bloques del 25%:</strong> Cada producto activo emite 4 bloques
                    indivisibles del 25%. Puedes negociar bloques de otras empresas; la renta se
                    reparte según el snapshot de inicio de ronda.
                  </li>
                  <li>
                    <strong>Servidores (1 cupo por producto activo • Reasignables):</strong> Cada
                    producto propio activo habilita comprar 1 servidor (
                    {tMc(sessionView.rules.serverPriceCents)} +{' '}
                    <strong>código físico de 4 caracteres</strong>), pero puedes asignarlos o
                    moverlos libremente entre tus productos activos (hasta{' '}
                    {sessionView.rules.maxServersPerProduct} en un mismo producto, <code>+50%</code>{' '}
                    de renta base cada uno).
                  </li>
                  <li>
                    <strong>Efecto en Siguiente Ronda:</strong> Toda compra de producto, servidor o
                    bloque del 25% realizada en <code>INVEST</code> entra en vigor en el snapshot de
                    la <strong>siguiente ronda</strong>.
                  </li>
                  <li>
                    <strong>Esquina Bank (#26):</strong> Al caer en <code>Bank</code>, recibes una
                    factura corporativa ajustada a la economía actual y eliges entre pagarla
                    éticamente o intentar ocultarla asumiendo riesgo de auditoría bancaria.
                  </li>
                  <li>
                    <strong>Control por Equipo:</strong> La <strong>primera persona</strong> que
                    ingresa a cada empresa es el Operador con control total; los demás integrantes
                    que se unan al mismo equipo entran como{' '}
                    <strong>Espectadores (solo lectura)</strong> y pueden ver todos los apartados y
                    la mesa en vivo sin interactuar.
                  </li>
                  <li>
                    <strong>Victoria:</strong> Gana la corporación con mayor Patrimonio Neto al
                    cierre de la última ronda.
                  </li>
                </>
              )}
            </ul>
            <button
              type="button"
              onClick={() => setShowRulesModal(false)}
              className="btn-primary w-full py-2"
            >
              {tr('Entendido', 'Got it')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
