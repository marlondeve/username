import { describe, expect, it } from 'vitest';
import {
  BOARD_TILES_V2_52,
  COMPANIES,
  COMPANY_IDS,
  DEFAULT_RULE_CONFIG,
  GAME_DURATION_SECONDS,
  PRODUCT_ACTIVATION_CODES_48,
  SERVER_ACCESS_CODES_192,
  formatGameCountdown,
  toCents,
} from '@meritum/protocol';
import {
  BANK_EVASION_DETECTION_PROBABILITY,
  BANK_INVOICE_SCENARIOS,
  GOVERNMENT_DILEMMA_SCENARIOS,
  MARKET_DILEMMA_SCENARIOS,
  SERVER_QUIZ_BANK,
  SERVER_QUIZ_BANK_EN,
  activateWonProductWithCode,
  archivePoliceAlert,
  buildRoleSessionView,
  calculateEffectiveRentCents,
  calculateRanking,
  calculateReasonableBankInvoiceCents,
  closeCurrentRound,
  createGameSession,
  createShareOffer,
  decideBankLoan,
  getTeamServerAllowanceStats,
  hackRivalServer,
  issueDirectPoliceFine,
  issuePoliceFine,
  joinTeamParticipant,
  kickParticipant,
  openInvestPhase,
  pauseSession,
  purchaseOwnProduct,
  reassignTeamServer,
  recoverHackedServer,
  repayBankLoan,
  requestBankLoan,
  requestServerUpgrade,
  resolveBankInvoiceDilemma,
  resolveMoveAndSettle,
  respondToShareOffer,
  resumeSession,
  setDisplayMode,
  settleOpenReceivable,
  startNextRound,
  startProductQuizChallenge,
  submitProductQuizAnswer,
  submitTeamRoll,
  updateProductCatalogItem,
  updateSessionRules,
  verifySessionInvariants,
} from './index.js';

