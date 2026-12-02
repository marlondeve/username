import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, BrowserContext, Page } from '@playwright/test';
import {
  COMPANIES,
  COMPANY_IDS,
  CompanyId,
  PRODUCT_ACTIVATION_CODES_48,
  SERVER_ACCESS_CODES_192,
} from '@meritum/protocol';
import { createMeritumServer } from '../../apps/server/src/index.js';

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'artifacts', 'screenshots');
const VIDEO_DIR = path.resolve(process.cwd(), 'artifacts', 'videos');

test.describe('Meritum Market Conquerors — Full 12-Team Multiclient Rehearsal', () => {
  test('12 Teams + Bank + Admin + 1920x1080 Display play full multi-round game with logos, product, server, 25% share offer, loan, pause/resume, reconnect, and podium', async ({
    browser,
  }) => {
    test.setTimeout(180000);
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    fs.mkdirSync(VIDEO_DIR, { recursive: true });
    const tmpPgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meritum_e2e_pg_'));

    const srv = await createMeritumServer({
      port: 0,
      pgliteDataDir: tmpPgDir,
    });
    const baseUrl = `http://127.0.0.1:${srv.port}`;

    // 1. Create browser contexts: Display (1920x1080), Admin, Bank, and 12 Mobile Team Captains (390x844)
    const ffmpegPath = path.join(
      os.homedir(),
      'AppData',
      'Local',
      'ms-playwright',
      'ffmpeg-1013',
      'ffmpeg-win64.exe'
    );
    const hasFfmpeg = fs.existsSync(ffmpegPath);
    const displayCtx = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      ...(hasFfmpeg
        ? {
          recordVideo: {
            dir: VIDEO_DIR,
            size: { width: 1920, height: 1080 },
          },
        }
        : {}),
    });
    const adminCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const bankCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });

    const teamContexts = {} as Record<CompanyId, BrowserContext>;
    const teamPages = {} as Record<CompanyId, Page>;
    for (const cid of COMPANY_IDS) {
      teamContexts[cid] = await browser.newContext({ viewport: { width: 390, height: 844 } });
      teamPages[cid] = await teamContexts[cid].newPage();
    }

    const displayPage = await displayCtx.newPage();
    const adminPage = await adminCtx.newPage();
    const bankPage = await bankCtx.newPage();
    const pageErrors: string[] = [];
    displayPage.on('pageerror', (err) => pageErrors.push(`display: ${err.message}`));
    adminPage.on('pageerror', (err) => pageErrors.push(`admin: ${err.message}`));
    bankPage.on('pageerror', (err) => pageErrors.push(`bank: ${err.message}`));

    try {
      // 2. Open /display and verify QR code points to LAN IP (never localhost) and all 12 logos load
      await displayPage.goto(`${baseUrl}/display`);
      await expect(displayPage.getByTestId('display-screen')).toBeVisible();
      await expect(displayPage.getByTestId('scene-lobby-qr')).toBeVisible();
      await expect(displayPage.getByTestId('display-qr-image')).toBeVisible();
      const qrUrlText = await displayPage.getByTestId('display-qr-url').textContent();
      expect(qrUrlText).toContain('/play?join=MERITUM');
      expect(qrUrlText).not.toContain('localhost');

      for (const cid of COMPANY_IDS) {
        await expect(displayPage.getByTestId(`lobby-roster-${cid}`)).toBeVisible();
      }
      const loadedLogosCount = await displayPage.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('img[src^="/logos/"]')) as HTMLImageElement[];
        return imgs.filter((img) => img.complete && img.naturalWidth > 0).length;
      });
      expect(loadedLogosCount).toBeGreaterThanOrEqual(12);

      // 3. Authenticate Admin (/admin) and Bank (/bank)
      await adminPage.goto(`${baseUrl}/admin`);
      await adminPage.getByTestId('admin-login-submit').click();
      await expect(adminPage.getByTestId('admin-dashboard')).toBeVisible();

      await bankPage.goto(`${baseUrl}/bank`);
      await bankPage.getByTestId('bank-login-submit').click();
      await expect(bankPage.getByTestId('bank-dashboard')).toBeVisible();

      // 4. All 12 Teams join via /play?join=MERITUM
      for (const cid of COMPANY_IDS) {
        const p = teamPages[cid];
        await p.goto(`${baseUrl}/play?join=MERITUM&slot=${cid}`);
        await p.getByTestId('play-name-input').fill(`Cap ${COMPANIES[cid].shortName}`);
        await p.getByTestId(`play-select-company-${cid}`).click();
        await p.getByTestId('play-join-submit').click();
        await expect(p.getByTestId('play-screen')).toBeVisible();
      }

      // 2nd person joining OPENAI enters automatically as a read-only Spectator!
      const member2Ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const member2Page = await member2Ctx.newPage();
      await member2Page.goto(`${baseUrl}/play?join=MERITUM&slot=oai2`);
      // Verify join screen fits inside 390x844 with zero page scroll and clearly indicates Spectator mode
      const joinScrollOk = await member2Page.evaluate(
        () => document.documentElement.scrollHeight <= window.innerHeight + 2
      );
      expect(joinScrollOk).toBe(true);
      await member2Page.getByTestId('play-name-input').fill('Bruno (Espectador)');
      await member2Page.getByTestId('play-select-company-OPENAI').click();
      await expect(member2Page.getByTestId('play-join-submit')).toContainText('Espectador');
      await member2Page.getByTestId('play-join-submit').click();
      await expect(member2Page.getByTestId('play-screen')).toBeVisible();
      await expect(member2Page.getByTestId('play-spectator-badge')).toBeVisible();
      await expect(member2Page.getByTestId('play-spectator-banner')).toBeVisible();

      // Verify 1h30m green global countdown sits in standby at 1:30:00 during LOBBY
      await expect(displayPage.getByTestId('display-game-timer')).toHaveText('1:30:00');

      // Screenshot 1: Lobby & QR with all 12 connected teams on 1920x1080 Display
      await displayPage.screenshot({
        path: path.join(SCREENSHOT_DIR, '01_lobby_qr_1920x1080.png'),
      });

      // 5. Admin starts Round 1 (LOBBY -> ROLL) -> activates the green 1h30m global countdown across all views!
      await adminPage.getByTestId('admin-advance-phase-btn').click();
      await expect(displayPage.getByTestId('display-phase')).toHaveText('ROLL');
      await expect(displayPage.getByTestId('scene-board-3d')).toBeVisible();
      await displayPage.waitForTimeout(1400);

      // Verify green 1h30m countdown is actively ticking down (< 1:30:00 -> 1:29:xx) on Display, Admin, Bank & Mobile!
      await expect(displayPage.getByTestId('display-game-timer')).toHaveText(/^1:29:\d{2}$/);
      await expect(adminPage.getByTestId('admin-game-timer')).toHaveText(/^1:29:\d{2}$/);
      await expect(bankPage.getByTestId('bank-game-timer')).toHaveText(/^1:29:\d{2}$/);
      await expect(teamPages.OPENAI.getByTestId('play-game-timer')).toHaveText(/^1:29:\d{2}$/);

      // Verify Admin changing Máx Rondas mid-game (12 -> 16 -> 12) saves & updates Admin + Display immediately!
      await adminPage.getByTestId('admin-max-rounds-input').fill('16');
      await adminPage.getByTestId('admin-save-rules-btn').click();
      await expect(adminPage.getByTestId('admin-rules-feedback')).toContainText('16');
      await expect(adminPage.getByTestId('admin-current-round')).toHaveText('1 / 16');
      await expect(displayPage.getByTestId('display-round')).toHaveText('1 / 16');
      await adminPage.getByTestId('admin-max-rounds-input').fill('12');
      await adminPage.getByTestId('admin-save-rules-btn').click();
      await expect(adminPage.getByTestId('admin-current-round')).toHaveText('1 / 12');
      await expect(displayPage.getByTestId('display-round')).toHaveText('1 / 12');

      // Screenshot 2 & 3: 3D Board during ROLL window + Zero-Scroll Mobile Play screen with 3D Dice & Zoomed Table
      await expect(teamPages.OPENAI.getByTestId('play-zoomed-board')).toBeVisible();
      await expect(teamPages.OPENAI.getByTestId('mobile-dice-stage')).toBeVisible();
      await expect(teamPages.OPENAI.getByTestId('mobile-dice-stage')).toHaveAttribute(
        'data-dice-status',
        'IDLE'
      );
      // Verify Spectator on OPENAI sees the ROLL phase live but CANNOT click Roll Dice!
      await expect(member2Page.getByTestId('play-roll-btn')).toBeDisabled();
      await expect(member2Page.getByTestId('play-roll-btn')).toContainText('SOLO LECTURA');
      const spectatorRollZeroScroll = await member2Page.evaluate(
        () => document.documentElement.scrollHeight <= window.innerHeight + 2
      );
      expect(spectatorRollZeroScroll).toBe(true);
      const mobileRollZeroScroll = await teamPages.OPENAI.evaluate(
        () =>
          document.documentElement.scrollHeight <= window.innerHeight + 2 &&
          document.documentElement.scrollWidth <= window.innerWidth + 2
      );
      expect(mobileRollZeroScroll).toBe(true);

      await displayPage.screenshot({
        path: path.join(SCREENSHOT_DIR, '02_board_3d_round1_roll_1920x1080.png'),
      });
      await teamPages.OPENAI.screenshot({
        path: path.join(SCREENSHOT_DIR, '03_mobile_play_roll_390x844.png'),
      });

      // Measure real requestAnimationFrame FPS on /display 3D scene
      const measuredFps = await displayPage.evaluate(() => {
        return new Promise<number>((resolve) => {
          let frames = 0;
          const start = performance.now();
          function tick() {
            frames++;
            const elapsed = performance.now() - start;
            if (elapsed >= 500) {
              resolve(Math.round((frames * 1000) / elapsed));
            } else {
              requestAnimationFrame(tick);
            }
          }
          requestAnimationFrame(tick);
        });
      });
      console.log(`[Display 3D Scene - 12 Teams] Measured render FPS in Chrome: ${measuredFps} FPS`);
      expect(measuredFps).toBeGreaterThanOrEqual(20);

      // 6. Test Admin Pause & Resume + QR display toggle without losing round or clock
      await adminPage.getByTestId('admin-pause-btn').click();
      await expect(displayPage.getByTestId('display-phase')).toContainText('PAUSA');
      await adminPage.getByTestId('admin-display-mode-LOBBY_QR').click();
      await expect(displayPage.getByTestId('scene-lobby-qr')).toBeVisible();
      await adminPage.getByTestId('admin-display-mode-BOARD_3D').click();
      await expect(displayPage.getByTestId('scene-board-3d')).toBeVisible();
      await adminPage.getByTestId('admin-resume-btn').click();
      await expect(displayPage.getByTestId('display-phase')).toHaveText('ROLL');

      // 7. OPENAI taps Roll first to verify 3D dice rolling animation, then all remaining 11 Captains roll!
      await teamPages.OPENAI.getByTestId('play-roll-btn').click();
      await expect(teamPages.OPENAI.getByTestId('mobile-dice-stage')).toHaveAttribute(
        'data-dice-status',
        'ROLLING'
      );
      await Promise.all(
        COMPANY_IDS.filter((cid) => cid !== 'OPENAI').map((cid) =>
          teamPages[cid].getByTestId('play-roll-btn').click()
        )
      );

      // Because all 12 teams rolled, the authoritative server automatically resolves MOVE_SETTLE!
      await expect(displayPage.getByTestId('display-phase')).toHaveText('MOVE_SETTLE');

      // Wait for OPENAI's 3D dice animation to land on exact authoritative die1 & die2 values
      await expect(teamPages.OPENAI.getByTestId('mobile-dice-stage')).toHaveAttribute(
        'data-dice-status',
        'LANDED',
        { timeout: 4000 }
      );
      await expect(teamPages.OPENAI.getByTestId('mobile-dice-landed-badge')).toBeVisible();
      const liveRound1Roll = srv.getRealSession().rounds[1]?.rolls.OPENAI;
      expect(liveRound1Roll).toBeTruthy();
      await expect(teamPages.OPENAI.getByTestId('mobile-die-cube-1')).toHaveAttribute(
        'data-die-value',
        String(liveRound1Roll!.die1)
      );
      await expect(teamPages.OPENAI.getByTestId('mobile-die-cube-2')).toHaveAttribute(
        'data-die-value',
        String(liveRound1Roll!.die2)
      );
      await teamPages.OPENAI.screenshot({
        path: path.join(SCREENSHOT_DIR, '14_mobile_dice_landed_390x844.png'),
      });

      // Screenshot 4: Movement & Settlement resolved on 1920x1080 Display
      await displayPage.screenshot({
        path: path.join(SCREENSHOT_DIR, '04_movement_and_settlement_1920x1080.png'),
      });

      // Verify all 12 teams + display agree on positions
      const liveSession = srv.getRealSession();
      for (const cid of COMPANY_IDS) {
        const expectedPos = `#${liveSession.teams[cid].position}`;
        await expect(teamPages[cid].getByTestId('play-position')).toHaveText(expectedPos);
      }

      // 8. Place OPENAI onto its own unactivated product tile #2 (OpenAI API, price 300 MC) if not already on an OpenAI tile
      if (!COMPANIES.OPENAI.tileIndices.includes(liveSession.teams.OPENAI.position)) {
        liveSession.teams.OPENAI.position = 2;
        liveSession.teams.OPENAI.landedTileThisRound = 2;
        await srv.db.saveSession(liveSession);
      }
      const oaiLandedTile = liveSession.teams.OPENAI.position;

      // Admin advances from MOVE_SETTLE -> INVEST
      await adminPage.getByTestId('admin-advance-phase-btn').click();
      await expect(displayPage.getByTestId('display-phase')).toHaveText('INVEST');

      // 9. OPENAI Captain acquires own landed product via Multiple-Choice Question (0 MC),
      //    then purchases 1 Server by paying 100 MC + entering a unique 4-char physical code!
      await expect(teamPages.OPENAI.getByTestId('play-buy-product-btn')).toBeVisible();
      await teamPages.OPENAI.getByTestId('play-buy-product-btn').click();

      // Verify multiple-choice product acquisition quiz modal opens with 0 scroll and capture screenshot!
      await expect(teamPages.OPENAI.getByTestId('play-product-quiz-modal')).toBeVisible();
      await teamPages.OPENAI.screenshot({
        path: path.join(SCREENSHOT_DIR, '12_mobile_product_quiz_modal_390x844.png'),
      });

      const pendingProdQuiz = liveSession.serverQuizChallenges.find(
        (q) => q.companyId === 'OPENAI' && q.status === 'PENDING'
      )!;
      expect(pendingProdQuiz).toBeDefined();
      await teamPages.OPENAI
        .getByTestId(`play-quiz-option-${pendingProdQuiz.correctOptionIndex}`)
        .click();
      // Step 2 of product acquisition: enter a valid 3-char physical code after answering correctly!
      await expect(teamPages.OPENAI.getByTestId('play-quiz-result-banner')).toContainText(
        'RESPUESTA CORRECTA'
      );
      await expect(teamPages.OPENAI.getByTestId('play-product-code-input')).toBeVisible();
      expect(liveSession.products[oaiLandedTile].active).toBe(false);

      // Test invalid 3-char code rejection first & capture zero-scroll screenshot
      await teamPages.OPENAI.getByTestId('play-product-code-input').fill('ZZZ');
      await teamPages.OPENAI.getByTestId('play-product-code-submit').click();
      await expect(teamPages.OPENAI.getByTestId('play-product-code-error')).toBeVisible();
      const prodCodeZeroScroll = await teamPages.OPENAI.evaluate(
        () => document.documentElement.scrollHeight <= window.innerHeight + 2
      );
      expect(prodCodeZeroScroll).toBe(true);
      await teamPages.OPENAI.screenshot({
        path: path.join(SCREENSHOT_DIR, '22_mobile_product_code_3char_modal_390x844.png'),
      });

      // Now enter a real 3-char physical code from the 48-code master list -> activates at 0 MC!
      const validProductCode1 = PRODUCT_ACTIVATION_CODES_48[0];
      await teamPages.OPENAI.getByTestId('play-product-code-input').fill(validProductCode1);
      await teamPages.OPENAI.getByTestId('play-product-code-submit').click();
      await expect(teamPages.OPENAI.getByTestId('play-quiz-result-banner')).toContainText(
        'CASILLA ADQUIRIDA'
      );
      await teamPages.OPENAI.getByTestId('play-quiz-close-btn').click();
      await expect(teamPages.OPENAI.getByTestId('play-product-quiz-modal')).toBeHidden();
      expect(liveSession.products[oaiLandedTile].active).toBe(true);
      expect(liveSession.usedProductCodes).toContain(validProductCode1);

      // Now OPENAI buys 1 Server (100 MC + physical 4-char code modal)
      await expect(
        teamPages.OPENAI.getByTestId(`play-buy-server-${oaiLandedTile}`)
      ).toBeVisible();
      await teamPages.OPENAI.getByTestId(`play-buy-server-${oaiLandedTile}`).click();
      await expect(teamPages.OPENAI.getByTestId('play-server-code-modal')).toBeVisible();

      // Test invalid code rejection first
      await teamPages.OPENAI.getByTestId('play-server-code-input').fill('ZZZZ');
      await teamPages.OPENAI.getByTestId('play-server-code-submit').click();
      await expect(teamPages.OPENAI.getByTestId('play-server-code-error')).toBeVisible();
      await teamPages.OPENAI.screenshot({
        path: path.join(SCREENSHOT_DIR, '17_mobile_server_code_modal_390x844.png'),
      });

      // Now enter a real 4-char physical code from the 192 master list -> succeeds (uses 1/1 server allowance)!
      const validCode = SERVER_ACCESS_CODES_192[0];
      await teamPages.OPENAI.getByTestId('play-server-code-input').fill(validCode);
      await teamPages.OPENAI.getByTestId('play-server-code-submit').click();
      await expect(teamPages.OPENAI.getByTestId('play-server-code-modal')).toBeHidden();
      expect(liveSession.products[oaiLandedTile].pendingServersNextRound).toBe(1);
      expect(liveSession.usedServerCodes).toContain(validCode);

      // With only 1 own active product, OpenAI's server buy button is now disabled at Cupo 1/1!
      await expect(
        teamPages.OPENAI.getByTestId(`play-buy-server-${oaiLandedTile}`)
      ).toBeDisabled();
      await expect(
        teamPages.OPENAI.getByTestId(`play-buy-server-${oaiLandedTile}`)
      ).toContainText('Cupo 1/1');

      // Verify zero page scroll on mobile INVEST screen and capture mobile INVEST screenshot
      const mobileInvestZeroScroll = await teamPages.OPENAI.evaluate(
        () => document.documentElement.scrollHeight <= window.innerHeight + 2
      );
      expect(mobileInvestZeroScroll).toBe(true);
      await teamPages.OPENAI.screenshot({
        path: path.join(SCREENSHOT_DIR, '11_mobile_play_invest_tabs_390x844.png'),
      });

      // Verify OPENAI Spectator can browse EVERY section/tab & full board live with ZERO interaction allowed!
      await expect(member2Page.getByTestId('play-spectator-banner')).toBeVisible();
      await expect(member2Page.getByTestId(`play-buy-server-${oaiLandedTile}`)).toBeDisabled();
      const spectatorInvestZeroScroll = await member2Page.evaluate(
        () => document.documentElement.scrollHeight <= window.innerHeight + 2
      );
      expect(spectatorInvestZeroScroll).toBe(true);
      await member2Page.screenshot({
        path: path.join(SCREENSHOT_DIR, '23_mobile_spectator_readonly_390x844.png'),
      });

      // Spectator navigates Activos, Bolsa 25%, Banca and Full Board modal cleanly (all actions strictly disabled!)
      await member2Page.getByTestId('play-tab-assets').click();
      await expect(member2Page.getByTestId('play-assets-panel')).toBeVisible();

      await member2Page.getByTestId('play-tab-market').click();
      await expect(member2Page.getByTestId('play-market-panel')).toBeVisible();

      await member2Page.getByTestId('play-tab-bank').click();
      await expect(member2Page.getByTestId('play-bank-panel')).toBeVisible();
      await expect(member2Page.getByTestId('play-loan-amount-input')).toBeDisabled();
      await expect(member2Page.getByTestId('play-request-loan-btn')).toBeDisabled();

      await member2Page.getByTestId('play-open-full-board-btn').click();
      await expect(member2Page.getByTestId('play-full-board-modal')).toBeVisible();
      await member2Page.getByTestId('play-close-full-board-btn').click();
      await expect(member2Page.getByTestId('play-full-board-modal')).toBeHidden();
      await member2Page.getByTestId('play-tab-turn').click();

      // Verify Full Mobile Table View fits 100% inside 390x844 with ZERO horizontal or vertical scroll!
      await teamPages.OPENAI.getByTestId('play-open-full-board-btn').click();
      await expect(teamPages.OPENAI.getByTestId('play-full-board-modal')).toBeVisible();
      await expect(teamPages.OPENAI.getByTestId('mobile-full-board-grid')).toBeVisible();
      for (const idx of [0, 13, 26, 39, 51]) {
        await expect(teamPages.OPENAI.getByTestId(`mobile-full-tile-${idx}`)).toBeVisible();
      }
      const fullBoardZeroScroll = await teamPages.OPENAI.evaluate(() => {
        const modal = document.querySelector('[data-testid="play-full-board-modal"]') as HTMLElement | null;
        const grid = document.querySelector('[data-testid="mobile-full-board-grid"]') as HTMLElement | null;
        if (!modal || !grid) return false;
        const modalRect = modal.getBoundingClientRect();
        const gridRect = grid.getBoundingClientRect();
        return (
          document.documentElement.scrollHeight <= window.innerHeight + 2 &&
          document.documentElement.scrollWidth <= window.innerWidth + 2 &&
          modal.scrollHeight <= modal.clientHeight + 2 &&
          modal.scrollWidth <= modal.clientWidth + 2 &&
          gridRect.left >= modalRect.left - 1 &&
          gridRect.right <= modalRect.right + 1 &&
          gridRect.top >= modalRect.top - 1 &&
          gridRect.bottom <= modalRect.bottom + 1
        );
      });
      expect(fullBoardZeroScroll).toBe(true);
      await teamPages.OPENAI.screenshot({
        path: path.join(SCREENSHOT_DIR, '13_mobile_full_board_390x844.png'),
      });
      await teamPages.OPENAI.getByTestId('play-close-full-board-btn').click();
      await expect(teamPages.OPENAI.getByTestId('play-full-board-modal')).toBeHidden();

      // 10. Verify upgraded empty-products UI on STRIPE (0 active own products) before opening Market tab!
      await expect(teamPages.STRIPE.getByTestId('play-no-products-hub')).toBeVisible();
      await teamPages.STRIPE.screenshot({
        path: path.join(SCREENSHOT_DIR, '15_mobile_empty_products_ui_390x844.png'),
      });

      // STRIPE Captain opens Market tab via the upgraded card (1 tap, zero scroll), taps visual product pill, and sends a 25% Share Offer (90 MC) to OPENAI
      await teamPages.STRIPE.getByTestId('play-empty-goto-market').click();
      await expect(
        teamPages.STRIPE.getByTestId(`play-market-product-pill-${oaiLandedTile}`)
      ).toBeVisible();
      await teamPages.STRIPE.getByTestId(`play-market-product-pill-${oaiLandedTile}`).click();
      await teamPages.STRIPE.getByTestId('play-offer-price-input').fill('90');
      await teamPages.STRIPE.screenshot({
        path: path.join(SCREENSHOT_DIR, '19_mobile_market_offers_390x844.png'),
      });
      await teamPages.STRIPE.getByTestId('play-send-offer-btn').click();

      // OPENAI Captain gets the instant offer alert pill, opens Market tab and accepts it
      await expect(teamPages.OPENAI.getByTestId('play-offer-alert-pill')).toBeVisible();
      await teamPages.OPENAI.getByTestId('play-offer-alert-pill').click();
      const acceptBtn = teamPages.OPENAI.locator('[data-testid^="play-accept-offer-"]').first();
      await expect(acceptBtn).toBeVisible();
      await acceptBtn.click();

      // 11. NVIDIA Captain opens Bank tab (1 tap, zero scroll), requests 200 MC Loan, and Bank approves it
      await teamPages.NVIDIA.getByTestId('play-tab-bank').click();
      await teamPages.NVIDIA.getByTestId('play-loan-amount-input').fill('200');
      await teamPages.NVIDIA.getByTestId('play-request-loan-btn').click();

      const approveLoanBtn = bankPage.locator('[data-testid^="bank-approve-loan-"]').first();
      await expect(approveLoanBtn).toBeVisible();
      await approveLoanBtn.click();

      // 11a. BYD Captain requests 300 MC Loan -> Bank REJECTS with custom reason -> BYD gets instant Loan Rejected Alert Modal!
      await teamPages.BYD.getByTestId('play-tab-bank').click();
      await teamPages.BYD.getByTestId('play-loan-amount-input').fill('300');
      await teamPages.BYD.getByTestId('play-request-loan-btn').click();

      const rejectReasonInput = bankPage.locator('[data-testid^="bank-reject-reason-"]').first();
      await expect(rejectReasonInput).toBeVisible();
      await rejectReasonInput.fill('Exceso de endeudamiento en Ronda 1');
      const rejectLoanBtn = bankPage.locator('[data-testid^="bank-reject-loan-"]').first();
      await rejectLoanBtn.click();

      await expect(teamPages.BYD.getByTestId('play-loan-rejected-modal')).toBeVisible();
      await expect(teamPages.BYD.getByTestId('play-loan-rejected-modal')).toContainText('300 MC');
      await expect(teamPages.BYD.getByTestId('play-loan-rejected-modal')).toContainText(
        'Exceso de endeudamiento en Ronda 1'
      );
      await teamPages.BYD.screenshot({
        path: path.join(SCREENSHOT_DIR, '20_mobile_loan_rejected_alert_390x844.png'),
      });
      await teamPages.BYD.getByTestId('play-loan-rejected-close-btn').click();
      await expect(teamPages.BYD.getByTestId('play-loan-rejected-modal')).toBeHidden();
      await expect(teamPages.BYD.getByTestId('play-rejected-loans-list')).toContainText('300 MC');

      // Screenshot 5 & 6: Invest operations on Display & Bank terminal
      await displayPage.screenshot({
        path: path.join(SCREENSHOT_DIR, '05_invest_server_and_shares_1920x1080.png'),
      });
      await bankPage.screenshot({
        path: path.join(SCREENSHOT_DIR, '06_bank_ledger_and_loans_1440x900.png'),
      });

      // 11b. Test Admin Director Camera Zoom to OPENAI token on the big 1920x1080 screen, then restore Overview!
      await adminPage.getByTestId('admin-camera-focus-OPENAI').click();
      await expect(displayPage.getByTestId('display-camera-focus-hud')).toBeVisible();
      await expect(displayPage.getByTestId('display-camera-focus-hud')).toContainText('OpenAI');
      await displayPage.waitForTimeout(900);
      await displayPage.screenshot({
        path: path.join(SCREENSHOT_DIR, '10_board_3d_admin_zoom_openai_1920x1080.png'),
      });
      await adminPage.getByTestId('admin-camera-overview').click();
      await expect(displayPage.getByTestId('display-camera-focus-hud')).toBeHidden();
      await displayPage.waitForTimeout(700);

      // 12. Test Client Disconnect & Reconnect (reload mobile page and verify team session persists)
      await teamPages.OPENAI.reload();
      await expect(teamPages.OPENAI.getByTestId('play-screen')).toBeVisible();
      await expect(teamPages.OPENAI.getByTestId('play-company-name')).toHaveText('OpenAI');

      // 13. Close Round 1 (INVEST -> ROUND_CLOSE) and Open Round 2 (ROUND_CLOSE -> ROLL)
      await adminPage.getByTestId('admin-advance-phase-btn').click();
      await expect(displayPage.getByTestId('display-phase')).toHaveText('ROUND_CLOSE');

      // Place TESLA near tile #26 (Bank) so it lands on Bank in Round 2 via deterministic roll,
      // OR place TESLA at #20 and force its roll on #26 right after Round 2 opens!
      await adminPage.getByTestId('admin-advance-phase-btn').click();
      await expect(displayPage.getByTestId('display-phase')).toHaveText('ROLL');
      await expect(displayPage.getByTestId('display-round')).toContainText('2 /');

      // Position TESLA cleanly at #24 before Round 2 settles with a roll of 2 -> lands on #26 (Bank)
      const round2Obj = liveSession.rounds[2];
      if (round2Obj) {
        round2Obj.snapshot.positions.TESLA = 24;
        liveSession.teams.TESLA.position = 24;
        round2Obj.rolls.TESLA = {
          id: `roll_${liveSession.id}_r2_TESLA`,
          sessionId: liveSession.id,
          roundId: 2,
          companyId: 'TESLA',
          die1: 1,
          die2: 1,
          total: 2,
          autoRolled: false,
          fromPosition: 24,
          toPosition: 26,
          trajectory: [25, 26],
          crossedStart: false,
          rolledAt: new Date().toISOString(),
        };
      }

      // Close Round 2 Roll & Settle -> Capture Round 2 3D Board (active OpenAI API + server + 75/25 split)
      // plus verify Bank corner invoice dilemma modal on TESLA phone and Fallback 2D coherence on 1920x1080 Display!
      await adminPage.getByTestId('admin-advance-phase-btn').click();
      await expect(displayPage.getByTestId('display-phase')).toHaveText('MOVE_SETTLE');
      await displayPage.waitForTimeout(600);

      // Verify TESLA receives the Bank Invoice Ethics Dilemma modal on mobile after dice settle!
      await expect(teamPages.TESLA.getByTestId('play-bank-dilemma-modal')).toBeVisible({
        timeout: 5000,
      });
      const bankModalZeroScroll = await teamPages.TESLA.evaluate(() => {
        const m = document.querySelector('[data-testid="play-bank-dilemma-modal"]') as HTMLElement | null;
        return Boolean(m && m.scrollHeight <= m.clientHeight + 2 && m.scrollWidth <= m.clientWidth + 2);
      });
      expect(bankModalZeroScroll).toBe(true);
      await teamPages.TESLA.screenshot({
        path: path.join(SCREENSHOT_DIR, '16_mobile_bank_dilemma_modal_390x844.png'),
      });

      // TESLA resolves the Bank dilemma (choosing ethical payment) and verifies confirmation banner
      await teamPages.TESLA.getByTestId('play-bank-dilemma-ethical').click();
      await expect(teamPages.TESLA.getByTestId('play-bank-dilemma-result')).toContainText(
        'FACTURA PAGADA'
      );
      await teamPages.TESLA.getByTestId('play-bank-dilemma-close-btn').click();
      await expect(teamPages.TESLA.getByTestId('play-bank-dilemma-modal')).toBeHidden();

      await displayPage.screenshot({
        path: path.join(SCREENSHOT_DIR, '07_round2_rent_distribution_1920x1080.png'),
      });

      // Verify 2D Fallback renders all 52 tiles coherently on 1920x1080, then restore 3D
      await displayPage.getByTestId('display-fallback-2d-toggle').click();
      await expect(displayPage.getByTestId('board-2d-grid')).toBeVisible();
      for (let i = 0; i < 52; i++) {
        await expect(displayPage.getByTestId(`board-tile-${i}`)).toBeVisible();
      }
      await displayPage.screenshot({
        path: path.join(SCREENSHOT_DIR, '09_display_fallback_2d_1920x1080.png'),
      });
      await displayPage.getByTestId('display-fallback-2d-toggle').click();
      await expect(displayPage.getByTestId('board-3d-canvas-container')).toBeVisible();

      await adminPage.getByTestId('admin-advance-phase-btn').click();
      await expect(displayPage.getByTestId('display-phase')).toHaveText('INVEST');

      // 13b. In Round 2 INVEST, place OPENAI on its 2nd own product -> acquire by quiz (0 MC) -> unlocks 2nd server slot AND free server reassignment!
      const oaiSecondTile = COMPANIES.OPENAI.tileIndices.find((t) => t !== oaiLandedTile)!;
      liveSession.teams.OPENAI.position = oaiSecondTile;
      liveSession.teams.OPENAI.landedTileThisRound = oaiSecondTile;
      await srv.db.saveSession(liveSession);
      await teamPages.OPENAI.reload();
      await expect(teamPages.OPENAI.getByTestId('play-buy-product-btn')).toBeVisible();
      await teamPages.OPENAI.getByTestId('play-buy-product-btn').click();
      await expect(teamPages.OPENAI.getByTestId('play-product-quiz-modal')).toBeVisible();
      const oaiR2Quiz = liveSession.serverQuizChallenges.find(
        (q) => q.companyId === 'OPENAI' && q.status === 'PENDING'
      )!;
      await teamPages.OPENAI
        .getByTestId(`play-quiz-option-${oaiR2Quiz.correctOptionIndex}`)
        .click();
      await expect(teamPages.OPENAI.getByTestId('play-quiz-result-banner')).toContainText(
        'RESPUESTA CORRECTA'
      );
      // Reusing validProductCode1 must be rejected as already redeemed
      await teamPages.OPENAI.getByTestId('play-product-code-input').fill(validProductCode1);
      await teamPages.OPENAI.getByTestId('play-product-code-submit').click();
      await expect(teamPages.OPENAI.getByTestId('play-product-code-error')).toContainText(
        'ya fue canjeado'
      );
      // Enter 2nd unique 3-char product activation code -> activates 2nd OpenAI tile!
      const validProductCode2 = PRODUCT_ACTIVATION_CODES_48[1];
      await teamPages.OPENAI.getByTestId('play-product-code-input').fill(validProductCode2);
      await teamPages.OPENAI.getByTestId('play-product-code-submit').click();
      await expect(teamPages.OPENAI.getByTestId('play-quiz-result-banner')).toContainText(
        'CASILLA ADQUIRIDA'
      );
      await teamPages.OPENAI.getByTestId('play-quiz-close-btn').click();

      // Now OPENAI owns 2 active products (Cupo 1/2): test code reuse rejection, then buy 2nd server onto #2 (stacking 2/4 on #2), then move 1 server to oaiSecondTile!
      await teamPages.OPENAI.getByTestId(`play-buy-server-${oaiLandedTile}`).click();
      await expect(teamPages.OPENAI.getByTestId('play-server-code-modal')).toBeVisible();
      await teamPages.OPENAI.getByTestId('play-server-code-input').fill(validCode);
      await teamPages.OPENAI.getByTestId('play-server-code-submit').click();
      await expect(teamPages.OPENAI.getByTestId('play-server-code-error')).toContainText(
        'ya fue canjeado'
      );
      const validCode2 = SERVER_ACCESS_CODES_192[1];
      await teamPages.OPENAI.getByTestId('play-server-code-input').fill(validCode2);
      await teamPages.OPENAI.getByTestId('play-server-code-submit').click();
      await expect(teamPages.OPENAI.getByTestId('play-server-code-modal')).toBeHidden();
      expect(
        liveSession.products[oaiLandedTile].servers +
          liveSession.products[oaiLandedTile].pendingServersNextRound
      ).toBe(2);

      // Reassign 1 server freely from oaiLandedTile -> oaiSecondTile (0 MC)
      await teamPages.OPENAI.getByTestId(`play-reassign-server-${oaiLandedTile}`).click();
      await expect(teamPages.OPENAI.getByTestId('play-server-reassign-modal')).toBeVisible();
      await teamPages.OPENAI.screenshot({
        path: path.join(SCREENSHOT_DIR, '18_mobile_server_reassign_modal_390x844.png'),
      });
      await teamPages.OPENAI.getByTestId(`play-reassign-target-${oaiSecondTile}`).click();
      await expect(teamPages.OPENAI.getByTestId('play-server-reassign-modal')).toBeHidden();
      expect(
        liveSession.products[oaiLandedTile].servers +
          liveSession.products[oaiLandedTile].pendingServersNextRound
      ).toBe(1);
      expect(
        liveSession.products[oaiSecondTile].servers +
          liveSession.products[oaiSecondTile].pendingServersNextRound
      ).toBe(1);

      // 13c. Verify 3-Roll Guarantee Unlock Card on SPACEX after 3 rolls without landing on an own product!
      const spxPickTile = COMPANIES.SPACEX.tileIndices[0];
      liveSession.teams.SPACEX.position = 0; // Not on any SpaceX tile
      liveSession.teams.SPACEX.rollsWithoutOwnProduct = 3;
      await srv.db.saveSession(liveSession);
      await teamPages.SPACEX.reload();
      await expect(teamPages.SPACEX.getByTestId('play-pity-unlock-card')).toBeVisible();
      const pityZeroScroll = await teamPages.SPACEX.evaluate(
        () => document.documentElement.scrollHeight <= window.innerHeight + 2
      );
      expect(pityZeroScroll).toBe(true);
      await teamPages.SPACEX.screenshot({
        path: path.join(SCREENSHOT_DIR, '21_mobile_pity_3rolls_unlock_390x844.png'),
      });
      await teamPages.SPACEX.getByTestId(`play-pity-acquire-${spxPickTile}`).click();
      await expect(teamPages.SPACEX.getByTestId('play-product-quiz-modal')).toBeVisible();
      const spxPityQuiz = liveSession.serverQuizChallenges.find(
        (q) => q.companyId === 'SPACEX' && q.status === 'PENDING'
      )!;
      await teamPages.SPACEX
        .getByTestId(`play-quiz-option-${spxPityQuiz.correctOptionIndex}`)
        .click();
      await expect(teamPages.SPACEX.getByTestId('play-quiz-result-banner')).toContainText(
        'RESPUESTA CORRECTA'
      );
      await teamPages.SPACEX
        .getByTestId('play-product-code-input')
        .fill(PRODUCT_ACTIVATION_CODES_48[2]);
      await teamPages.SPACEX.getByTestId('play-product-code-submit').click();
      await expect(teamPages.SPACEX.getByTestId('play-quiz-result-banner')).toContainText(
        'CASILLA ADQUIRIDA'
      );
      await teamPages.SPACEX.getByTestId('play-quiz-close-btn').click();
      expect(liveSession.products[spxPickTile].active).toBe(true);
      expect(liveSession.teams.SPACEX.rollsWithoutOwnProduct).toBe(0);
      await expect(teamPages.SPACEX.getByTestId('play-pity-unlock-card')).toBeHidden();

      // Verify Demo Mode isolation via /admin without disturbing live session
      await adminPage.getByTestId('demo-step-1-btn').click();
      await adminPage.waitForTimeout(400);
      await adminPage.getByTestId('admin-switch-live').click();
      await expect(adminPage.getByTestId('admin-current-phase')).toHaveText('INVEST');

      // Finalize game at round close -> triggers FINISHED and PODIUM on /display
      await adminPage.getByTestId('admin-finish-round-btn').click();
      await expect(displayPage.getByTestId('display-phase')).toHaveText('FINISHED');
      await expect(displayPage.getByTestId('scene-podium')).toBeVisible();
      await expect(displayPage.getByTestId('podium-place-1')).toBeVisible();
      await expect(displayPage.getByTestId('podium-place-12')).toBeVisible();

      // Verify all 12 teams appear in the final frozen Net Worth ranking and zero uncaught page errors occurred
      for (const entry of srv.getRealSession().ranking) {
        const displayNetWorth = await displayPage
          .getByTestId(`podium-place-${sessionRankIndex(srv.getRealSession().ranking, entry.companyId)}`)
          .textContent();
        expect(displayNetWorth).toBeTruthy();
      }
      expect(pageErrors).toEqual([]);

      // Screenshot 8: Final 12-Team Podium on 1920x1080 Display
      await displayPage.screenshot({
        path: path.join(SCREENSHOT_DIR, '08_final_podium_1920x1080.png'),
      });

      // Verify Admin Reset Session (LIVE MERITUM) returns Display, Admin & Mobile cleanly to fresh Lobby!
      await adminPage.getByTestId('admin-reset-session-btn').click();
      await adminPage.getByTestId('admin-reset-session-confirm-btn').click();
      await expect(adminPage.getByTestId('admin-current-phase')).toHaveText('LOBBY');
      await expect(displayPage.getByTestId('scene-lobby-qr')).toBeVisible();
      await expect(teamPages.OPENAI.getByTestId('play-join-form')).toBeVisible();

      // Also verify Finish button works immediately even during ROLL phase!
      await adminPage.getByTestId('admin-advance-phase-btn').click();
      await expect(adminPage.getByTestId('admin-current-phase')).toHaveText('ROLL');
      await adminPage.getByTestId('admin-finish-round-btn').click();
      await expect(adminPage.getByTestId('admin-current-phase')).toHaveText('FINISHED');
      await expect(displayPage.getByTestId('scene-podium')).toBeVisible();

      await member2Ctx.close();
    } finally {
      await displayCtx.close();
      await adminCtx.close();
      await bankCtx.close();
      for (const cid of COMPANY_IDS) {
        await teamContexts[cid].close();
      }
      await srv.close();
      fs.rmSync(tmpPgDir, { recursive: true, force: true });
    }
  });
});

function sessionRankIndex(
  ranking: { companyId: CompanyId }[],
  companyId: CompanyId
): number {
  return ranking.findIndex((r) => r.companyId === companyId) + 1;
}
