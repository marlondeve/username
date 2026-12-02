import {
  COMPANY_IDS,
  CompanyId,
  GameSession,
  PRODUCT_ACTIVATION_CODES_48,
  SERVER_ACCESS_CODES_192,
  toCents,
} from '@meritum/protocol';
import {
  SERVER_QUIZ_BANK,
  activateWonProductWithCode,
  closeCurrentRound,
  createGameSession,
  createShareOffer,
  decideBankLoan,
  joinTeamParticipant,
  openInvestPhase,
  requestBankLoan,
  requestServerUpgrade,
  resolveMoveAndSettle,
  respondToShareOffer,
  setDisplayMode,
  startNextRound,
  startProductQuizChallenge,
  submitProductQuizAnswer,
  submitTeamRoll,
} from '@meritum/game-engine';

function demoAcquireProductByQuiz(
  session: GameSession,
  companyId: CompanyId,
  tileIndex: number,
  reqId: string,
  now: Date
) {
  const started = startProductQuizChallenge(
    session,
    { companyId, tileIndex },
    { role: 'TEAM', actorId: companyId, requestId: `${reqId}_start`, now }
  );
  if (started.ok && started.data) {
    const bankItem = (SERVER_QUIZ_BANK[started.data.productName] ?? []).find(
      (q) => q.id === started.data!.questionId
    );
    const correctIdx = bankItem?.correctOptionIndex ?? 0;
    submitProductQuizAnswer(
      session,
      {
        companyId,
        challengeId: started.data.id,
        selectedOptionIndex: correctIdx,
      },
      { role: 'TEAM', actorId: companyId, requestId: `${reqId}_ans`, now }
    );
    const nextProdCode = PRODUCT_ACTIVATION_CODES_48[(session.usedProductCodes ?? []).length];
    if (nextProdCode) {
      activateWonProductWithCode(
        session,
        {
          companyId,
          challengeId: started.data.id,
          code: nextProdCode,
        },
        { role: 'TEAM', actorId: companyId, requestId: `${reqId}_code`, now }
      );
    }
  }
}

function demoBuyServerWithCode(
  session: GameSession,
  companyId: CompanyId,
  tileIndex: number,
  codeIndex: number,
  reqId: string,
  now: Date
) {
  requestServerUpgrade(
    session,
    { companyId, tileIndex, code: SERVER_ACCESS_CODES_192[codeIndex] },
    { role: 'TEAM', actorId: companyId, requestId: reqId, now }
  );
}

export function createIsolatedDemoSession(now = new Date()): GameSession {
  const session = createGameSession({
    id: 'ses_demo_meritum',
    joinCode: 'DEMO26',
    name: 'MODO DEMO — Meritum Market Conquerors',
    isDemo: true,
    now,
    rules: {
      rollPhaseSeconds: 120,
      moveSettlePhaseSeconds: 120,
      investPhaseSeconds: 120,
      roundClosePhaseSeconds: 120,
      maxServersPerProduct: 4,
      maxRounds: 8,
    },
  });

  const demoCaptains: Record<CompanyId, string> = {
    OPENAI: 'Mateo (Cap. OpenAI)',
    NVIDIA: 'Sofía (Cap. NVIDIA)',
    TESLA: 'Diego (Cap. Tesla)',
    SPACEX: 'Valentina (Cap. SpaceX)',
    AWS: 'Elena (Cap. AWS)',
    ANDURIL: 'Andrés (Cap. Anduril)',
    MODERNA: 'Camila (Cap. Moderna)',
    BYD: 'Lucas (Cap. BYD)',
    CROWDSTRIKE: 'Nicolás (Cap. CrowdStrike)',
    STRIPE: 'Lucía (Cap. Stripe)',
    SIEMENS: 'Sebastián (Cap. Siemens)',
    IBM: 'Isabella (Cap. IBM)',
  };

  for (const cid of COMPANY_IDS) {
    joinTeamParticipant(session, { name: demoCaptains[cid], companyId: cid }, now);
  }

  return session;
}

export type DemoGuidedStep =
  | 'STEP_1_OPEN_AND_ROLL'
  | 'STEP_2_INVEST_BUY_AND_SHARE'
  | 'STEP_3_ROUND2_RENT_AND_AUDIT'
  | 'STEP_4_PODIUM';

/**
 * Executes a deterministic guided demo step strictly on an isolated demo session (session.isDemo === true).
 * Never touches the real event session.
 */