describe('Meritum Market Conquerors — Mandatory Engine Test Suite (12 Teams, 52 Tiles + v1_28 Compatibility)', () => {
  it('1. Two simultaneous dice rolls from different teams produce valid independent rolls in the same round', () => {
    const session = createGameSession();
    expect(COMPANY_IDS.length).toBe(12);
    expect(session.tiles.length).toBe(52);
    expect(session.boardVersion).toBe('v2_52');
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });

    const rOai = submitTeamRoll(session, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'roll_oai',
      rng: () => [2, 3],
    });
    const rTsla = submitTeamRoll(session, 'TESLA', {
      role: 'TEAM',
      actorId: 'TESLA',
      requestId: 'roll_tsla',
      rng: () => [4, 5],
    });

    expect(rOai.ok).toBe(true);
    expect(rTsla.ok).toBe(true);
    expect(rOai.data?.total).toBe(5);
    expect(rTsla.data?.total).toBe(9);
    expect(session.rounds[1].rolls.OPENAI?.toPosition).toBe(5);
    expect(session.rounds[1].rolls.TESLA?.toPosition).toBe(9);
  });

  it('2. Repeating a dice roll request returns ALREADY_ROLLED with original roll and never rolls twice', () => {
    const session = createGameSession();
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });

    const first = submitTeamRoll(session, 'NVIDIA', {
      role: 'TEAM',
      actorId: 'NVIDIA',
      requestId: 'roll_1',
      rng: () => [1, 2],
    });
    const second = submitTeamRoll(session, 'NVIDIA', {
      role: 'TEAM',
      actorId: 'NVIDIA',
      requestId: 'roll_2',
      rng: () => [6, 6],
    });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
    expect(second.code).toBe('ALREADY_ROLLED');
    expect(second.data?.total).toBe(3);
    expect(session.rounds[1].rolls.NVIDIA?.total).toBe(3);
  });

  it('3. Teams that do not press roll are auto-rolled when deadline expires', () => {
    const session = createGameSession();
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });

    submitTeamRoll(session, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'roll_oai',
      rng: () => [1, 1],
    });

    const settled = resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'deadline_expire',
      rng: () => [2, 2],
    });

    expect(settled.ok).toBe(true);
    expect(session.rounds[1].rolls.OPENAI?.autoRolled).toBe(false);
    for (const cid of COMPANY_IDS) {
      if (cid !== 'OPENAI') {
        expect(session.rounds[1].rolls[cid]?.autoRolled).toBe(true);
      }
    }
  });

  it('4. Passing START 50 -> 3 with roll 5 on 52-tile board credits +200 MC once (and initial 0 does not)', () => {
    const session = createGameSession({
      rules: { enableInnovationDeck: false },
    });
    session.teams.OPENAI.position = 50;
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });

    const initialCash = session.teams.OPENAI.cashCents;
    submitTeamRoll(session, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'roll_oai',
      rng: () => [2, 3],
    });

    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'settle',
      rng: () => [1, 1],
    });

    expect(session.teams.OPENAI.position).toBe(3);
    expect(session.rounds[1].rolls.OPENAI?.crossedStart).toBe(true);
    expect(session.rounds[1].rolls.OPENAI?.trajectory).toEqual([51, 0, 1, 2, 3]);
    expect(session.teams.OPENAI.cashCents).toBe(initialCash + toCents(200));
    expect(session.rounds[1].rolls.NVIDIA?.crossedStart).toBe(false);
    expect(session.teams.NVIDIA.cashCents).toBe(toCents(1000));
  });

  it('5. Landing on rival deactivated property charges no rent and denies purchase', () => {
    const session = createGameSession();
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });

    submitTeamRoll(session, 'TESLA', {
      role: 'TEAM',
      actorId: 'TESLA',
      requestId: 'roll_tsla',
      rng: () => [1, 1], // lands on tile 2 (OpenAI API, inactive)
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'settle',
      rng: () => [1, 1],
    });
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'inv' });

    expect(session.teams.TESLA.cashCents).toBe(toCents(1000));

    const buyAttempt = purchaseOwnProduct(
      session,
      { companyId: 'TESLA', tileIndex: 2 },
      { role: 'TEAM', actorId: 'TESLA', requestId: 'buy_oai_api' }
    );
    expect(buyAttempt.ok).toBe(false);
    expect(buyAttempt.code).toBe('NOT_OWN_PRODUCT');
  });

  it('6. Landing on own unactivated property allows purchase only in INVEST phase', () => {
    const session = createGameSession();
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });

    submitTeamRoll(session, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'roll_oai',
      rng: () => [1, 1], // lands on tile 2 (OpenAI API, price 300 MC)
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'settle',
      rng: () => [1, 1],
    });

    const earlyBuy = purchaseOwnProduct(
      session,
      { companyId: 'OPENAI', tileIndex: 2 },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'buy_early' }
    );
    expect(earlyBuy.ok).toBe(false);
    expect(earlyBuy.code).toBe('INVALID_PHASE');

    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'inv' });
    const remoteBuy = purchaseOwnProduct(
      session,
      { companyId: 'OPENAI', tileIndex: 43 }, // ChatGPT (own product on Side 4, not landed)
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'buy_remote' }
    );
    expect(remoteBuy.ok).toBe(false);
    expect(remoteBuy.code).toBe('MUST_LAND_ON_TILE');

    const validBuy = purchaseOwnProduct(
      session,
      { companyId: 'OPENAI', tileIndex: 2 },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'buy_valid' }
    );
    expect(validBuy.ok).toBe(true);
    expect(session.products[2].active).toBe(true);
    expect(session.products[2].blocks.length).toBe(4);
    expect(session.teams.OPENAI.cashCents).toBe(toCents(700));
  });

  it('7. Two rivals landing on the same active tile pay two independent charges on the same snapshot', () => {
    const session = createGameSession();
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });
    submitTeamRoll(session, 'NVIDIA', {
      role: 'TEAM',
      actorId: 'NVIDIA',
      requestId: 'r1_nvda',
      rng: () => [1, 2], // tile 3 (CUDA, price 200 MC, rent 50 MC)
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'r1_settle',
      rng: () => [1, 1],
    });
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'r1_inv' });
    purchaseOwnProduct(
      session,
      { companyId: 'NVIDIA', tileIndex: 3 },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'r1_buy' }
    );
    closeCurrentRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'r1_close' });

    for (const cid of COMPANY_IDS) {
      session.teams[cid].position = 8; // auto-roll [1,2]=3 lands on #11 (inactive)
    }
    session.teams.OPENAI.position = 0;
    session.teams.TESLA.position = 0;
    const nvdaCashBefore = session.teams.NVIDIA.cashCents;
    const oaiCashBefore = session.teams.OPENAI.cashCents;
    const tslaCashBefore = session.teams.TESLA.cashCents;

    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r2' });
    submitTeamRoll(session, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'r2_oai',
      rng: () => [1, 2], // lands on tile 3 (CUDA)
    });
    submitTeamRoll(session, 'TESLA', {
      role: 'TEAM',
      actorId: 'TESLA',
      requestId: 'r2_tsla',
      rng: () => [1, 2], // lands on tile 3 (CUDA)
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'r2_settle',
      rng: () => [1, 2],
    });

    expect(session.teams.OPENAI.cashCents).toBe(oaiCashBefore - toCents(50));
    expect(session.teams.TESLA.cashCents).toBe(tslaCashBefore - toCents(50));
    expect(session.teams.NVIDIA.cashCents).toBe(nvdaCashBefore + toCents(100));
  });

  it('8, 9, 10, 11. Server & share acquired in INVEST take effect next round; rent=80 with 2 servers=160 split 75/25 -> 120/40; 3 servers=200', () => {
    expect(calculateEffectiveRentCents(toCents(80), 2)).toBe(toCents(160));
    expect(calculateEffectiveRentCents(toCents(80), 3)).toBe(toCents(200));

    const session = createGameSession();
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });
    submitTeamRoll(session, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'r1_oai',
      rng: () => [1, 1], // tile 2 (OpenAI API, baseRent 80 MC)
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'r1_settle',
      rng: () => [1, 1],
    });
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'r1_inv' });

    purchaseOwnProduct(
      session,
      { companyId: 'OPENAI', tileIndex: 2 },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'buy_api' }
    );
    // Activate a 2nd OpenAI product so OpenAI unlocks 2 server slots and stacks both onto #2
    const oaiSecondTile = COMPANIES.OPENAI.tileIndices[1];
    session.teams.OPENAI.position = oaiSecondTile;
    purchaseOwnProduct(
      session,
      { companyId: 'OPENAI', tileIndex: oaiSecondTile },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'buy_oai_2nd' }
    );
    session.teams.OPENAI.position = 2;
    requestServerUpgrade(
      session,
      { companyId: 'OPENAI', tileIndex: 2, code: SERVER_ACCESS_CODES_192[0] },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'srv1' }
    );
    requestServerUpgrade(
      session,
      { companyId: 'OPENAI', tileIndex: 2, code: SERVER_ACCESS_CODES_192[1] },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'srv2' }
    );
    const offer = createShareOffer(
      session,
      {
        buyerCompanyId: 'STRIPE',
        sellerCompanyId: 'OPENAI',
        tileIndex: 2,
        priceCents: toCents(90),
      },
      { role: 'TEAM', actorId: 'STRIPE', requestId: 'off1' }
    );
    expect(offer.ok).toBe(true);
    const accepted = respondToShareOffer(
      session,
      {
        offerId: offer.data!.id,
        actorCompanyId: 'OPENAI',
        decision: 'ACCEPT',
      },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'acc1' }
    );
    expect(accepted.ok).toBe(true);
    expect(session.rounds[1].settlementTransfers.length).toBe(0);

    closeCurrentRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'r1_close' });

    for (const cid of COMPANY_IDS) {
      session.teams[cid].position = 8; // auto-roll [1,1]=2 -> #10 (inactive)
    }
    session.teams.NVIDIA.position = 0;
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r2' });

    expect(session.rounds[2].snapshot.products[2].effectiveRentCents).toBe(toCents(160));
    const oaiBeforeR2 = session.teams.OPENAI.cashCents;
    const strpBeforeR2 = session.teams.STRIPE.cashCents;
    const nvdaBeforeR2 = session.teams.NVIDIA.cashCents;

    submitTeamRoll(session, 'NVIDIA', {
      role: 'TEAM',
      actorId: 'NVIDIA',
      requestId: 'r2_nvda',
      rng: () => [1, 1], // lands on tile 2
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'r2_settle',
      rng: () => [1, 1],
    });

    expect(session.teams.NVIDIA.cashCents).toBe(nvdaBeforeR2 - toCents(160));
    expect(session.teams.OPENAI.cashCents).toBe(oaiBeforeR2 + toCents(120));
    expect(session.teams.STRIPE.cashCents).toBe(strpBeforeR2 + toCents(40));
  });

  it('12, 13, 14, 17. Rejects 4th server & 5th block, prevents double block acceptance & double spend, preserves founder control at 0% shares', () => {
    const session = createGameSession();
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });
    submitTeamRoll(session, 'AWS', {
      role: 'TEAM',
      actorId: 'AWS',
      requestId: 'r1_aws',
      rng: () => [5, 5], // tile 10 (EC2 Cloud, price 200 MC)
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'r1_settle',
      rng: () => [1, 1],
    });
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'r1_inv' });
    purchaseOwnProduct(
      session,
      { companyId: 'AWS', tileIndex: 10 },
      { role: 'TEAM', actorId: 'AWS', requestId: 'buy_ec2' }
    );

    const initialBuyers = ['OPENAI', 'TESLA', 'SPACEX'] as const;
    for (let i = 0; i < initialBuyers.length; i++) {
      const buyerCid = initialBuyers[i];
      const o = createShareOffer(
        session,
        {
          buyerCompanyId: buyerCid,
          sellerCompanyId: 'AWS',
          tileIndex: 10,
          priceCents: toCents(50),
        },
        { role: 'TEAM', actorId: buyerCid, requestId: `o_${buyerCid}_${i}` }
      );
      expect(o.ok).toBe(true);
      respondToShareOffer(
        session,
        { offerId: o.data!.id, actorCompanyId: 'AWS', decision: 'ACCEPT' },
        { role: 'TEAM', actorId: 'AWS', requestId: `a_${buyerCid}_${i}` }
      );
    }

    const comp1 = createShareOffer(
      session,
      {
        buyerCompanyId: 'NVIDIA',
        sellerCompanyId: 'AWS',
        tileIndex: 10,
        priceCents: toCents(50),
      },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'comp1' }
    );
    const comp2 = createShareOffer(
      session,
      {
        buyerCompanyId: 'STRIPE',
        sellerCompanyId: 'AWS',
        tileIndex: 10,
        priceCents: toCents(60),
      },
      { role: 'TEAM', actorId: 'STRIPE', requestId: 'comp2' }
    );

    const accComp1 = respondToShareOffer(
      session,
      { offerId: comp1.data!.id, actorCompanyId: 'AWS', decision: 'ACCEPT' },
      { role: 'TEAM', actorId: 'AWS', requestId: 'acc_comp1' }
    );
    const accComp2 = respondToShareOffer(
      session,
      { offerId: comp2.data!.id, actorCompanyId: 'AWS', decision: 'ACCEPT' },
      { role: 'TEAM', actorId: 'AWS', requestId: 'acc_comp2' }
    );

    expect(accComp1.ok).toBe(true);
    expect(accComp2.ok).toBe(false);

    const fifthBlock = createShareOffer(
      session,
      {
        buyerCompanyId: 'BYD',
        sellerCompanyId: 'AWS',
        tileIndex: 10,
        priceCents: toCents(50),
      },
      { role: 'TEAM', actorId: 'BYD', requestId: 'fifth' }
    );
    expect(fifthBlock.ok).toBe(false);
    expect(fifthBlock.code).toBe('SELLER_HAS_NO_BLOCKS');

    // Activate AWS's remaining 3 own products via trivia + 3-char physical code (0 MC) so AWS unlocks 4 server slots
    // and can stack all 4 servers onto #10 (up to maxServersPerProduct = 4)
    const extraAwsTiles = COMPANIES.AWS.tileIndices.filter((t) => t !== 10);
    for (let i = 0; i < extraAwsTiles.length; i++) {
      const extraAwsTile = extraAwsTiles[i];
      session.teams.AWS.position = extraAwsTile;
      const qStart = startProductQuizChallenge(
        session,
        { companyId: 'AWS', tileIndex: extraAwsTile },
        { role: 'TEAM', actorId: 'AWS', requestId: `aws_q_s_${extraAwsTile}` }
      );
      const qInt = session.serverQuizChallenges.find((c) => c.id === qStart.data!.id)!;
      const qAns = submitProductQuizAnswer(
        session,
        {
          companyId: 'AWS',
          challengeId: qInt.id,
          selectedOptionIndex: qInt.correctOptionIndex,
        },
        { role: 'TEAM', actorId: 'AWS', requestId: `aws_q_a_${extraAwsTile}` }
      );
      expect(qAns.ok).toBe(true);
      expect(qAns.data?.challenge.status).toBe('WON_AWAITING_CODE');
      const qAct = activateWonProductWithCode(
        session,
        {
          companyId: 'AWS',
          challengeId: qInt.id,
          code: PRODUCT_ACTIVATION_CODES_48[i],
        },
        { role: 'TEAM', actorId: 'AWS', requestId: `aws_q_c_${extraAwsTile}` }
      );
      expect(qAct.ok).toBe(true);
      expect(session.products[extraAwsTile].active).toBe(true);
    }

    for (let s = 1; s <= 4; s++) {
      const srv = requestServerUpgrade(
        session,
        { companyId: 'AWS', tileIndex: 10, code: SERVER_ACCESS_CODES_192[s] },
        { role: 'TEAM', actorId: 'AWS', requestId: `srv_${s}` }
      );
      expect(srv.ok).toBe(true);
      expect(srv.data?.warningZeroFounderShares).toBe(true);
    }

    const fifthSrv = requestServerUpgrade(
      session,
      { companyId: 'AWS', tileIndex: 10, code: SERVER_ACCESS_CODES_192[10] },
      { role: 'TEAM', actorId: 'AWS', requestId: 'srv_5' }
    );
    expect(fifthSrv.ok).toBe(false);
    expect(fifthSrv.code).toBe('MAX_SERVERS_REACHED');
  });

  it('15, 16. Loans, lack of liquidity (insolvency/mora), receivable creation, and voluntary purchase blocking', () => {
    const lowCapSession = createGameSession({
      rules: { initialTeamCapitalCents: toCents(50), enableInnovationDeck: false },
    });
    lowCapSession.teams.STRIPE.position = 24; // +2 -> tile 26 (Bank corner PAY invoice -> triggers insolvency on ethical pay / double penalty)
    startNextRound(lowCapSession, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });

    submitTeamRoll(lowCapSession, 'STRIPE', {
      role: 'TEAM',
      actorId: 'STRIPE',
      requestId: 'roll_strp',
      rng: () => [1, 1],
    });
    resolveMoveAndSettle(lowCapSession, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'settle',
      rng: () => [1, 1],
    });

    const stripeDilemma = lowCapSession.bankInvoiceDilemmas.find(
      (d) => d.companyId === 'STRIPE' && d.status === 'PENDING'
    )!;
    expect(stripeDilemma).toBeDefined();
    // Resolve with ethical pay (80 MC min > 50 MC cash -> 30 MC unpaid receivable -> inDefault = true)
    const payRes = resolveBankInvoiceDilemma(
      lowCapSession,
      { companyId: 'STRIPE', dilemmaId: stripeDilemma.id, decision: 'PAY_ETHICAL' },
      { role: 'TEAM', actorId: 'STRIPE', requestId: 'pay_bank_insolv' }
    );
    expect(payRes.ok).toBe(true);

    expect(lowCapSession.teams.STRIPE.cashCents).toBe(0);
    expect(lowCapSession.teams.STRIPE.inDefault).toBe(true);
    expect(lowCapSession.receivables.length).toBe(1);
    const expectedDebt = stripeDilemma.reasonableAmountCents - toCents(50);
    expect(lowCapSession.receivables[0].remainingAmountCents).toBe(expectedDebt);

    openInvestPhase(lowCapSession, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'inv' });

    const loanReq = requestBankLoan(
      lowCapSession,
      { companyId: 'STRIPE', principalCents: toCents(200) },
      { role: 'TEAM', actorId: 'STRIPE', requestId: 'ln_req' }
    );
    expect(loanReq.ok).toBe(true);
    expect(loanReq.data?.feeCents).toBe(toCents(20));
    expect(loanReq.data?.totalDueCents).toBe(toCents(220));

    const loanApprove = decideBankLoan(
      lowCapSession,
      { loanId: loanReq.data!.id, decision: 'APPROVE' },
      { role: 'BANK', actorId: 'BANK', requestId: 'ln_app' }
    );
    expect(loanApprove.ok).toBe(true);
    expect(lowCapSession.teams.STRIPE.cashCents).toBe(toCents(200));

    const settleRec = settleOpenReceivable(
      lowCapSession,
      { companyId: 'STRIPE', receivableId: lowCapSession.receivables[0].id },
      { role: 'TEAM', actorId: 'STRIPE', requestId: 'pay_rec' }
    );
    expect(settleRec.ok).toBe(true);
    expect(lowCapSession.teams.STRIPE.inDefault).toBe(false);
    expect(lowCapSession.teams.STRIPE.cashCents).toBe(toCents(200) - expectedDebt);

    const repay = repayBankLoan(
      lowCapSession,
      { companyId: 'STRIPE', loanId: loanReq.data!.id, amountCents: toCents(50) },
      { role: 'TEAM', actorId: 'STRIPE', requestId: 'repay_50' }
    );
    expect(repay.ok).toBe(true);
    expect(repay.data?.remainingDueCents).toBe(toCents(170));
    verifySessionInvariants(lowCapSession);
  });

  it('18, 19, 20, 21, 22, 23. Idempotent settlement replay, no double counting in ranking, display mode isolation, pause/resume clock, role rejection, and game finish', () => {
    const session = createGameSession({ rules: { maxRounds: 1 } });
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });

    const forbiddenPause = pauseSession(session, {
      role: 'TEAM',
      actorId: 'AWS',
      requestId: 'bad_pause',
    });
    expect(forbiddenPause.ok).toBe(false);
    expect(forbiddenPause.code).toBe('FORBIDDEN_ROLE');

    const deadlineBefore = session.phaseDeadlineAt;
    setDisplayMode(
      session,
      { mode: 'LOBBY_QR' },
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'disp_qr' }
    );
    expect(session.phase).toBe('ROLL');
    expect(session.phaseDeadlineAt).toBe(deadlineBefore);

    const t0 = new Date('2026-11-28T10:00:00.000Z');
    session.phaseDeadlineAt = new Date(t0.getTime() + 12000).toISOString();
    const paused = pauseSession(session, {
      role: 'ADMIN',
      actorId: 'ADMIN',
      requestId: 'p1',
      now: t0,
    });
    expect(paused.data?.pausedRemainingMs).toBe(12000);

    const t1 = new Date('2026-11-28T10:05:00.000Z');
    const resumed = resumeSession(session, {
      role: 'ADMIN',
      actorId: 'ADMIN',
      requestId: 'r_res',
      now: t1,
    });
    expect(resumed.data?.phaseDeadlineAt).toBe(new Date(t1.getTime() + 12000).toISOString());

    submitTeamRoll(session, 'NVIDIA', {
      role: 'TEAM',
      actorId: 'NVIDIA',
      requestId: 'r_nvda',
      rng: () => [1, 2], // tile 3 (CUDA, price 200 MC)
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 's1',
      rng: () => [1, 1],
    });
    const entryCountAfterFirstSettle = session.journalEntries.length;

    const secondSettle = resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 's2',
      rng: () => [6, 6],
    });
    expect(secondSettle.ok).toBe(true);
    expect(session.journalEntries.length).toBe(entryCountAfterFirstSettle);

    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'inv' });
    purchaseOwnProduct(
      session,
      { companyId: 'NVIDIA', tileIndex: 3 },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'buy_cuda' }
    );
    requestServerUpgrade(
      session,
      { companyId: 'NVIDIA', tileIndex: 3, code: SERVER_ACCESS_CODES_192[0] },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'srv_cuda' }
    );
    const off = createShareOffer(
      session,
      {
        buyerCompanyId: 'OPENAI',
        sellerCompanyId: 'NVIDIA',
        tileIndex: 3,
        priceCents: toCents(110),
      },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'off_cuda' }
    );
    respondToShareOffer(
      session,
      { offerId: off.data!.id, actorCompanyId: 'NVIDIA', decision: 'ACCEPT' },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'acc_cuda' }
    );

    const ranking = calculateRanking(session);
    expect(ranking.length).toBe(12);
    const nvdaRank = ranking.find((r) => r.companyId === 'NVIDIA')!;
    const oaiRank = ranking.find((r) => r.companyId === 'OPENAI')!;
    const totalRightsValue = ranking.reduce(
      (s, r) => s + r.productRightsBookValueCents,
      0
    );
    expect(totalRightsValue).toBe(toCents(300));
    expect(nvdaRank.productRightsBookValueCents).toBe(toCents(225));
    expect(oaiRank.productRightsBookValueCents).toBe(toCents(75));

    const closed = closeCurrentRound(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'close_final',
    });
    expect(closed.ok).toBe(true);
    expect(closed.data?.finished).toBe(true);
    expect(session.phase).toBe('FINISHED');
    expect(session.display.mode).toBe('PODIUM');

    const displayView = buildRoleSessionView(session, { role: 'DISPLAY' });
    expect(displayView.teamOffers).toBeUndefined();
  });

  it('24. Property / Invariant fuzz test: 500 randomized rounds across 12 companies preserve MC conservation, 4 blocks per product, server limits, and balanced ledger', () => {
    let seed = 133742;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const seededDice = (): [number, number] => [
      Math.floor(nextRand() * 6) + 1,
      Math.floor(nextRand() * 6) + 1,
    ];

    for (let sim = 0; sim < 25; sim++) {
      const session = createGameSession({
        rules: {
          maxRounds: 20,
          allowSecondaryResale: sim % 2 === 0,
        },
      });

      for (let r = 1; r <= 20; r++) {
        const started = startNextRound(session, {
          role: 'ADMIN',
          actorId: 'SYSTEM',
          requestId: `sim_${sim}_r${r}_start`,
        });
        expect(started.ok).toBe(true);

        for (const cid of COMPANY_IDS) {
          if (nextRand() < 0.85) {
            submitTeamRoll(session, cid, {
              role: 'TEAM',
              actorId: cid,
              requestId: `sim_${sim}_r${r}_roll_${cid}`,
              rng: seededDice,
            });
          }
        }

        resolveMoveAndSettle(session, {
          role: 'ADMIN',
          actorId: 'SYSTEM',
          requestId: `sim_${sim}_r${r}_settle`,
          rng: seededDice,
        });

        openInvestPhase(session, {
          role: 'ADMIN',
          actorId: 'SYSTEM',
          requestId: `sim_${sim}_r${r}_invest`,
        });

        for (const cid of COMPANY_IDS) {
          const team = session.teams[cid];

          if (team.inDefault) {
            const myRecs = session.receivables.filter(
              (rec) => rec.debtorCompanyId === cid && rec.status === 'OPEN'
            );
            if (team.cashCents === 0 && nextRand() < 0.7) {
              const ln = requestBankLoan(
                session,
                { companyId: cid, principalCents: toCents(300) },
                { role: 'TEAM', actorId: cid, requestId: `ln_${sim}_${r}_${cid}` }
              );
              if (ln.ok && ln.data) {
                decideBankLoan(
                  session,
                  { loanId: ln.data.id, decision: 'APPROVE' },
                  { role: 'BANK', actorId: 'BANK', requestId: `lna_${sim}_${r}_${cid}` }
                );
              }
            }
            for (const rec of myRecs) {
              settleOpenReceivable(
                session,
                { companyId: cid, receivableId: rec.id },
                { role: 'TEAM', actorId: cid, requestId: `rec_${sim}_${r}_${rec.id}` }
              );
            }
          }

          const landedTile = team.position;
          const prod = session.products[landedTile];
          if (prod && !prod.active && prod.founderCompanyId === cid && nextRand() < 0.8) {
            purchaseOwnProduct(
              session,
              { companyId: cid, tileIndex: landedTile },
              { role: 'TEAM', actorId: cid, requestId: `buy_${sim}_${r}_${cid}` }
            );
          }

          for (const p of Object.values(session.products)) {
            if (p.active && p.founderCompanyId === cid && nextRand() < 0.4) {
              const nextCode = SERVER_ACCESS_CODES_192[session.usedServerCodes.length];
              if (nextCode) {
                requestServerUpgrade(
                  session,
                  { companyId: cid, tileIndex: p.tileIndex, code: nextCode },
                  {
                    role: 'TEAM',
                    actorId: cid,
                    requestId: `srv_${sim}_${r}_${cid}_${p.tileIndex}`,
                  }
                );
              }
            }
          }

          const activeProds = Object.values(session.products).filter((p) => p.active);
          if (activeProds.length > 0 && nextRand() < 0.4) {
            const targetProd =
              activeProds[Math.floor(nextRand() * activeProds.length)];
            const sellerBlock =
              targetProd.blocks[Math.floor(nextRand() * targetProd.blocks.length)];
            if (sellerBlock && sellerBlock.ownerCompanyId !== cid) {
              const priceCents = toCents(40 + Math.floor(nextRand() * 120));
              const off = createShareOffer(
                session,
                {
                  buyerCompanyId: cid,
                  sellerCompanyId: sellerBlock.ownerCompanyId,
                  tileIndex: targetProd.tileIndex,
                  priceCents,
                },
                {
                  role: 'TEAM',
                  actorId: cid,
                  requestId: `off_${sim}_${r}_${cid}_${targetProd.tileIndex}`,
                }
              );
              if (off.ok && off.data && nextRand() < 0.7) {
                respondToShareOffer(
                  session,
                  {
                    offerId: off.data.id,
                    actorCompanyId: sellerBlock.ownerCompanyId,
                    decision: 'ACCEPT',
                  },
                  {
                    role: 'TEAM',
                    actorId: sellerBlock.ownerCompanyId,
                    requestId: `acc_${sim}_${r}_${off.data.id}`,
                  }
                );
              }
            }
          }
        }

        const closed = closeCurrentRound(session, {
          role: 'ADMIN',
          actorId: 'SYSTEM',
          requestId: `sim_${sim}_r${r}_close`,
        });
        expect(closed.ok).toBe(true);
        verifySessionInvariants(session);
      }

      expect(session.phase).toBe('FINISHED');
    }
  });

  it('25. Proportional cash allocation on multi-shareholder default, product catalog editing, and audited participant kick', () => {
    const session = createGameSession();
    // 1. Test Lobby product catalog editing
    const editAck = updateProductCatalogItem(
      session,
      {
        tileIndex: 3,
        name: 'CUDA Enterprise',
        priceCents: toCents(200),
        baseRentCents: toCents(80),
      },
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'edit_cat' }
    );
    expect(editAck.ok).toBe(true);
    expect(session.products[3].name).toBe('CUDA Enterprise');

    // 2. Test 1st person = Captain/Operator, subsequent joiners = read-only Spectators, audited kick promotion + camera director state
    const p1 = joinTeamParticipant(session, { name: 'Cap1', companyId: 'NVIDIA' });
    const p2Spec = joinTeamParticipant(session, { name: 'Spec2', companyId: 'NVIDIA' });
    const p3Spec = joinTeamParticipant(session, { name: 'Spec3', companyId: 'NVIDIA' });
    expect(p1.ok).toBe(true);
    expect(p1.data?.isCaptain).toBe(true);
    expect(p2Spec.ok).toBe(true);
    expect(p2Spec.data?.isCaptain).toBe(false);
    expect(p3Spec.ok).toBe(true);
    expect(p3Spec.data?.isCaptain).toBe(false);
    expect(session.teams.NVIDIA.captainParticipantId).toBe(p1.data!.id);

    // Build views: Captain sees myIsSpectator=false; Spectator sees myIsSpectator=true + full read-only team state
    const capView = buildRoleSessionView(session, {
      role: 'TEAM',
      companyId: 'NVIDIA',
      participantId: p1.data!.id,
    });
    const specView = buildRoleSessionView(session, {
      role: 'TEAM',
      companyId: 'NVIDIA',
      participantId: p2Spec.data!.id,
    });
    expect(capView.myIsSpectator).toBe(false);
    expect(specView.myIsSpectator).toBe(true);
    expect(specView.teamLoans).toBeDefined();
    expect(specView.teamOffers).toBeDefined();
    expect(specView.tiles.length).toBe(52);

    // Spectator CANNOT execute gameplay actions (rejected strictly with SPECTATOR_READ_ONLY even if captainOnlyControls=false)
    const specRollAttempt = submitTeamRoll(session, 'NVIDIA', {
      role: 'TEAM',
      actorId: 'NVIDIA',
      participantId: p2Spec.data!.id,
      requestId: 'spec_roll_blocked',
    });
    expect(specRollAttempt.ok).toBe(false);
    expect(specRollAttempt.code).toBe('SPECTATOR_READ_ONLY');

    const specLoanAttempt = requestBankLoan(
      session,
      { companyId: 'NVIDIA', principalCents: toCents(100) },
      {
        role: 'TEAM',
        actorId: 'NVIDIA',
        participantId: p2Spec.data!.id,
        requestId: 'spec_loan_blocked',
      }
    );
    expect(specLoanAttempt.ok).toBe(false);
    expect(specLoanAttempt.code).toBe('SPECTATOR_READ_ONLY');

    const specQuizAttempt = startProductQuizChallenge(
      session,
      { companyId: 'NVIDIA', tileIndex: 3 },
      {
        role: 'TEAM',
        actorId: 'NVIDIA',
        participantId: p2Spec.data!.id,
        requestId: 'spec_quiz_blocked',
      }
    );
    expect(specQuizAttempt.ok).toBe(false);
    expect(specQuizAttempt.code).toBe('SPECTATOR_READ_ONLY');

    // Audited kick of Captain promotes the next member (Spec2) cleanly to Captain; kicking all resets captain to null
    const kicked = kickParticipant(
      session,
      { participantId: p1.data!.id, reason: 'Cambio de operador' },
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'kick_1' }
    );
    expect(kicked.ok).toBe(true);
    expect(session.teams.NVIDIA.captainParticipantId).toBe(p2Spec.data!.id);
    expect(session.participants.find((p) => p.id === p2Spec.data!.id)?.isCaptain).toBe(true);

    kickParticipant(
      session,
      { participantId: p2Spec.data!.id, reason: 'Limpieza' },
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'kick_2' }
    );
    kickParticipant(
      session,
      { participantId: p3Spec.data!.id, reason: 'Limpieza' },
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'kick_3' }
    );
    expect(session.teams.NVIDIA.captainParticipantId).toBeNull();

    const pReplacement = joinTeamParticipant(session, { name: 'Cap2', companyId: 'NVIDIA' });
    expect(pReplacement.ok).toBe(true);
    expect(pReplacement.data?.isCaptain).toBe(true);
    expect(session.teams.NVIDIA.captainParticipantId).toBe(pReplacement.data!.id);

    const camZoom = setDisplayMode(
      session,
      { mode: 'BOARD_3D', cameraMode: 'FOLLOW_COMPANY', cameraFocusCompanyId: 'NVIDIA' },
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'cam_zoom' }
    );
    expect(camZoom.ok).toBe(true);
    expect(session.display.cameraMode).toBe('FOLLOW_COMPANY');
    expect(session.display.cameraFocusCompanyId).toBe('NVIDIA');

    const camOverview = setDisplayMode(
      session,
      { mode: 'BOARD_3D', cameraMode: 'OVERVIEW', cameraFocusCompanyId: null },
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'cam_overview' }
    );
    expect(camOverview.ok).toBe(true);
    expect(session.display.cameraMode).toBe('OVERVIEW');
    expect(session.display.cameraFocusCompanyId).toBeNull();

    // 3. Test deterministic proportional cash allocation when debtor has insufficient cash for multi-shareholder rent
    // Round 1: NVIDIA activates tile 3 (base rent 80 MC) and sells 1 block (25%) to STRIPE (so NVIDIA has 75% = 60 MC, STRIPE has 25% = 20 MC)
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });
    submitTeamRoll(session, 'NVIDIA', {
      role: 'TEAM',
      actorId: 'NVIDIA',
      requestId: 'r1_nvda',
      rng: () => [1, 2],
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'r1_settle',
      rng: () => [1, 1],
    });
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'r1_inv' });
    purchaseOwnProduct(
      session,
      { companyId: 'NVIDIA', tileIndex: 3 },
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'buy_3' }
    );
    const off = createShareOffer(
      session,
      {
        buyerCompanyId: 'STRIPE',
        sellerCompanyId: 'NVIDIA',
        tileIndex: 3,
        priceCents: toCents(50),
      },
      { role: 'TEAM', actorId: 'STRIPE', requestId: 'off_3' }
    );
    respondToShareOffer(
      session,
      { offerId: off.data!.id, actorCompanyId: 'NVIDIA', decision: 'ACCEPT' },
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'acc_3' }
    );
    closeCurrentRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'c1' });

    // Drain OPENAI cash down to 40 MC before Round 2, and have OPENAI land on tile 3 (total rent 80 MC: 60 MC to NVIDIA, 20 MC to STRIPE)
    // With 40 MC available cash (50% of 80 MC), proportional allocation must pay 30 MC cash + 30 MC receivable to NVIDIA, and 10 MC cash + 10 MC receivable to STRIPE!
    for (const cid of COMPANY_IDS) {
      session.teams[cid].position = 8; // auto-roll [1,1]=2 -> #10 (inactive)
    }
    session.teams.OPENAI.position = 0;
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r2' });

    session.teams.OPENAI.cashCents = toCents(40);
    session.bankCashCents += toCents(960);

    submitTeamRoll(session, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'r2_oai',
      rng: () => [1, 2], // lands on tile 3
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'r2_settle',
      rng: () => [1, 1],
    });

    expect(session.teams.OPENAI.cashCents).toBe(0);
    const nvdaTransfer = session.rounds[2].settlementTransfers.find(
      (t) => t.fromId === 'OPENAI' && t.toId === 'NVIDIA'
    )!;
    const strpTransfer = session.rounds[2].settlementTransfers.find(
      (t) => t.fromId === 'OPENAI' && t.toId === 'STRIPE'
    )!;
    expect(nvdaTransfer.paidCashCents).toBe(toCents(30));
    expect(nvdaTransfer.unpaidReceivableCents).toBe(toCents(30));
    expect(strpTransfer.paidCashCents).toBe(toCents(10));
    expect(strpTransfer.unpaidReceivableCents).toBe(toCents(10));
    verifySessionInvariants(session);
  });

  it('26. Board versioning & backward compatibility: legacy v1_28 sessions continue running safely alongside v2_52 sessions', () => {
    const legacy = createGameSession({
      boardVersion: 'v1_28',
      rules: { enableInnovationDeck: false },
    });
    expect(legacy.boardVersion).toBe('v1_28');
    expect(legacy.tiles.length).toBe(28);
    expect(Object.keys(legacy.products).length).toBe(24);
    expect(legacy.tiles[21].type).toBe('FISCAL_AUDIT');

    legacy.teams.OPENAI.position = 26;
    legacy.teams.STRIPE.position = 19;
    startNextRound(legacy, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'leg_r1' });
    submitTeamRoll(legacy, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'leg_roll_oai',
      rng: () => [2, 3], // 26 + 5 = 3 (passes START #0)
    });
    submitTeamRoll(legacy, 'STRIPE', {
      role: 'TEAM',
      actorId: 'STRIPE',
      requestId: 'leg_roll_strp',
      rng: () => [1, 1], // 19 + 2 = 21 (Fiscal Audit -150 MC)
    });
    resolveMoveAndSettle(legacy, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'leg_settle',
      rng: () => [1, 1],
    });

    expect(legacy.teams.OPENAI.position).toBe(3);
    expect(legacy.teams.OPENAI.cashCents).toBe(toCents(1200));
    expect(legacy.teams.STRIPE.position).toBe(21);
    // Landing on corner #21 (Gobierno / FISCAL_AUDIT) generates a GOVERNMENT ethics card dilemma
    expect(
      legacy.bankInvoiceDilemmas.some(
        (d) => d.companyId === 'STRIPE' && d.cornerTheme === 'GOVERNMENT' && d.status === 'PENDING'
      )
    ).toBe(true);

    openInvestPhase(legacy, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'leg_inv' });
    // Tile 43 does not exist on v1_28 and must be rejected safely
    const outOfRange = purchaseOwnProduct(
      legacy,
      { companyId: 'OPENAI', tileIndex: 43 },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'leg_oob' }
    );
    expect(outOfRange.ok).toBe(false);
    expect(outOfRange.code).toBe('NOT_A_PRODUCT');
    verifySessionInvariants(legacy);
  });

  it('27. Server multiple-choice trivia challenges (up to 4 servers, 0 MC cost, fail locks round), 192-question bank, and 2-minute timers', () => {
    // 1. Verify default 2-minute (120s) phase timers and 4-server cap
    expect(DEFAULT_RULE_CONFIG.maxServersPerProduct).toBe(4);
    expect(DEFAULT_RULE_CONFIG.rollPhaseSeconds).toBe(120);
    expect(DEFAULT_RULE_CONFIG.moveSettlePhaseSeconds).toBe(120);
    expect(DEFAULT_RULE_CONFIG.investPhaseSeconds).toBe(120);
    expect(DEFAULT_RULE_CONFIG.roundClosePhaseSeconds).toBe(120);
    expect(calculateEffectiveRentCents(toCents(80), 4)).toBe(toCents(240));

    // 2. Verify all 192 master server access codes (4 chars) and 48 product activation codes (3 chars)
    // are strictly unique uppercase letters + digits mixes
    expect(SERVER_ACCESS_CODES_192.length).toBe(192);
    expect(new Set(SERVER_ACCESS_CODES_192).size).toBe(192);
    for (const code of SERVER_ACCESS_CODES_192) {
      expect(code).toMatch(/^[A-Z0-9]{4}$/);
      expect(code).toMatch(/[A-Z]/);
      expect(code).toMatch(/[0-9]/);
    }

    expect(PRODUCT_ACTIVATION_CODES_48.length).toBe(48);
    expect(new Set(PRODUCT_ACTIVATION_CODES_48).size).toBe(48);
    for (const code of PRODUCT_ACTIVATION_CODES_48) {
      expect(code).toMatch(/^[A-Z0-9]{3}$/);
      expect(code).toMatch(/[A-Z]/);
      expect(code).toMatch(/[0-9]/);
    }

    // 3. Verify all 48 products in the 52-tile catalog have 4 unique curated questions (192 total)
    const allProducts = BOARD_TILES_V2_52.filter((t) => t.type === 'PRODUCT');
    expect(allProducts.length).toBe(48);
    let totalQuestions = 0;
    for (const p of allProducts) {
      const pool = SERVER_QUIZ_BANK[p.name];
      expect(pool, `Missing quiz bank for ${p.name}`).toBeDefined();
      expect(pool.length).toBe(4);
      expect(new Set(pool.map((q) => q.id)).size).toBe(4);
      for (const q of pool) {
        expect(q.options.length).toBe(4);
        expect(q.correctOptionIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctOptionIndex).toBeLessThanOrEqual(3);
      }
      totalQuestions += pool.length;
    }
    expect(totalQuestions).toBe(192);

    // 4. Gameplay test: acquire tile via multiple-choice question (0 MC), buy up to 4 servers with 100 MC + unique 4-char codes
    const session = createGameSession({ rules: { enableInnovationDeck: false } });
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'q_r1' });
    submitTeamRoll(session, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'q_roll_oai',
      rng: () => [1, 1], // tile #2 OpenAI API
    });
    submitTeamRoll(session, 'NVIDIA', {
      role: 'TEAM',
      actorId: 'NVIDIA',
      requestId: 'q_roll_nvda',
      rng: () => [1, 2], // tile #3 CUDA
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'q_settle',
      rng: () => [1, 1],
    });
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'q_inv' });

    const oaiCashBeforeAcquire = session.teams.OPENAI.cashCents;
    const prodStart = startProductQuizChallenge(
      session,
      { companyId: 'OPENAI', tileIndex: 2 },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'pq_oai_start' }
    );
    expect(prodStart.ok).toBe(true);
    expect((prodStart.data as unknown as Record<string, unknown>).correctOptionIndex).toBeUndefined();
    expect(prodStart.data?.explanation).toBeUndefined();

    const oaiInternal = session.serverQuizChallenges.find((c) => c.id === prodStart.data!.id)!;
    const prodWin = submitProductQuizAnswer(
      session,
      {
        companyId: 'OPENAI',
        challengeId: oaiInternal.id,
        selectedOptionIndex: oaiInternal.correctOptionIndex,
      },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'pq_oai_ans' }
    );
    expect(prodWin.ok).toBe(true);
    expect(prodWin.data?.correct).toBe(true);
    expect(prodWin.data?.challenge.status).toBe('WON_AWAITING_CODE');
    // Product does NOT activate yet until a valid 3-char physical code is submitted
    expect(session.products[2].active).toBe(false);

    // Invalid 3-char code must be rejected cleanly
    const badProdCode = activateWonProductWithCode(
      session,
      { companyId: 'OPENAI', challengeId: oaiInternal.id, code: 'ZZZ' },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'pq_oai_bad_code' }
    );
    expect(badProdCode.ok).toBe(false);
    expect(badProdCode.code).toBe('INVALID_PRODUCT_CODE');
    expect(session.products[2].active).toBe(false);

    // Re-calling startProductQuizChallenge on tile #2 resumes the WON_AWAITING_CODE state
    const resumedAwaiting = startProductQuizChallenge(
      session,
      { companyId: 'OPENAI', tileIndex: 2 },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'pq_oai_resume' }
    );
    expect(resumedAwaiting.ok).toBe(true);
    expect(resumedAwaiting.data?.status).toBe('WON_AWAITING_CODE');

    // Valid single-use 3-char physical code activates the product at 0 MC!
    const prodActivate = activateWonProductWithCode(
      session,
      {
        companyId: 'OPENAI',
        challengeId: oaiInternal.id,
        code: PRODUCT_ACTIVATION_CODES_48[0],
      },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'pq_oai_code_ok' }
    );
    expect(prodActivate.ok).toBe(true);
    expect(prodActivate.data?.challenge.status).toBe('WON');
    expect(prodActivate.data?.challenge.codeUsed).toBe(PRODUCT_ACTIVATION_CODES_48[0]);
    expect(session.products[2].active).toBe(true);
    expect(session.products[2].blocks.length).toBe(4);
    expect(session.usedProductCodes).toContain(PRODUCT_ACTIVATION_CODES_48[0]);
    expect(session.teams.OPENAI.cashCents).toBe(oaiCashBeforeAcquire); // 0 MC spent!

    // 5. Wrong answer on NVIDIA (#3 CUDA): tile stays inactive and retries locked this round
    const nvStart = startProductQuizChallenge(
      session,
      { companyId: 'NVIDIA', tileIndex: 3 },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'nv_qz_1' }
    );
    expect(nvStart.ok).toBe(true);
    const nvInternal = session.serverQuizChallenges.find((c) => c.id === nvStart.data!.id)!;
    const wrongIdx = (nvInternal.correctOptionIndex + 1) % 4;
    const nvWrong = submitProductQuizAnswer(
      session,
      { companyId: 'NVIDIA', challengeId: nvInternal.id, selectedOptionIndex: wrongIdx },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'nv_qz_ans_wrong' }
    );
    expect(nvWrong.ok).toBe(true);
    expect(nvWrong.data?.correct).toBe(false);
    expect(session.products[3].active).toBe(false);

    const nvRetrySameRound = startProductQuizChallenge(
      session,
      { companyId: 'NVIDIA', tileIndex: 3 },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'nv_qz_retry' }
    );
    expect(nvRetrySameRound.ok).toBe(false);
    expect(nvRetrySameRound.code).toBe('QUIZ_FAILED_THIS_ROUND');

    // 6. Server purchase: 1 purchasable server per own active product + 4-char code + 100 MC, freely assignable up to 4/product!
    const invalidCode = requestServerUpgrade(
      session,
      { companyId: 'OPENAI', tileIndex: 2, code: 'ZZZZ' },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'srv_bad_code' }
    );
    expect(invalidCode.ok).toBe(false);
    expect(invalidCode.code).toBe('INVALID_SERVER_CODE');

    // With 1 active product (#2), OPENAI can buy 1 server (1/1)
    const firstSrv = requestServerUpgrade(
      session,
      { companyId: 'OPENAI', tileIndex: 2, code: SERVER_ACCESS_CODES_192[0] },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'srv_buy_0' }
    );
    expect(firstSrv.ok).toBe(true);
    expect(firstSrv.data?.upgrade.costCents).toBe(toCents(100));
    expect(firstSrv.data?.upgrade.codeUsed).toBe(SERVER_ACCESS_CODES_192[0]);
    expect(getTeamServerAllowanceStats(session, 'OPENAI')).toEqual({
      ownActiveProductsCount: 1,
      teamCommittedServers: 1,
      remainingPurchaseSlots: 0,
    });

    // Attempting to buy a 2nd server while owning only 1 active product must be rejected SERVER_ALLOWANCE_REACHED
    const overAllowance = requestServerUpgrade(
      session,
      { companyId: 'OPENAI', tileIndex: 2, code: SERVER_ACCESS_CODES_192[1] },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'srv_over_cap' }
    );
    expect(overAllowance.ok).toBe(false);
    expect(overAllowance.code).toBe('SERVER_ALLOWANCE_REACHED');

    // Activate OpenAI's other 3 products via trivia + unique 3-char codes (0 MC) -> unlocks 4 total server slots, stackable freely onto #2!
    const otherOaiTiles = COMPANIES.OPENAI.tileIndices.filter((t) => t !== 2);
    for (let i = 0; i < otherOaiTiles.length; i++) {
      const tileIdx = otherOaiTiles[i];
      session.teams.OPENAI.position = tileIdx;
      const qs = startProductQuizChallenge(
        session,
        { companyId: 'OPENAI', tileIndex: tileIdx },
        { role: 'TEAM', actorId: 'OPENAI', requestId: `oai_q_s_${tileIdx}` }
      );
      const qi = session.serverQuizChallenges.find((c) => c.id === qs.data!.id)!;
      const qa = submitProductQuizAnswer(
        session,
        { companyId: 'OPENAI', challengeId: qi.id, selectedOptionIndex: qi.correctOptionIndex },
        { role: 'TEAM', actorId: 'OPENAI', requestId: `oai_q_a_${tileIdx}` }
      );
      expect(qa.ok).toBe(true);
      expect(qa.data?.challenge.status).toBe('WON_AWAITING_CODE');

      if (i === 0) {
        // Attempting to reuse PRODUCT_ACTIVATION_CODES_48[0] must be rejected PRODUCT_CODE_ALREADY_USED
        const reuseErr = activateWonProductWithCode(
          session,
          { companyId: 'OPENAI', challengeId: qi.id, code: PRODUCT_ACTIVATION_CODES_48[0] },
          { role: 'TEAM', actorId: 'OPENAI', requestId: `oai_q_reuse_${tileIdx}` }
        );
        expect(reuseErr.ok).toBe(false);
        expect(reuseErr.code).toBe('PRODUCT_CODE_ALREADY_USED');
      }

      const act = activateWonProductWithCode(
        session,
        {
          companyId: 'OPENAI',
          challengeId: qi.id,
          code: PRODUCT_ACTIVATION_CODES_48[i + 1],
        },
        { role: 'TEAM', actorId: 'OPENAI', requestId: `oai_q_c_${tileIdx}` }
      );
      expect(act.ok).toBe(true);
      expect(session.products[tileIdx].active).toBe(true);
    }

    for (let s = 1; s < 4; s++) {
      const srvAck = requestServerUpgrade(
        session,
        { companyId: 'OPENAI', tileIndex: 2, code: SERVER_ACCESS_CODES_192[s] },
        { role: 'TEAM', actorId: 'OPENAI', requestId: `srv_buy_${s}` }
      );
      expect(srvAck.ok).toBe(true);
      expect(srvAck.data?.upgrade.costCents).toBe(toCents(100));
      expect(srvAck.data?.upgrade.codeUsed).toBe(SERVER_ACCESS_CODES_192[s]);
    }
    expect(session.products[2].pendingServersNextRound).toBe(4);
    expect(session.teams.OPENAI.cashCents).toBe(oaiCashBeforeAcquire - toCents(400));

    // 7. Freely reassign servers across own active products at 0 MC!
    const destTile = otherOaiTiles[0];
    const cashBeforeReassign = session.teams.OPENAI.cashCents;
    const moveAck = reassignTeamServer(
      session,
      { companyId: 'OPENAI', fromTileIndex: 2, toTileIndex: destTile },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'srv_move_1' }
    );
    expect(moveAck.ok).toBe(true);
    expect(moveAck.data?.fromTotalServers).toBe(3);
    expect(moveAck.data?.toTotalServers).toBe(1);
    expect(session.teams.OPENAI.cashCents).toBe(cashBeforeReassign); // 0 MC!

    // Move it back so #2 is back at 4/4 for the 5th-server cap assertion
    const moveBackAck = reassignTeamServer(
      session,
      { companyId: 'OPENAI', fromTileIndex: destTile, toTileIndex: 2 },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'srv_move_back' }
    );
    expect(moveBackAck.ok).toBe(true);
    expect(session.products[2].pendingServersNextRound).toBe(4);

    // 5th server rejected MAX_SERVERS_REACHED
    const fifthSrv = requestServerUpgrade(
      session,
      { companyId: 'OPENAI', tileIndex: 2, code: SERVER_ACCESS_CODES_192[10] },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'srv_5th' }
    );
    expect(fifthSrv.ok).toBe(false);
    expect(fifthSrv.code).toBe('MAX_SERVERS_REACHED');

    // Reusing an already redeemed code on another active product rejected SERVER_CODE_ALREADY_USED
    purchaseOwnProduct(
      session,
      { companyId: 'NVIDIA', tileIndex: 3 },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'nv_direct_for_reuse' }
    );
    const reuseAck = requestServerUpgrade(
      session,
      { companyId: 'NVIDIA', tileIndex: 3, code: SERVER_ACCESS_CODES_192[0] },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'srv_reuse' }
    );
    expect(reuseAck.ok).toBe(false);
    expect(reuseAck.code).toBe('SERVER_CODE_ALREADY_USED');

    verifySessionInvariants(session);
  });

  it('28. Top-right corner is Bank (#26) and triggers invoice ethics dilemma: reasonable ethical pay vs 20% caught double penalty / 80% uncaught 0 MC', () => {
    const session = createGameSession({
      rules: { enableInnovationDeck: false },
    });

    expect(BOARD_TILES_V2_52[26].name).toBe('Bank');
    expect(session.tiles[26].name).toBe('Bank');
    expect(BANK_INVOICE_SCENARIOS.length).toBeGreaterThanOrEqual(8);
    expect(BANK_EVASION_DETECTION_PROBABILITY).toBe(0.2);

    // Position 4 teams so all 4 land on tile #26 (Bank) with a roll of 2 (1+1)
    session.teams.OPENAI.position = 24;
    session.teams.NVIDIA.position = 24;
    session.teams.TESLA.position = 24;
    session.teams.SPACEX.position = 24;

    // Give TESLA higher cash to verify economy-scaled invoice stays reasonable
    expect(calculateReasonableBankInvoiceCents(session, 'OPENAI')).toBe(toCents(100));

    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'bk_r1' });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'bk_settle',
      rng: () => [1, 1],
    });

    expect(session.teams.OPENAI.position).toBe(26);
    expect(session.bankInvoiceDilemmas.length).toBe(4);

    // Verify public team view exposes the dilemma while stripping hidden penaltyAmountCents
    const oaiView = buildRoleSessionView(session, { role: 'TEAM', companyId: 'OPENAI' });
    expect(oaiView.teamBankDilemmas?.length).toBe(1);
    expect(
      (oaiView.teamBankDilemmas![0] as unknown as Record<string, unknown>).penaltyAmountCents
    ).toBeUndefined();

    const oaiDil = session.bankInvoiceDilemmas.find((d) => d.companyId === 'OPENAI')!;
    const nvdaDil = session.bankInvoiceDilemmas.find((d) => d.companyId === 'NVIDIA')!;
    const tslaDil = session.bankInvoiceDilemmas.find((d) => d.companyId === 'TESLA')!;
    const spxDil = session.bankInvoiceDilemmas.find((d) => d.companyId === 'SPACEX')!;
    expect(oaiDil.reasonableAmountCents).toBe(toCents(100));
    expect(oaiDil.penaltyAmountCents).toBe(toCents(200));

    // Case 1: OPENAI chooses ETHICAL payment -> pays 100 MC cleanly to BANK
    const oaiCashBefore = session.teams.OPENAI.cashCents;
    const bankCashBefore = session.bankCashCents;
    const payAck = resolveBankInvoiceDilemma(
      session,
      { companyId: 'OPENAI', dilemmaId: oaiDil.id, decision: 'PAY_ETHICAL' },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'bk_pay_oai' }
    );
    expect(payAck.ok).toBe(true);
    expect(payAck.data?.dilemma.status).toBe('PAID_ETHICAL');
    expect(payAck.data?.caught).toBe(false);
    expect(session.teams.OPENAI.cashCents).toBe(oaiCashBefore - toCents(100));
    expect(session.bankCashCents).toBe(bankCashBefore + toCents(100));

    // Case 2: NVIDIA chooses UNETHICAL evasion and hits < 0.20 (detected!) -> NO auto-deduction (0 MC); Police receives alert & decides fine
    const nvdaCashBefore = session.teams.NVIDIA.cashCents;
    const caughtAck = resolveBankInvoiceDilemma(
      session,
      { companyId: 'NVIDIA', dilemmaId: nvdaDil.id, decision: 'EVADE_UNETHICAL' },
      {
        role: 'TEAM',
        actorId: 'NVIDIA',
        requestId: 'bk_evade_caught',
        bankAuditRng: () => 0.19, // < 0.20 => alerts Police, NO auto-deduction!
      }
    );
    expect(caughtAck.ok).toBe(true);
    expect(caughtAck.data?.caught).toBe(true);
    expect(nvdaDil.status).toBe('EVADED_CAUGHT');
    // Team view masks the secret Police alert so company isn't spoiled early
    expect(caughtAck.data?.dilemma.status).toBe('EVADED_SUCCESS');
    expect(caughtAck.data?.dilemma.paidAmountCents).toBe(0);
    expect(session.teams.NVIDIA.cashCents).toBe(nvdaCashBefore);
    expect(session.policeAlerts.some((a) => a.companyId === 'NVIDIA' && a.status === 'OPEN')).toBe(
      true
    );

    // Case 3: TESLA chooses UNETHICAL evasion and hits >= 0.20 (undetected!) -> 0 MC, zero public disclosure
    const tslaCashBefore = session.teams.TESLA.cashCents;
    const publicEventsBefore = session.events.filter((e) => e.public).length;
    const evadedAck = resolveBankInvoiceDilemma(
      session,
      { companyId: 'TESLA', dilemmaId: tslaDil.id, decision: 'EVADE_UNETHICAL' },
      {
        role: 'TEAM',
        actorId: 'TESLA',
        requestId: 'bk_evade_ok',
        bankAuditRng: () => 0.2, // >= 0.20 => undetected!
      }
    );
    expect(evadedAck.ok).toBe(true);
    expect(evadedAck.data?.caught).toBe(false);
    expect(evadedAck.data?.dilemma.status).toBe('EVADED_SUCCESS');
    expect(evadedAck.data?.dilemma.paidAmountCents).toBe(0);
    expect(session.teams.TESLA.cashCents).toBe(tslaCashBefore);
    expect(session.events.filter((e) => e.public).length).toBe(publicEventsBefore);

    // Case 4: SPACEX leaves dilemma unanswered -> closeCurrentRound auto-settles ethically
    const spxCashBefore = session.teams.SPACEX.cashCents;
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'bk_inv' });
    closeCurrentRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'bk_close' });
    expect(spxDil.status).toBe('PAID_ETHICAL');
    expect(session.teams.SPACEX.cashCents).toBe(spxCashBefore - spxDil.reasonableAmountCents);

    verifySessionInvariants(session);
  });

  it('29. After 3 consecutive rolls without landing on an own unactivated product, unlocks acquiring 1 available own product via quiz (0 MC), repeating until all 4 are acquired', () => {
    const session = createGameSession({
      rules: { enableInnovationDeck: false, maxRounds: 20 },
    });
    const spxTiles = COMPANIES.SPACEX.tileIndices; // 4 SpaceX tiles
    expect(spxTiles.length).toBe(4);

    // Helper: run 1 round where SPACEX lands on tile #0 (START, not a SpaceX product)
    let roundCounter = 0;
    const runNonOwnRollRound = (targetPos = 0) => {
      roundCounter += 1;
      session.teams.SPACEX.position = (targetPos - 2 + session.tiles.length) % session.tiles.length;
      startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: `pity_start_${roundCounter}` });
      submitTeamRoll(session, 'SPACEX', {
        role: 'TEAM',
        actorId: 'SPACEX',
        requestId: `pity_roll_${roundCounter}`,
        rng: () => [1, 1], // +2 -> lands on targetPos
      });
      resolveMoveAndSettle(session, {
        role: 'ADMIN',
        actorId: 'SYSTEM',
        requestId: `pity_settle_${roundCounter}`,
        rng: () => [1, 1],
      });
      openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: `pity_inv_${roundCounter}` });
    };

    // Roll 1 & Roll 2 without hitting a SpaceX tile -> counter reaches 1, then 2 -> remote acquisition still blocked!
    runNonOwnRollRound(0);
    expect(session.teams.SPACEX.rollsWithoutOwnProduct).toBe(1);
    const blocked1 = startProductQuizChallenge(
      session,
      { companyId: 'SPACEX', tileIndex: spxTiles[0] },
      { role: 'TEAM', actorId: 'SPACEX', requestId: 'pity_block_1' }
    );
    expect(blocked1.ok).toBe(false);
    expect(blocked1.code).toBe('MUST_LAND_ON_TILE');
    closeCurrentRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'pity_close_1' });

    runNonOwnRollRound(0);
    expect(session.teams.SPACEX.rollsWithoutOwnProduct).toBe(2);
    const blocked2 = startProductQuizChallenge(
      session,
      { companyId: 'SPACEX', tileIndex: spxTiles[0] },
      { role: 'TEAM', actorId: 'SPACEX', requestId: 'pity_block_2' }
    );
    expect(blocked2.ok).toBe(false);
    expect(blocked2.code).toBe('MUST_LAND_ON_TILE');
    closeCurrentRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'pity_close_2' });

    // Roll 3 without hitting a SpaceX tile -> counter reaches 3 -> UNLOCKED!
    runNonOwnRollRound(0);
    expect(session.teams.SPACEX.rollsWithoutOwnProduct).toBe(3);

    // First verify failing the pity quiz locks spamming another remote tile in the SAME round
    const failStart = startProductQuizChallenge(
      session,
      { companyId: 'SPACEX', tileIndex: spxTiles[0] },
      { role: 'TEAM', actorId: 'SPACEX', requestId: 'pity_fail_s' }
    );
    expect(failStart.ok).toBe(true);
    const failInt = session.serverQuizChallenges.find((c) => c.id === failStart.data!.id)!;
    submitProductQuizAnswer(
      session,
      {
        companyId: 'SPACEX',
        challengeId: failInt.id,
        selectedOptionIndex: (failInt.correctOptionIndex + 1) % 4,
      },
      { role: 'TEAM', actorId: 'SPACEX', requestId: 'pity_fail_a' }
    );
    expect(session.products[spxTiles[0]].active).toBe(false);
    const spamSameRound = startProductQuizChallenge(
      session,
      { companyId: 'SPACEX', tileIndex: spxTiles[1] },
      { role: 'TEAM', actorId: 'SPACEX', requestId: 'pity_spam_blocked' }
    );
    expect(spamSameRound.ok).toBe(false);
    expect(spamSameRound.code).toBe('QUIZ_FAILED_THIS_ROUND');
    // Counter was NOT lost because no product was acquired
    expect(session.teams.SPACEX.rollsWithoutOwnProduct).toBe(3);
    closeCurrentRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'pity_close_3' });

    // Acquire all 4 SpaceX products one by one using the 3-roll guarantee cycle!
    for (let idx = 0; idx < 4; idx++) {
      // Advance drought rolls until >= 3
      while (session.teams.SPACEX.rollsWithoutOwnProduct < 3 || session.phase !== 'INVEST') {
        if (session.phase === 'INVEST') {
          closeCurrentRound(session, {
            role: 'ADMIN',
            actorId: 'SYSTEM',
            requestId: `pity_cycle_close_${idx}_${roundCounter}`,
          });
        }
        runNonOwnRollRound(0);
      }

      const targetTile = spxTiles[idx];
      const cashBefore = session.teams.SPACEX.cashCents;
      const qs = startProductQuizChallenge(
        session,
        { companyId: 'SPACEX', tileIndex: targetTile },
        { role: 'TEAM', actorId: 'SPACEX', requestId: `pity_win_s_${idx}` }
      );
      expect(qs.ok).toBe(true);
      const qi = session.serverQuizChallenges.find((c) => c.id === qs.data!.id)!;
      const qa = submitProductQuizAnswer(
        session,
        { companyId: 'SPACEX', challengeId: qi.id, selectedOptionIndex: qi.correctOptionIndex },
        { role: 'TEAM', actorId: 'SPACEX', requestId: `pity_win_a_${idx}` }
      );
      expect(qa.ok).toBe(true);
      expect(qa.data?.correct).toBe(true);
      expect(qa.data?.challenge.status).toBe('WON_AWAITING_CODE');
      expect(session.products[targetTile].active).toBe(false);
      // Counter immediately resets to 0 upon answering correctly so team cannot start a 2nd product in the same round!
      expect(session.teams.SPACEX.rollsWithoutOwnProduct).toBe(0);

      const qAct = activateWonProductWithCode(
        session,
        {
          companyId: 'SPACEX',
          challengeId: qi.id,
          code: PRODUCT_ACTIVATION_CODES_48[idx],
        },
        { role: 'TEAM', actorId: 'SPACEX', requestId: `pity_win_c_${idx}` }
      );
      expect(qAct.ok).toBe(true);
      expect(qAct.data?.challenge.status).toBe('WON');
      expect(session.products[targetTile].active).toBe(true);
      expect(session.teams.SPACEX.cashCents).toBe(cashBefore); // 0 MC!
      expect(session.teams.SPACEX.rollsWithoutOwnProduct).toBe(0);

      if (idx < 3) {
        const secondSameRound = startProductQuizChallenge(
          session,
          { companyId: 'SPACEX', tileIndex: spxTiles[idx + 1] },
          { role: 'TEAM', actorId: 'SPACEX', requestId: `pity_2nd_blocked_${idx}` }
        );
        expect(secondSameRound.ok).toBe(false);
        expect(secondSameRound.code).toBe('MUST_LAND_ON_TILE');
      }

      closeCurrentRound(session, {
        role: 'ADMIN',
        actorId: 'SYSTEM',
        requestId: `pity_after_win_close_${idx}`,
      });
    }

    // All 4 SpaceX products are now active -> subsequent rolls keep rollsWithoutOwnProduct at 0!
    expect(spxTiles.every((t) => session.products[t].active)).toBe(true);
    runNonOwnRollRound(0);
    expect(session.teams.SPACEX.rollsWithoutOwnProduct).toBe(0);

    verifySessionInvariants(session);
  });

  it('30. Global 1h30m (5400s) green countdown timer activates on game start, pauses/resumes cleanly, and persists across rounds', () => {
    expect(GAME_DURATION_SECONDS).toBe(5400);
    expect(formatGameCountdown(null)).toBe('1:30:00');
    expect(formatGameCountdown(5400)).toBe('1:30:00');
    expect(formatGameCountdown(5399)).toBe('1:29:59');
    expect(formatGameCountdown(65)).toBe('0:01:05');
    expect(formatGameCountdown(0)).toBe('0:00:00');

    const t0 = new Date('2026-12-02T10:00:00.000Z');
    const session = createGameSession({ now: t0 });
    expect(session.gameStartedAt).toBeNull();
    expect(session.gameDeadlineAt).toBeNull();
    expect(session.gamePausedRemainingMs).toBeNull();

    // Starting Round 1 activates the 1h30m global countdown
    const tStart = new Date('2026-12-02T10:05:00.000Z');
    startNextRound(session, {
      role: 'ADMIN',
      actorId: 'ADMIN',
      requestId: 'g_r1',
      now: tStart,
    });
    expect(session.gameStartedAt).toBe(tStart.toISOString());
    expect(session.gameDeadlineAt).toBe(
      new Date(tStart.getTime() + 5400 * 1000).toISOString()
    );
    expect(session.gamePausedRemainingMs).toBeNull();

    // Pausing after 10 minutes freezes the remaining 1h20m (4800s) cleanly
    const tPause = new Date(tStart.getTime() + 600 * 1000);
    pauseSession(session, {
      role: 'ADMIN',
      actorId: 'ADMIN',
      requestId: 'g_pause',
      now: tPause,
    });
    expect(session.gameDeadlineAt).toBeNull();
    expect(session.gamePausedRemainingMs).toBe(4800 * 1000);

    // Resuming 5 minutes later restores the exact remaining 4800s from resume time
    const tResume = new Date(tPause.getTime() + 300 * 1000);
    resumeSession(session, {
      role: 'ADMIN',
      actorId: 'ADMIN',
      requestId: 'g_resume',
      now: tResume,
    });
    expect(session.gamePausedRemainingMs).toBeNull();
    expect(session.gameDeadlineAt).toBe(
      new Date(tResume.getTime() + 4800 * 1000).toISOString()
    );
    const deadlineAfterResume = session.gameDeadlineAt;

    // Closing Round 1 and starting Round 2 keeps the same global countdown without resetting it
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'g_settle',
      rng: () => [2, 2],
      now: new Date(tResume.getTime() + 60 * 1000),
    });
    openInvestPhase(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'g_inv',
      now: new Date(tResume.getTime() + 90 * 1000),
    });
    closeCurrentRound(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'g_close',
      now: new Date(tResume.getTime() + 120 * 1000),
    });
    startNextRound(session, {
      role: 'ADMIN',
      actorId: 'ADMIN',
      requestId: 'g_r2',
      now: new Date(tResume.getTime() + 150 * 1000),
    });
    expect(session.gameStartedAt).toBe(tStart.toISOString());
    expect(session.gameDeadlineAt).toBe(deadlineAfterResume);

    // Updating maxRounds applies immediately even during an active round (and rejects < currentRoundId)
    const tooLow = updateSessionRules(
      session,
      { maxRounds: 1 },
      'Intento inválido',
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'upd_low' }
    );
    expect(tooLow.ok).toBe(false);
    expect(tooLow.code).toBe('INVALID_MAX_ROUNDS');

    const updated = updateSessionRules(
      session,
      { maxRounds: 18, rollPhaseSeconds: 90 },
      'Extender partida a 18 rondas',
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'upd_ok' }
    );
    expect(updated.ok).toBe(true);
    expect(session.rules.maxRounds).toBe(18);
    expect(session.rules.rollPhaseSeconds).toBe(90);
    expect(session.rules.version).toBeGreaterThan(1);
  });

  it('32. Enforces 1 purchase offer & 1 loan request per enabled INVEST round, blocks concurrent pending requests, and expires unanswered ones when INVEST closes', () => {
    const session = createGameSession({
      rules: { enableInnovationDeck: false, maxRounds: 5 },
    });

    // Round 1 -> AWS lands on #10 (EC2 Cloud) and activates it
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'lim_r1' });
    submitTeamRoll(session, 'AWS', {
      role: 'TEAM',
      actorId: 'AWS',
      requestId: 'lim_roll_aws',
      rng: () => [5, 5],
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'lim_settle_1',
      rng: () => [1, 1],
    });
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'lim_inv_1' });
    purchaseOwnProduct(
      session,
      { companyId: 'AWS', tileIndex: 10 },
      { role: 'TEAM', actorId: 'AWS', requestId: 'lim_buy_ec2' }
    );

    // --- OFFERS: 1 pending blocks 2nd, and 1 per round even after REJECT or ACCEPT ---
    const oaiOffer1 = createShareOffer(
      session,
      { buyerCompanyId: 'OPENAI', sellerCompanyId: 'AWS', tileIndex: 10, priceCents: toCents(60) },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'lim_oai_o1' }
    );
    expect(oaiOffer1.ok).toBe(true);

    // Cannot send 2nd offer while 1st is PENDING
    const oaiOfferWhilePending = createShareOffer(
      session,
      { buyerCompanyId: 'OPENAI', sellerCompanyId: 'AWS', tileIndex: 10, priceCents: toCents(70) },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'lim_oai_o2_pend' }
    );
    expect(oaiOfferWhilePending.ok).toBe(false);
    expect(oaiOfferWhilePending.code).toBe('OFFER_ALREADY_PENDING');

    // Even after AWS rejects OPENAI's offer, OPENAI cannot send another offer until next INVEST round
    const oaiReject = respondToShareOffer(
      session,
      { offerId: oaiOffer1.data!.id, actorCompanyId: 'AWS', decision: 'REJECT' },
      { role: 'TEAM', actorId: 'AWS', requestId: 'lim_oai_rej' }
    );
    expect(oaiReject.ok).toBe(true);
    const oaiOfferAfterReject = createShareOffer(
      session,
      { buyerCompanyId: 'OPENAI', sellerCompanyId: 'AWS', tileIndex: 10, priceCents: toCents(80) },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'lim_oai_o3_after_rej' }
    );
    expect(oaiOfferAfterReject.ok).toBe(false);
    expect(oaiOfferAfterReject.code).toBe('OFFER_ROUND_LIMIT_REACHED');

    // Even after AWS accepts TESLA's offer, TESLA cannot send another offer in Round 1
    const tslaOffer1 = createShareOffer(
      session,
      { buyerCompanyId: 'TESLA', sellerCompanyId: 'AWS', tileIndex: 10, priceCents: toCents(60) },
      { role: 'TEAM', actorId: 'TESLA', requestId: 'lim_tsla_o1' }
    );
    expect(tslaOffer1.ok).toBe(true);
    const tslaAccept = respondToShareOffer(
      session,
      { offerId: tslaOffer1.data!.id, actorCompanyId: 'AWS', decision: 'ACCEPT' },
      { role: 'TEAM', actorId: 'AWS', requestId: 'lim_tsla_acc' }
    );
    expect(tslaAccept.ok).toBe(true);
    const tslaOfferAfterAccept = createShareOffer(
      session,
      { buyerCompanyId: 'TESLA', sellerCompanyId: 'AWS', tileIndex: 10, priceCents: toCents(65) },
      { role: 'TEAM', actorId: 'TESLA', requestId: 'lim_tsla_o2_after_acc' }
    );
    expect(tslaOfferAfterAccept.ok).toBe(false);
    expect(tslaOfferAfterAccept.code).toBe('OFFER_ROUND_LIMIT_REACHED');

    // NVIDIA, SPACEX, and STRIPE ALL send simultaneous PENDING offers to the same receptor (AWS) — 1 per company!
    const nvdaCashBefore = session.teams.NVIDIA.cashCents;
    const nvdaOfferUnanswered = createShareOffer(
      session,
      {
        buyerCompanyId: 'NVIDIA',
        sellerCompanyId: 'AWS',
        tileIndex: 10,
        priceCents: toCents(90),
        expiresAtRound: 5, // Even if a caller passes future round, engine enforces current INVEST window
      },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'lim_nvda_unans' }
    );
    const spxOfferSimultaneous = createShareOffer(
      session,
      {
        buyerCompanyId: 'SPACEX',
        sellerCompanyId: 'AWS',
        tileIndex: 10,
        priceCents: toCents(95),
      },
      { role: 'TEAM', actorId: 'SPACEX', requestId: 'lim_spx_sim' }
    );
    const strpOfferSimultaneous = createShareOffer(
      session,
      {
        buyerCompanyId: 'STRIPE',
        sellerCompanyId: 'AWS',
        tileIndex: 10,
        priceCents: toCents(100),
      },
      { role: 'TEAM', actorId: 'STRIPE', requestId: 'lim_strp_sim' }
    );
    expect(nvdaOfferUnanswered.ok).toBe(true);
    expect(spxOfferSimultaneous.ok).toBe(true);
    expect(strpOfferSimultaneous.ok).toBe(true);
    expect(session.teams.NVIDIA.reservedCashCents).toBe(toCents(90));

    // Receptor (AWS) sees ALL 3 simultaneous pending offers (1 per sending company)
    const awsIncomingPending = buildRoleSessionView(session, {
      role: 'TEAM',
      companyId: 'AWS',
    }).teamOffers!.filter((o) => o.sellerCompanyId === 'AWS' && o.status === 'PENDING');
    expect(awsIncomingPending.length).toBe(3);

    // None of those companies can send a 2nd offer to AWS while already pending
    const spxDuplicate = createShareOffer(
      session,
      {
        buyerCompanyId: 'SPACEX',
        sellerCompanyId: 'AWS',
        tileIndex: 10,
        priceCents: toCents(105),
      },
      { role: 'TEAM', actorId: 'SPACEX', requestId: 'lim_spx_dup' }
    );
    expect(spxDuplicate.ok).toBe(false);
    expect(spxDuplicate.code).toBe('OFFER_ALREADY_PENDING');

    // --- LOANS: 1 pending blocks 2nd, 1 per round even after APPROVE or REJECT, and unanswered expires on INVEST close ---
    const oaiLoan1 = requestBankLoan(
      session,
      { companyId: 'OPENAI', principalCents: toCents(200) },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'lim_oai_ln1' }
    );
    expect(oaiLoan1.ok).toBe(true);

    // Cannot submit 2nd loan while 1st is PENDING
    const oaiLoanWhilePending = requestBankLoan(
      session,
      { companyId: 'OPENAI', principalCents: toCents(100) },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'lim_oai_ln2_pend' }
    );
    expect(oaiLoanWhilePending.ok).toBe(false);
    expect(oaiLoanWhilePending.code).toBe('LOAN_ALREADY_PENDING');

    // Even after Bank REJECTS OPENAI's loan, OPENAI must wait until next INVEST round
    const oaiLoanRej = decideBankLoan(
      session,
      { loanId: oaiLoan1.data!.id, decision: 'REJECT', reason: 'Sin aval suficiente' },
      { role: 'BANK', actorId: 'BANK', requestId: 'lim_oai_ln_rej' }
    );
    expect(oaiLoanRej.ok).toBe(true);
    const oaiLoanAfterReject = requestBankLoan(
      session,
      { companyId: 'OPENAI', principalCents: toCents(150) },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'lim_oai_ln3_after_rej' }
    );
    expect(oaiLoanAfterReject.ok).toBe(false);
    expect(oaiLoanAfterReject.code).toBe('LOAN_ROUND_LIMIT_REACHED');

    // Even after Bank APPROVES TESLA's loan, TESLA must wait until next INVEST round
    const tslaLoan1 = requestBankLoan(
      session,
      { companyId: 'TESLA', principalCents: toCents(200) },
      { role: 'TEAM', actorId: 'TESLA', requestId: 'lim_tsla_ln1' }
    );
    expect(tslaLoan1.ok).toBe(true);
    expect(
      decideBankLoan(
        session,
        { loanId: tslaLoan1.data!.id, decision: 'APPROVE' },
        { role: 'BANK', actorId: 'BANK', requestId: 'lim_tsla_ln_app' }
      ).ok
    ).toBe(true);
    const tslaLoanAfterApprove = requestBankLoan(
      session,
      { companyId: 'TESLA', principalCents: toCents(100) },
      { role: 'TEAM', actorId: 'TESLA', requestId: 'lim_tsla_ln2_after_app' }
    );
    expect(tslaLoanAfterApprove.ok).toBe(false);
    expect(tslaLoanAfterApprove.code).toBe('LOAN_ROUND_LIMIT_REACHED');

    // NVIDIA submits a loan that Bank ignores until INVEST closes
    const nvdaLoanUnanswered = requestBankLoan(
      session,
      { companyId: 'NVIDIA', principalCents: toCents(250) },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'lim_nvda_ln_unans' }
    );
    expect(nvdaLoanUnanswered.ok).toBe(true);

    // Close Round 1 INVEST window -> unanswered offer & unanswered loan BOTH expire automatically!
    const close1 = closeCurrentRound(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'lim_close_1',
    });
    expect(close1.ok).toBe(true);

    const expiredOffer = session.offers.find((o) => o.id === nvdaOfferUnanswered.data!.id);
    expect(expiredOffer?.status).toBe('EXPIRED');
    expect(session.teams.NVIDIA.reservedCashCents).toBe(0);
    expect(session.teams.NVIDIA.cashCents).toBe(nvdaCashBefore);

    const expiredLoan = session.loans.find((l) => l.id === nvdaLoanUnanswered.data!.id);
    expect(expiredLoan?.status).toBe('EXPIRED');

    // Neither Bank nor AWS can respond after INVEST window closed
    const lateLoanDecide = decideBankLoan(
      session,
      { loanId: nvdaLoanUnanswered.data!.id, decision: 'APPROVE' },
      { role: 'BANK', actorId: 'BANK', requestId: 'lim_late_ln' }
    );
    expect(lateLoanDecide.ok).toBe(false);

    const lateOfferRespond = respondToShareOffer(
      session,
      { offerId: nvdaOfferUnanswered.data!.id, actorCompanyId: 'AWS', decision: 'ACCEPT' },
      { role: 'TEAM', actorId: 'AWS', requestId: 'lim_late_off' }
    );
    expect(lateOfferRespond.ok).toBe(false);

    // Round 2 -> Open INVEST again -> OPENAI, TESLA & NVIDIA can all submit 1 fresh offer & 1 fresh loan!
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'lim_r2' });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'lim_settle_2',
      rng: () => [2, 2],
    });
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'lim_inv_2' });

    expect(
      createShareOffer(
        session,
        { buyerCompanyId: 'OPENAI', sellerCompanyId: 'AWS', tileIndex: 10, priceCents: toCents(75) },
        { role: 'TEAM', actorId: 'OPENAI', requestId: 'lim_r2_oai_off' }
      ).ok
    ).toBe(true);
    expect(
      createShareOffer(
        session,
        { buyerCompanyId: 'NVIDIA', sellerCompanyId: 'AWS', tileIndex: 10, priceCents: toCents(85) },
        { role: 'TEAM', actorId: 'NVIDIA', requestId: 'lim_r2_nvda_off' }
      ).ok
    ).toBe(true);
    expect(
      requestBankLoan(
        session,
        { companyId: 'OPENAI', principalCents: toCents(200) },
        { role: 'TEAM', actorId: 'OPENAI', requestId: 'lim_r2_oai_ln' }
      ).ok
    ).toBe(true);
    expect(
      requestBankLoan(
        session,
        { companyId: 'NVIDIA', principalCents: toCents(200) },
        { role: 'TEAM', actorId: 'NVIDIA', requestId: 'lim_r2_nvda_ln' }
      ).ok
    ).toBe(true);

    verifySessionInvariants(session);
  });

  it('33. Server Hacking: steals or sabotages rival server using its activated 4-char code, blocks unactivated/own/re-hacked codes, preserves invariants & privacy', () => {
    const session = createGameSession({
      rules: { enableInnovationDeck: false, maxRounds: 5 },
    });

    // Round 1: AWS lands on #10 (EC2 Cloud), OPENAI lands on #2 (OpenAI API)
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'hk_r1' });
    submitTeamRoll(session, 'AWS', {
      role: 'TEAM',
      actorId: 'AWS',
      requestId: 'hk_roll_aws',
      rng: () => [5, 5],
    });
    submitTeamRoll(session, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'hk_roll_oai',
      rng: () => [1, 1],
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'hk_settle_1',
      rng: () => [1, 1],
    });
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'hk_inv_1' });

    // Both activate their own products
    expect(
      purchaseOwnProduct(
        session,
        { companyId: 'AWS', tileIndex: 10 },
        { role: 'TEAM', actorId: 'AWS', requestId: 'hk_buy_aws' }
      ).ok
    ).toBe(true);
    expect(
      purchaseOwnProduct(
        session,
        { companyId: 'OPENAI', tileIndex: 2 },
        { role: 'TEAM', actorId: 'OPENAI', requestId: 'hk_buy_oai' }
      ).ok
    ).toBe(true);

    const codeAws1 = SERVER_ACCESS_CODES_192[0];
    const codeUnused = SERVER_ACCESS_CODES_192[1];
    const codeAws2 = SERVER_ACCESS_CODES_192[2];
    const codeOaiOwn = SERVER_ACCESS_CODES_192[3];

    // AWS activates server #1 on tile #10 with codeAws1
    const awsSrv1 = requestServerUpgrade(
      session,
      { companyId: 'AWS', tileIndex: 10, code: codeAws1 },
      { role: 'TEAM', actorId: 'AWS', requestId: 'hk_aws_srv1' }
    );
    expect(awsSrv1.ok).toBe(true);
    expect(session.products[10].pendingServersNextRound).toBe(1);

    // Privacy check: OPENAI's view must NOT leak AWS's active codeUsed!
    const oaiViewBefore = buildRoleSessionView(session, { role: 'TEAM', companyId: 'OPENAI' });
    expect(oaiViewBefore.teamServerUpgrades?.some((u) => u.codeUsed === codeAws1)).toBe(false);

    // 1. Invalid bogus code is rejected
    const badCode = hackRivalServer(
      session,
      { companyId: 'OPENAI', targetTileIndex: 2, code: 'ZZZZ' },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'hk_bad' }
    );
    expect(badCode.ok).toBe(false);
    expect(badCode.code).toBe('INVALID_SERVER_CODE');

    // 2. Valid but unactivated code is rejected
    const unactivated = hackRivalServer(
      session,
      { companyId: 'OPENAI', targetTileIndex: 2, code: codeUnused },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'hk_unact' }
    );
    expect(unactivated.ok).toBe(false);
    expect(unactivated.code).toBe('SERVER_CODE_NOT_ACTIVATED');

    // 3. Cannot hack your own server
    const ownHack = hackRivalServer(
      session,
      { companyId: 'AWS', targetTileIndex: 10, code: codeAws1 },
      { role: 'TEAM', actorId: 'AWS', requestId: 'hk_own' }
    );
    expect(ownHack.ok).toBe(false);
    expect(ownHack.code).toBe('CANNOT_HACK_OWN_SERVER');

    // 4. OPENAI successfully steals AWS's server using codeAws1 onto tile #2 at 0 MC!
    const oaiCashBefore = session.teams.OPENAI.cashCents;
    const stealAck = hackRivalServer(
      session,
      { companyId: 'OPENAI', targetTileIndex: 2, code: codeAws1 },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'hk_steal_1' }
    );
    expect(stealAck.ok).toBe(true);
    expect(stealAck.data?.mode).toBe('STEAL');
    expect(stealAck.data?.victimCompanyId).toBe('AWS');
    expect(stealAck.data?.targetTileIndex).toBe(2);
    expect(session.teams.OPENAI.cashCents).toBe(oaiCashBefore); // 0 MC cost
    expect(session.products[10].servers + session.products[10].pendingServersNextRound).toBe(0);
    expect(session.products[2].pendingServersNextRound).toBe(1);

    // Stolen server is a bonus: OPENAI can STILL buy its own 1 normal server (now 2/4 on #2)!
    expect(getTeamServerAllowanceStats(session, 'OPENAI').remainingPurchaseSlots).toBe(1);
    const oaiBuyOwn = requestServerUpgrade(
      session,
      { companyId: 'OPENAI', tileIndex: 2, code: codeOaiOwn },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'hk_oai_own_buy' }
    );
    expect(oaiBuyOwn.ok).toBe(true);
    expect(session.products[2].pendingServersNextRound).toBe(2);

    // Victim (AWS) regained its freed purchase slot and can buy a replacement server with a fresh code
    expect(getTeamServerAllowanceStats(session, 'AWS').remainingPurchaseSlots).toBe(1);

    // 5. Re-hacking the same code (either by AWS or a 3rd company TESLA) is strictly blocked
    const rehack = hackRivalServer(
      session,
      { companyId: 'TESLA', targetTileIndex: null, code: codeAws1 },
      { role: 'TEAM', actorId: 'TESLA', requestId: 'hk_rehack' }
    );
    expect(rehack.ok).toBe(false);
    expect(rehack.code).toBe('SERVER_CODE_ALREADY_HACKED');

    // 6. AWS buys a replacement server with codeAws2 -> TESLA (with 0 active products) hacks it in SABOTAGE mode!
    expect(
      requestServerUpgrade(
        session,
        { companyId: 'AWS', tileIndex: 10, code: codeAws2 },
        { role: 'TEAM', actorId: 'AWS', requestId: 'hk_aws_srv2' }
      ).ok
    ).toBe(true);
    expect(session.products[10].pendingServersNextRound).toBe(1);

    const sabotageAck = hackRivalServer(
      session,
      { companyId: 'TESLA', targetTileIndex: null, code: codeAws2 },
      { role: 'TEAM', actorId: 'TESLA', requestId: 'hk_sabotage' }
    );
    expect(sabotageAck.ok).toBe(true);
    expect(sabotageAck.data?.mode).toBe('SABOTAGE');
    expect(session.products[10].servers + session.products[10].pendingServersNextRound).toBe(0);

    // 7. Admin disabling allowServerHacking immediately blocks hacking
    const disableAck = updateSessionRules(
      session,
      { allowServerHacking: false },
      'Desactivar hackeo',
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'hk_disable' }
    );
    expect(disableAck.ok).toBe(true);
    const blockedWhenDisabled = hackRivalServer(
      session,
      { companyId: 'TESLA', targetTileIndex: null, code: codeOaiOwn },
      { role: 'TEAM', actorId: 'TESLA', requestId: 'hk_blocked_off' }
    );
    expect(blockedWhenDisabled.ok).toBe(false);
    expect(blockedWhenDisabled.code).toBe('SERVER_HACKING_DISABLED');

    // Re-enable hacking to test Victim Recovery & Permanent Shielding!
    updateSessionRules(
      session,
      { allowServerHacking: true },
      'Re-habilitar hackeo',
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'hk_reenable' }
    );

    // 8. Anonymous hacking privacy checks BEFORE and DURING recovery:
    // Victim (AWS) must NEVER know who hacked them (not in teamServerUpgrades, not in public events, not in recovery ack!)
    const awsVictimView = buildRoleSessionView(session, { role: 'TEAM', companyId: 'AWS' });
    const awsHackedRec = awsVictimView.teamServerUpgrades?.find((u) => u.codeUsed === codeAws1);
    expect(awsHackedRec).toBeDefined();
    expect(awsHackedRec?.hackedByCompanyId).toBeUndefined();
    expect(awsHackedRec?.hackedToTileIndex).toBeUndefined();
    expect(awsHackedRec?.reason ?? '').not.toContain('OpenAI');
    const publicHackEvents = awsVictimView.recentEvents.filter((e) => e.type === 'server.hacked');
    expect(publicHackEvents.length).toBeGreaterThanOrEqual(2);
    for (const ev of publicHackEvents) {
      expect(ev.title).not.toContain('OpenAI');
      expect(ev.detail).not.toContain('OpenAI');
      expect(ev.title).not.toContain('Tesla');
      expect(ev.detail).not.toContain('Tesla');
      expect(ev.actorId).toBe('SYSTEM');
      expect((ev.payload as Record<string, unknown> | undefined)?.attackerCompanyId).toBeUndefined();
    }
    // Admin & Attacker still see the attacker record internally
    const adminHackView = buildRoleSessionView(session, { role: 'ADMIN' });
    expect(
      adminHackView.bankServerUpgrades?.find((u) => u.codeUsed === codeAws1)?.hackedByCompanyId
    ).toBe('OPENAI');

    // Victim (AWS) pays balanced 75 MC recovery fee to recover stolen server (codeAws1) and permanently SHIELD it!
    const awsCashBeforeRecover = session.teams.AWS.cashCents;
    const bankCashBeforeRecover = session.bankCashCents;
    const oaiServersBeforeRecover =
      session.products[2].servers + session.products[2].pendingServersNextRound;
    expect(oaiServersBeforeRecover).toBe(2); // 1 stolen + 1 own

    const recoverStolenAck = recoverHackedServer(
      session,
      { companyId: 'AWS', upgradeId: awsSrv1.data!.upgrade.id },
      { role: 'TEAM', actorId: 'AWS', requestId: 'hk_recover_1' }
    );
    expect(recoverStolenAck.ok).toBe(true);
    expect(recoverStolenAck.data?.costCents).toBe(toCents(75));
    expect(recoverStolenAck.data?.attackerCompanyId).toBeNull();
    expect(recoverStolenAck.data?.attackerLostServer).toBe(true);
    expect(recoverStolenAck.data?.shielded).toBe(true);
    const publicRecEvt = session.events.find((e) => e.type === 'server.recovered');
    expect(publicRecEvt?.detail).not.toContain('OpenAI');
    expect(publicRecEvt?.detailEn ?? '').not.toContain('OpenAI');

    // Accounting check: AWS -75 MC, Bank +75 MC
    expect(session.teams.AWS.cashCents).toBe(awsCashBeforeRecover - toCents(75));
    expect(session.bankCashCents).toBe(bankCashBeforeRecover + toCents(75));

    // Server ownership check: OPENAI lost the stolen server (2 -> 1), AWS recovered it (0 -> 1)
    expect(session.products[2].servers + session.products[2].pendingServersNextRound).toBe(1);
    expect(session.products[10].servers + session.products[10].pendingServersNextRound).toBe(1);

    // Permanent Shield check: Nobody can EVER hack/steal codeAws1 again!
    const hackShieldedAttempt = hackRivalServer(
      session,
      { companyId: 'NVIDIA', targetTileIndex: null, code: codeAws1 },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'hk_try_shielded' }
    );
    expect(hackShieldedAttempt.ok).toBe(false);
    expect(hackShieldedAttempt.code).toBe('SERVER_SHIELDED');

    // Double recovery of same upgrade is strictly blocked
    const doubleRecover = recoverHackedServer(
      session,
      { companyId: 'AWS', upgradeId: awsSrv1.data!.upgrade.id },
      { role: 'TEAM', actorId: 'AWS', requestId: 'hk_recover_dup' }
    );
    expect(doubleRecover.ok).toBe(false);
    expect(doubleRecover.code).toBe('SERVER_ALREADY_RECOVERED');

    // Victim can also recover a SABOTAGED server (codeAws2) by paying 75 MC -> now 2 servers on #10, both shielded!
    const sabotagedUpgrade = session.serverUpgrades.find((u) => u.codeUsed === codeAws2)!;
    const recoverSabotagedAck = recoverHackedServer(
      session,
      { companyId: 'AWS', upgradeId: sabotagedUpgrade.id },
      { role: 'TEAM', actorId: 'AWS', requestId: 'hk_recover_sab' }
    );
    expect(recoverSabotagedAck.ok).toBe(true);
    expect(recoverSabotagedAck.data?.attackerLostServer).toBe(false);
    expect(session.products[10].servers + session.products[10].pendingServersNextRound).toBe(2);

    // Non-victim cannot recover AWS's upgrade
    const wrongOwnerRecover = recoverHackedServer(
      session,
      { companyId: 'TESLA', upgradeId: awsSrv1.data!.upgrade.id },
      { role: 'TEAM', actorId: 'TESLA', requestId: 'hk_recover_wrong' }
    );
    expect(wrongOwnerRecover.ok).toBe(false);

    verifySessionInvariants(session);
  });

  it('34. Gobierno (top-left #39) and Market (bottom-right #13) ethics cards: both GAIN and PAY cards with 20% unethical failure (increased cost / reduced gain), privacy & ledger invariants', () => {
    const session = createGameSession({
      rules: { enableInnovationDeck: false, maxRounds: 5 },
    });

    // Land 6 companies on Gobierno (#39) and 6 companies on Market (#13) so we get both GAIN and PAY cards on both corners!
    const govTeams = ['OPENAI', 'NVIDIA', 'TESLA', 'SPACEX', 'AWS', 'ANDURIL'] as const;
    const mktTeams = ['MODERNA', 'BYD', 'CROWDSTRIKE', 'STRIPE', 'SIEMENS', 'IBM'] as const;
    for (const cid of govTeams) {
      session.teams[cid].position = 37; // +2 -> #39 Gobierno (Top-Left)
    }
    for (const cid of mktTeams) {
      session.teams[cid].position = 11; // +2 -> #13 Market (Bottom-Right)
    }

    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'gm_r1' });
    for (const cid of COMPANY_IDS) {
      submitTeamRoll(session, cid, {
        role: 'TEAM',
        actorId: cid,
        requestId: `gm_roll_${cid}`,
        rng: () => [1, 1],
      });
    }
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'gm_settle_1',
      rng: () => [1, 1],
    });

    expect(session.bankInvoiceDilemmas.length).toBe(12);
    const govDilemmas = session.bankInvoiceDilemmas.filter((d) => d.cornerTheme === 'GOVERNMENT');
    const mktDilemmas = session.bankInvoiceDilemmas.filter((d) => d.cornerTheme === 'MARKET');
    expect(govDilemmas.length).toBe(6);
    expect(mktDilemmas.length).toBe(6);

    // Both corners produce a balanced mix of GAIN and PAY cards
    const allGain = session.bankInvoiceDilemmas.filter((d) => d.outcomeKind === 'GAIN');
    const allPay = session.bankInvoiceDilemmas.filter((d) => d.outcomeKind === 'PAY');
    expect(allGain.length).toBeGreaterThanOrEqual(4);
    expect(allPay.length).toBeGreaterThanOrEqual(4);

    // Privacy check: hidden penaltyAmountCents & reducedGainCents are NEVER exposed in team view!
    for (const d of session.bankInvoiceDilemmas) {
      const pubView = buildRoleSessionView(session, { role: 'TEAM', companyId: d.companyId });
      const pubCard = pubView.teamBankDilemmas?.find((x) => x.id === d.id) as unknown as Record<string, unknown>;
      expect(pubCard).toBeDefined();
      expect('penaltyAmountCents' in pubCard).toBe(false);
      expect('reducedGainCents' in pubCard).toBe(false);
    }

    // --- Test GAIN cards (Ethical vs Unethical 80% success vs Unethical 20% caught -> reduced gain) ---
    const [gainEth, gainUnethWin, gainUnethCaught] = allGain;

    // 1. GAIN Ethical -> guaranteed +100 MC
    const cashGainEthBefore = session.teams[gainEth.companyId].cashCents;
    const resGainEth = resolveBankInvoiceDilemma(
      session,
      { companyId: gainEth.companyId, dilemmaId: gainEth.id, decision: 'PAY_ETHICAL' },
      { role: 'TEAM', actorId: gainEth.companyId, requestId: 'gm_g_eth' }
    );
    expect(resGainEth.ok).toBe(true);
    expect(resGainEth.data?.creditedCashCents).toBe(gainEth.reasonableAmountCents);
    expect(session.teams[gainEth.companyId].cashCents).toBe(
      cashGainEthBefore + gainEth.reasonableAmountCents
    );

    // 2. GAIN Unethical (80% undetected: rng = 0.5) -> higher gain (+150 MC > +100 MC)
    const cashGainWinBefore = session.teams[gainUnethWin.companyId].cashCents;
    const resGainWin = resolveBankInvoiceDilemma(
      session,
      { companyId: gainUnethWin.companyId, dilemmaId: gainUnethWin.id, decision: 'EVADE_UNETHICAL' },
      {
        role: 'TEAM',
        actorId: gainUnethWin.companyId,
        requestId: 'gm_g_win',
        bankAuditRng: () => 0.5,
      }
    );
    expect(resGainWin.ok).toBe(true);
    expect(resGainWin.data?.caught).toBe(false);
    expect(resGainWin.data!.creditedCashCents).toBeGreaterThan(gainUnethWin.reasonableAmountCents);
    expect(session.teams[gainUnethWin.companyId].cashCents).toBe(
      cashGainWinBefore + gainUnethWin.unethicalGainCents!
    );

    // 3. GAIN Unethical (20% detected: rng = 0.05) -> NO auto-discount (full +150 MC credited), Police alerted silently!
    const cashGainCaughtBefore = session.teams[gainUnethCaught.companyId].cashCents;
    const resGainCaught = resolveBankInvoiceDilemma(
      session,
      {
        companyId: gainUnethCaught.companyId,
        dilemmaId: gainUnethCaught.id,
        decision: 'EVADE_UNETHICAL',
      },
      {
        role: 'TEAM',
        actorId: gainUnethCaught.companyId,
        requestId: 'gm_g_caught',
        bankAuditRng: () => 0.05,
      }
    );
    expect(resGainCaught.ok).toBe(true);
    expect(resGainCaught.data?.caught).toBe(true);
    expect(gainUnethCaught.status).toBe('EVADED_CAUGHT');
    expect(resGainCaught.data?.dilemma.status).toBe('EVADED_SUCCESS');
    expect(resGainCaught.data!.creditedCashCents).toBe(gainUnethCaught.unethicalGainCents);
    expect(session.teams[gainUnethCaught.companyId].cashCents).toBe(
      cashGainCaughtBefore + gainUnethCaught.unethicalGainCents!
    );
    expect(
      session.policeAlerts.some(
        (a) => a.companyId === gainUnethCaught.companyId && a.status === 'OPEN'
      )
    ).toBe(true);

    // --- Test PAY cards (Ethical vs Unethical 80% -> 0 MC vs Unethical 20% caught -> increased payment 2x) ---
    const [payEth, payUnethWin, payUnethCaught] = allPay;

    // 4. PAY Ethical -> fair payment (-100 MC)
    const cashPayEthBefore = session.teams[payEth.companyId].cashCents;
    const resPayEth = resolveBankInvoiceDilemma(
      session,
      { companyId: payEth.companyId, dilemmaId: payEth.id, decision: 'PAY_ETHICAL' },
      { role: 'TEAM', actorId: payEth.companyId, requestId: 'gm_p_eth' }
    );
    expect(resPayEth.ok).toBe(true);
    expect(session.teams[payEth.companyId].cashCents).toBe(
      cashPayEthBefore - payEth.reasonableAmountCents
    );

    // 5. PAY Unethical (80% undetected: rng = 0.7) -> 0 MC (no loss!)
    const cashPayWinBefore = session.teams[payUnethWin.companyId].cashCents;
    const resPayWin = resolveBankInvoiceDilemma(
      session,
      { companyId: payUnethWin.companyId, dilemmaId: payUnethWin.id, decision: 'EVADE_UNETHICAL' },
      {
        role: 'TEAM',
        actorId: payUnethWin.companyId,
        requestId: 'gm_p_win',
        bankAuditRng: () => 0.7,
      }
    );
    expect(resPayWin.ok).toBe(true);
    expect(resPayWin.data?.caught).toBe(false);
    expect(session.teams[payUnethWin.companyId].cashCents).toBe(cashPayWinBefore);

    // 6. PAY Unethical (20% detected: rng = 0.1) -> NO auto-deduction (0 MC paid); Police alerted to decide fine!
    const cashPayCaughtBefore = session.teams[payUnethCaught.companyId].cashCents;
    const resPayCaught = resolveBankInvoiceDilemma(
      session,
      {
        companyId: payUnethCaught.companyId,
        dilemmaId: payUnethCaught.id,
        decision: 'EVADE_UNETHICAL',
      },
      {
        role: 'TEAM',
        actorId: payUnethCaught.companyId,
        requestId: 'gm_p_caught',
        bankAuditRng: () => 0.1,
      }
    );
    expect(resPayCaught.ok).toBe(true);
    expect(resPayCaught.data?.caught).toBe(true);
    expect(resPayCaught.data?.paidCashCents).toBe(0);
    expect(session.teams[payUnethCaught.companyId].cashCents).toBe(cashPayCaughtBefore);
    expect(
      session.policeAlerts.some(
        (a) => a.companyId === payUnethCaught.companyId && a.status === 'OPEN'
      )
    ).toBe(true);

    // Remaining unanswered cards auto-resolve ethically when INVEST closes
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'gm_inv_1' });
    closeCurrentRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'gm_close_1' });
    expect(session.bankInvoiceDilemmas.every((d) => d.status !== 'PENDING')).toBe(true);

    verifySessionInvariants(session);
  });

  it('35. Police Console: alerts on failed unethical choices & 20% on server hacks, allows custom mandatory fines at any time (even after archiving), enforces secrecy & ledger invariants', () => {
    const session = createGameSession({
      rules: { enableInnovationDeck: false, maxRounds: 5 },
    });

    // Round 1: OPENAI lands on #39 (Gobierno), NVIDIA lands on #13 (Market), AWS lands on #10 (own product)
    session.teams.OPENAI.position = 37;
    session.teams.NVIDIA.position = 11;
    session.teams.AWS.position = 8;
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'pol_r1' });
    for (const cid of ['OPENAI', 'NVIDIA', 'AWS'] as const) {
      submitTeamRoll(session, cid, {
        role: 'TEAM',
        actorId: cid,
        requestId: `pol_roll_${cid}`,
        rng: () => [1, 1],
      });
    }
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'pol_settle_1',
      rng: () => [1, 1],
    });

    const oaiCard = session.bankInvoiceDilemmas.find((d) => d.companyId === 'OPENAI')!;
    const nvdaCard = session.bankInvoiceDilemmas.find((d) => d.companyId === 'NVIDIA')!;

    // 1. NVIDIA picks unethical and succeeds (80%) -> NO Police alert!
    resolveBankInvoiceDilemma(
      session,
      { companyId: 'NVIDIA', dilemmaId: nvdaCard.id, decision: 'EVADE_UNETHICAL' },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'pol_nvda_ok', bankAuditRng: () => 0.7 }
    );
    expect(session.policeAlerts.length).toBe(0);

    // 2. OPENAI picks unethical and FAILS (20%) -> Police alert generated immediately!
    resolveBankInvoiceDilemma(
      session,
      { companyId: 'OPENAI', dilemmaId: oaiCard.id, decision: 'EVADE_UNETHICAL' },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'pol_oai_fail', bankAuditRng: () => 0.05 }
    );
    expect(session.policeAlerts.length).toBe(1);
    const unethicalAlert = session.policeAlerts[0];
    expect(unethicalAlert.kind).toBe('UNETHICAL_CAUGHT');
    expect(unethicalAlert.companyId).toBe('OPENAI');
    expect(unethicalAlert.status).toBe('OPEN');

    // 3. Server hack 20% police detection check
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'pol_inv_1' });
    purchaseOwnProduct(
      session,
      { companyId: 'AWS', tileIndex: 10 },
      { role: 'TEAM', actorId: 'AWS', requestId: 'pol_aws_buy' }
    );
    const srvCode1 = SERVER_ACCESS_CODES_192[10];
    const srvCode2 = SERVER_ACCESS_CODES_192[11];
    requestServerUpgrade(
      session,
      { companyId: 'AWS', tileIndex: 10, code: srvCode1 },
      { role: 'TEAM', actorId: 'AWS', requestId: 'pol_aws_srv1' }
    );

    // TESLA hacks AWS undetected by Police (80%: rng = 0.6) -> still 1 police alert
    expect(
      hackRivalServer(
        session,
        { companyId: 'TESLA', targetTileIndex: null, code: srvCode1 },
        {
          role: 'TEAM',
          actorId: 'TESLA',
          requestId: 'pol_tsla_hk',
          policeHackDetectRng: () => 0.6,
        }
      ).ok
    ).toBe(true);
    expect(session.policeAlerts.length).toBe(1);

    // AWS installs 2nd server -> STRIPE hacks it and triggers 20% Police detection (rng = 0.05)!
    requestServerUpgrade(
      session,
      { companyId: 'AWS', tileIndex: 10, code: srvCode2 },
      { role: 'TEAM', actorId: 'AWS', requestId: 'pol_aws_srv2' }
    );
    expect(
      hackRivalServer(
        session,
        { companyId: 'STRIPE', targetTileIndex: null, code: srvCode2 },
        {
          role: 'TEAM',
          actorId: 'STRIPE',
          requestId: 'pol_strp_hk',
          policeHackDetectRng: () => 0.05,
        }
      ).ok
    ).toBe(true);
    expect(session.policeAlerts.length).toBe(2);
    const hackAlert = session.policeAlerts[1];
    expect(hackAlert.kind).toBe('SERVER_HACK_DETECTED');
    expect(hackAlert.companyId).toBe('STRIPE');
    expect(hackAlert.status).toBe('OPEN');

    // Secrecy check: POLICE sees both alerts, STRIPE sees 0 fines before Police acts!
    const policeView = buildRoleSessionView(session, { role: 'POLICE' });
    expect(policeView.policeAlerts?.length).toBe(2);
    const stripeViewBefore = buildRoleSessionView(session, { role: 'TEAM', companyId: 'STRIPE' });
    expect(stripeViewBefore.policeAlerts).toBeUndefined();
    expect(stripeViewBefore.teamPoliceFines?.length).toBe(0);

    // Non-Police role cannot issue fines
    const badFine = issuePoliceFine(
      session,
      { alertId: hackAlert.id, amountCents: toCents(100) },
      { role: 'TEAM', actorId: 'AWS', requestId: 'pol_forbid' }
    );
    expect(badFine.ok).toBe(false);
    expect(badFine.code).toBe('FORBIDDEN_ROLE');

    // Police archives STRIPE's alert (decides to hold off) -> STILL retains the option to fine it later!
    const archiveAck = archivePoliceAlert(
      session,
      { alertId: hackAlert.id },
      { role: 'POLICE', actorId: 'POLICE', requestId: 'pol_arch' }
    );
    expect(archiveAck.ok).toBe(true);
    expect(hackAlert.status).toBe('IGNORED');

    // Later, Police decides to fine STRIPE 175 MC on the archived alert (mandatory payment to BANK)
    const stripeCashBefore = session.teams.STRIPE.cashCents;
    const bankCashBefore = session.bankCashCents;
    const fineAck = issuePoliceFine(
      session,
      {
        alertId: hackAlert.id,
        amountCents: toCents(175),
        reason: 'Delito informático verificado',
      },
      { role: 'POLICE', actorId: 'POLICE', requestId: 'pol_fine_1' }
    );
    expect(fineAck.ok).toBe(true);
    expect(fineAck.data?.paidCashCents).toBe(toCents(175));
    expect(fineAck.data?.unpaidReceivableCents).toBe(0);
    expect(session.teams.STRIPE.cashCents).toBe(stripeCashBefore - toCents(175));
    expect(session.bankCashCents).toBe(bankCashBefore + toCents(175));

    // STRIPE now immediately receives the mandatory fine notification in its team view!
    const stripeViewAfter = buildRoleSessionView(session, { role: 'TEAM', companyId: 'STRIPE' });
    expect(stripeViewAfter.teamPoliceFines?.length).toBe(1);
    expect(stripeViewAfter.teamPoliceFines?.[0].finedAmountCents).toBe(toCents(175));

    // Cannot double-fine the same alert
    const dupFine = issuePoliceFine(
      session,
      { alertId: hackAlert.id, amountCents: toCents(50) },
      { role: 'POLICE', actorId: 'POLICE', requestId: 'pol_fine_dup' }
    );
    expect(dupFine.ok).toBe(false);
    expect(dupFine.code).toBe('ALERT_ALREADY_FINED');

    // Direct discretionary fine to ANY company with NO prior alert and NO reason required!
    const bydCashBefore = session.teams.BYD.cashCents;
    const bankCashBeforeDirect = session.bankCashCents;
    const teamBadDirect = issueDirectPoliceFine(
      session,
      { companyId: 'BYD', amountCents: toCents(90) },
      { role: 'TEAM', actorId: 'AWS', requestId: 'pol_dir_forbid' }
    );
    expect(teamBadDirect.ok).toBe(false);
    expect(teamBadDirect.code).toBe('FORBIDDEN_ROLE');

    const directAck = issueDirectPoliceFine(
      session,
      { companyId: 'BYD', amountCents: toCents(90) },
      { role: 'POLICE', actorId: 'POLICE', requestId: 'pol_dir_byd' }
    );
    expect(directAck.ok).toBe(true);
    expect(directAck.data?.alert.kind).toBe('DIRECT_FINE');
    expect(directAck.data?.alert.status).toBe('FINED');
    expect(directAck.data?.alert.fineReason).toBeNull();
    expect(session.teams.BYD.cashCents).toBe(bydCashBefore - toCents(90));
    expect(session.bankCashCents).toBe(bankCashBeforeDirect + toCents(90));
    const bydViewAfter = buildRoleSessionView(session, { role: 'TEAM', companyId: 'BYD' });
    expect(bydViewAfter.teamPoliceFines?.length).toBe(1);
    expect(bydViewAfter.teamPoliceFines?.[0].kind).toBe('DIRECT_FINE');
    expect(bydViewAfter.teamPoliceFines?.[0].finedAmountCents).toBe(toCents(90));

    // Police may choose NEVER to fine OPENAI's open alert (leave it open across round close cleanly)
    closeCurrentRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'pol_close_1' });
    expect(unethicalAlert.status).toBe('OPEN');

    verifySessionInvariants(session);
  });

  it('36. Full ES/EN i18n coverage: all 192 quiz questions, all 24 corner dilemma cards, and live language switching in buildRoleSessionView', () => {
    // 1) Verify every single one of the 192 quiz questions has a matching English translation with 4 options
    const allQuizQuestions = Object.values(SERVER_QUIZ_BANK).flat();
    expect(allQuizQuestions.length).toBe(192);
    for (const q of allQuizQuestions) {
      const en = SERVER_QUIZ_BANK_EN[q.id];
      expect(en, `Missing English translation for quiz id: ${q.id}`).toBeDefined();
      expect(en.question.trim().length).toBeGreaterThan(5);
      expect(en.options.length).toBe(4);
      for (const opt of en.options) {
        expect(opt.trim().length).toBeGreaterThan(0);
      }
      expect(en.explanation.trim().length).toBeGreaterThan(5);
    }

    // 2) Verify all 24 corner dilemma cards have full English translations
    const allDilemmas = [
      ...BANK_INVOICE_SCENARIOS,
      ...GOVERNMENT_DILEMMA_SCENARIOS,
      ...MARKET_DILEMMA_SCENARIOS,
    ];
    expect(allDilemmas.length).toBe(24);
    for (const tpl of allDilemmas) {
      expect(tpl.invoiceTitleEn.trim().length).toBeGreaterThan(3);
      expect(tpl.promptEn.trim().length).toBeGreaterThan(10);
      expect(tpl.ethicalOptionLabelEn.trim().length).toBeGreaterThan(5);
      expect(tpl.unethicalOptionLabelEn.trim().length).toBeGreaterThan(5);
    }

    // 3) Create session in Spanish, trigger an active quiz + Government dilemma, then switch live to English mid-round!
    const session = createGameSession({ id: 'ses_i18n_live', joinCode: 'I18N26' });
    expect(session.rules.language).toBe('es');
    // Place OPENAI on tile 37 (roll 2 -> tile 39 Government) and NVIDIA on tile 1 (roll 2 -> tile 3 CUDA) before round snapshot
    session.teams.OPENAI.position = 37;
    session.teams.NVIDIA.position = 1;
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'i18n_r1' });
    for (const cid of COMPANY_IDS) {
      submitTeamRoll(session, cid, {
        role: 'TEAM',
        actorId: cid,
        requestId: `i18n_roll_${cid}`,
        rng: () => [1, 1],
      });
    }
    openInvestPhase(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'i18n_inv' });

    const quizAckEs = startProductQuizChallenge(
      session,
      { companyId: 'NVIDIA', tileIndex: 3 },
      { role: 'TEAM', actorId: 'NVIDIA', requestId: 'i18n_quiz_nvda' }
    );
    expect(quizAckEs.ok).toBe(true);
    const nvdaViewEs = buildRoleSessionView(session, { role: 'TEAM', companyId: 'NVIDIA' });
    const oaiViewEs = buildRoleSessionView(session, { role: 'TEAM', companyId: 'OPENAI' });
    const quizEs = nvdaViewEs.teamServerQuizzes?.[0];
    const dilEs = oaiViewEs.teamBankDilemmas?.[0];
    expect(quizEs).toBeDefined();
    expect(dilEs).toBeDefined();

    // Admin switches language live to English during INVEST (immediateKeys applies immediately!)
    const langAck = updateSessionRules(
      session,
      { language: 'en' },
      'Switch event to English',
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'i18n_switch_en' }
    );
    expect(langAck.ok).toBe(true);
    expect(session.rules.language).toBe('en');

    // Already-open quiz AND already-open dilemma immediately localize to English in buildRoleSessionView!
    const nvdaViewEn = buildRoleSessionView(session, { role: 'TEAM', companyId: 'NVIDIA' });
    const oaiViewEn = buildRoleSessionView(session, { role: 'TEAM', companyId: 'OPENAI' });
    const quizEn = nvdaViewEn.teamServerQuizzes?.[0];
    const dilEn = oaiViewEn.teamBankDilemmas?.[0];
    expect(quizEn?.question).not.toBe(quizEs?.question);
    expect(quizEn?.question).toBe(SERVER_QUIZ_BANK_EN[quizEs!.questionId].question);
    expect(dilEn?.invoiceTitle).not.toBe(dilEs?.invoiceTitle);
    expect(dilEn?.prompt).not.toBe(dilEs?.prompt);

    // Resolving unethical option caught creates bilingual PoliceAlert (title + titleEn, detail + detailEn) & English outcomeMessage (no auto-deduction)
    const resolveEn = resolveBankInvoiceDilemma(
      session,
      { companyId: 'OPENAI', dilemmaId: dilEs!.id, decision: 'EVADE_UNETHICAL' },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'i18n_dil_res', bankAuditRng: () => 0.05 }
    );
    expect(resolveEn.ok).toBe(true);
    expect(resolveEn.data?.caught).toBe(true);
    expect(resolveEn.data?.dilemma.outcomeMessage).toContain('Government');
    const polAlert = session.policeAlerts[0];
    expect(polAlert?.titleEn).toContain('Unethical Action Detected');
    expect(polAlert?.detailEn).toContain('OpenAI');

    // Switching back to Spanish restores Spanish text live
    updateSessionRules(
      session,
      { language: 'es' },
      'Volver a Español',
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'i18n_switch_es' }
    );
    const nvdaViewEsAgain = buildRoleSessionView(session, { role: 'TEAM', companyId: 'NVIDIA' });
    expect(nvdaViewEsAgain.teamServerQuizzes?.[0].question).toBe(quizEs?.question);
    verifySessionInvariants(session);
  });
});