export function runGuidedDemoStep(
  session: GameSession,
  step: DemoGuidedStep,
  now = new Date()
): void {
  if (!session.isDemo) {
    throw new Error('Guided demo steps are strictly restricted to isolated DEMO sessions.');
  }

  if (step === 'STEP_1_OPEN_AND_ROLL') {
    if (session.phase === 'FINISHED') {
      throw new Error('Reinicia la sesión demo antes de ejecutar el Paso 1.');
    }
    if (session.phase === 'LOBBY' || session.phase === 'ROUND_CLOSE') {
      startNextRound(session, {
        role: 'ADMIN',
        actorId: 'ADMIN',
        requestId: `demo_start_r${session.currentRoundId + 1}`,
        now,
      });
    }
    if (session.phase === 'ROLL') {
      // Predetermined dice strictly in demo mode across all 12 teams on the 52-tile board (Side 1 = #1..#12):
      const demoDice: Record<CompanyId, [number, number]> = {
        OPENAI: [1, 1],      // 2 -> OpenAI API (#2, own)
        NVIDIA: [1, 2],      // 3 -> CUDA (#3, own)
        STRIPE: [2, 2],      // 4 -> Stripe Connect (#4, own)
        TESLA: [2, 3],       // 5 -> Model Y (#5, own)
        MODERNA: [2, 4],     // 6 -> Vaccine Research (#6, own)
        SPACEX: [3, 4],      // 7 -> Starlink (#7, own)
        CROWDSTRIKE: [4, 4], // 8 -> Falcon Cloud Security (#8, own)
        BYD: [4, 5],         // 9 -> Dolphin EV (#9, own)
        AWS: [5, 5],         // 10 -> EC2 Cloud (#10, own)
        SIEMENS: [5, 6],     // 11 -> Smart Grid (#11, own)
        ANDURIL: [6, 6],     // 12 -> Altius (#12, own)
        IBM: [3, 5],         // 8 -> Falcon Cloud Security (#8, inactive)
      };
      for (const cid of COMPANY_IDS) {
        submitTeamRoll(session, cid, {
          role: 'TEAM',
          actorId: cid,
          requestId: `demo_roll_${cid}_r${session.currentRoundId}`,
          now,
          rng: () => demoDice[cid],
        });
      }
    }
    setDisplayMode(
      session,
      { mode: 'BOARD_3D' },
      { role: 'ADMIN', actorId: 'ADMIN', requestId: 'demo_disp_3d', now }
    );
  } else if (step === 'STEP_2_INVEST_BUY_AND_SHARE') {
    if (session.phase === 'MOVE_SETTLE') {
      openInvestPhase(session, {
        role: 'ADMIN',
        actorId: 'ADMIN',
        requestId: 'demo_open_invest',
        now,
      });
    }
    if (session.phase === 'INVEST') {
      // AWS acquires EC2 Cloud (#10) via trivia quiz (0 MC), buys 1 server (100 MC + physical 4-char code, 1 per active product), and sells 25% block to STRIPE for 90 MC
      if (!session.products[10].active && session.teams.AWS.position === 10) {
        demoAcquireProductByQuiz(session, 'AWS', 10, 'demo_buy_ec2', now);
        demoBuyServerWithCode(session, 'AWS', 10, 0, 'demo_srv_ec2_1', now);
        const off = createShareOffer(
          session,
          {
            buyerCompanyId: 'STRIPE',
            sellerCompanyId: 'AWS',
            tileIndex: 10,
            priceCents: toCents(90),
          },
          { role: 'TEAM', actorId: 'STRIPE', requestId: 'demo_off_ec2', now }
        );
        if (off.ok && off.data) {
          respondToShareOffer(
            session,
            {
              offerId: off.data.id,
              actorCompanyId: 'AWS',
              decision: 'ACCEPT',
            },
            { role: 'TEAM', actorId: 'AWS', requestId: 'demo_acc_ec2', now }
          );
        }
      }
      // OPENAI acquires OpenAI API (#2) via trivia quiz and buys 1 server with physical code
      if (!session.products[2].active && session.teams.OPENAI.position === 2) {
        demoAcquireProductByQuiz(session, 'OPENAI', 2, 'demo_buy_oai_api', now);
        demoBuyServerWithCode(session, 'OPENAI', 2, 2, 'demo_srv_oai_1', now);
      }
      // NVIDIA acquires CUDA (#3) via trivia quiz and takes a 200 MC Bank loan
      if (!session.products[3].active && session.teams.NVIDIA.position === 3) {
        demoAcquireProductByQuiz(session, 'NVIDIA', 3, 'demo_buy_cuda', now);
        const ln = requestBankLoan(
          session,
          { companyId: 'NVIDIA', principalCents: toCents(200) },
          { role: 'TEAM', actorId: 'NVIDIA', requestId: 'demo_ln_nvda', now }
        );
        if (ln.ok && ln.data) {
          decideBankLoan(
            session,
            { loanId: ln.data.id, decision: 'APPROVE', reason: 'Financiación expansión IA' },
            { role: 'BANK', actorId: 'BANK', requestId: 'demo_lna_nvda', now }
          );
        }
      }
      // TESLA acquires Model Y (#5) via trivia quiz
      if (!session.products[5].active && session.teams.TESLA.position === 5) {
        demoAcquireProductByQuiz(session, 'TESLA', 5, 'demo_buy_modely', now);
      }
    }
  } else if (step === 'STEP_3_ROUND2_RENT_AND_AUDIT') {
    if (session.phase === 'INVEST') {
      closeCurrentRound(session, {
        role: 'ADMIN',
        actorId: 'ADMIN',
        requestId: 'demo_close_r1',
        now,
      });
    }
    if (session.phase === 'ROUND_CLOSE' || session.phase === 'LOBBY') {
      startNextRound(session, {
        role: 'ADMIN',
        actorId: 'ADMIN',
        requestId: 'demo_start_r2',
        now,
      });
    }
    if (session.phase === 'ROLL') {
      // Round 2 predetermined movements on the 52-tile board:
      // TESLA (#5) rolls [2,3]=5 -> lands on EC2 Cloud (#10, rent 100 MC distributed 75 AWS / 25 STRIPE!)
      // NVIDIA (#3) rolls [2,5]=7 -> lands on EC2 Cloud (#10, rent 100 MC distributed 75 AWS / 25 STRIPE!)
      // OPENAI (#2) rolls [1,2]=3 -> lands on Model Y (#5, pays 50 MC rent to TESLA)
      // SPACEX (#7) rolls [3,3]=6 -> lands on Innovation & Risk (#13, draws event card!)
      const r2Dice: Record<CompanyId, [number, number]> = {
        OPENAI: [1, 2],      // 2 + 3 = 5 (Model Y -> pays TESLA 50 MC)
        NVIDIA: [2, 5],      // 3 + 7 = 10 (EC2 Cloud -> pays AWS 75 / STRIPE 25)
        TESLA: [2, 3],       // 5 + 5 = 10 (EC2 Cloud -> pays AWS 75 / STRIPE 25)
        SPACEX: [3, 3],      // 7 + 6 = 13 (Innovation & Risk corner!)
        AWS: [3, 3],         // 10 + 6 = 16 (Bedrock AI, own!)
        ANDURIL: [5, 6],     // 12 + 11 = 23 (Ghost, own!)
        MODERNA: [4, 5],     // 6 + 9 = 15 (mRNA Platform, own!)
        BYD: [4, 4],         // 9 + 8 = 17 (Blade Battery, own!)
        CROWDSTRIKE: [5, 6], // 8 + 11 = 19 (Falcon XDR, own!)
        STRIPE: [3, 3],      // 4 + 6 = 10 (EC2 Cloud, holds 25%!)
        SIEMENS: [6, 6],     // 11 + 12 = 23 (Ghost)
        IBM: [6, 6],         // 8 + 12 = 20 (IBM Quantum, own!)
      };
      for (const cid of COMPANY_IDS) {
        submitTeamRoll(session, cid, {
          role: 'TEAM',
          actorId: cid,
          requestId: `demo_r2_roll_${cid}`,
          now,
          rng: () => r2Dice[cid],
        });
      }
    }
  } else if (step === 'STEP_4_PODIUM') {
    if (session.phase === 'ROLL') {
      resolveMoveAndSettle(session, {
        role: 'ADMIN',
        actorId: 'ADMIN',
        requestId: 'demo_settle_before_podium',
        now,
      });
    }
    if (session.phase === 'MOVE_SETTLE') {
      openInvestPhase(session, {
        role: 'ADMIN',
        actorId: 'ADMIN',
        requestId: 'demo_inv_before_podium',
        now,
      });
    }
    session.finishScheduledAfterRound = true;
    if (session.phase === 'INVEST' || session.phase === 'ROUND_CLOSE') {
      closeCurrentRound(session, {
        role: 'ADMIN',
        actorId: 'ADMIN',
        requestId: 'demo_close_podium',
        now,
      });
    } else {
      session.phase = 'FINISHED';
      setDisplayMode(
        session,
        { mode: 'PODIUM' },
        { role: 'ADMIN', actorId: 'ADMIN', requestId: 'demo_mode_podium', now }
      );
    }
  }
}
