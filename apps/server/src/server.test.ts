import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { io as createClientSocket, Socket as ClientSocket } from 'socket.io-client';
import { COMPANIES, COMPANY_IDS, toCents } from '@meritum/protocol';
import {
  createGameSession,
  openInvestPhase,
  purchaseOwnProduct,
  resolveMoveAndSettle,
  startNextRound,
  submitTeamRoll,
} from '@meritum/game-engine';
import { createMeritumServer } from './index.js';

describe('Meritum Server — PostgreSQL Persistence, Logos & 12-Team Integration', () => {
  it('Serves all 12 company logos and persists session state & double-entry ledger across server restarts', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meritum_pg_test_'));

    // 1. Boot server #1 on durable on-disk PostgreSQL (PGlite)
    const srv1 = await createMeritumServer({
      port: 0,
      pgliteDataDir: tmpDir,
    });

    const baseUrl1 = `http://127.0.0.1:${srv1.port}`;
    const healthRes = await fetch(`${baseUrl1}/api/health`).then((r) => r.json());
    expect(healthRes.ok).toBe(true);
    expect(healthRes.realJoinCode).toBe('MERITUM');

    // Verify all 12 company PNG logos are served over HTTP
    for (const cid of COMPANY_IDS) {
      const logoRes = await fetch(`${baseUrl1}${COMPANIES[cid].logoUrl}`);
      expect(logoRes.status).toBe(200);
      expect(logoRes.headers.get('content-type')).toContain('image/png');
    }

    // Join AWS captain via REST
    const joinRes = await fetch(`${baseUrl1}/api/sessions/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        joinCode: 'MERITUM',
        name: 'Valeria',
        companyId: 'AWS',
      }),
    }).then((r) => r.json());
    expect(joinRes.ok).toBe(true);
    expect(joinRes.isCaptain).toBe(true);

    // Execute Round 1 roll, settlement, and EC2 Cloud (#10) product purchase on live session, then persist
    const live = srv1.getRealSession();
    startNextRound(live, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });
    submitTeamRoll(live, 'AWS', {
      role: 'TEAM',
      actorId: 'AWS',
      requestId: 'roll_aws',
      rng: () => [5, 5], // lands on tile 10 (EC2 Cloud, price 200 MC)
    });
    resolveMoveAndSettle(live, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'settle_r1',
      rng: () => [1, 1],
    });
    openInvestPhase(live, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'inv_r1' });
    const buyAck = purchaseOwnProduct(
      live,
      { companyId: 'AWS', tileIndex: 10 },
      { role: 'TEAM', actorId: 'AWS', requestId: 'buy_ec2' }
    );
    expect(buyAck.ok).toBe(true);

    const journalCountBeforeRestart = live.journalEntries.length;
    const awsCashBeforeRestart = live.teams.AWS.cashCents;
    expect(awsCashBeforeRestart).toBe(toCents(800));

    await srv1.db.saveSession(live);

    // Check CSV ledger export
    const csvText = await fetch(
      `${baseUrl1}/api/sessions/${live.id}/export/ledger.csv`
    ).then((r) => r.text());
    expect(csvText).toContain('PRODUCT_PURCHASE');
    expect(csvText).toContain('EC2 Cloud');

    // Shut down server #1
    await srv1.close();

    // 2. Boot server #2 on the exact same PostgreSQL directory and verify durable state recovery
    const srv2 = await createMeritumServer({
      port: 0,
      pgliteDataDir: tmpDir,
    });

    const recovered = srv2.getRealSession();
    expect(recovered.boardVersion).toBe('v2_52');
    expect(recovered.tiles.length).toBe(52);
    expect(recovered.currentRoundId).toBe(1);
    expect(recovered.phase).toBe('INVEST');
    expect(recovered.products[10].active).toBe(true);
    expect(recovered.products[10].blocks.length).toBe(4);
    expect(recovered.teams.AWS.cashCents).toBe(awsCashBeforeRestart);
    expect(recovered.journalEntries.length).toBe(journalCountBeforeRestart);

    // Verify relational SQL tables directly in PostgreSQL (52 board_tiles + 4 share_blocks)
    const dbTiles = await srv2.db.sql.query<{ count: string }>(
      `SELECT COUNT(*)::text as count FROM board_tiles WHERE session_id = $1`,
      [recovered.id]
    );
    expect(Number(dbTiles.rows[0].count)).toBe(52);

    const dbBlocks = await srv2.db.sql.query<{ count: string }>(
      `SELECT COUNT(*)::text as count FROM share_blocks WHERE session_id = $1 AND tile_index = 10`,
      [recovered.id]
    );
    expect(Number(dbBlocks.rows[0].count)).toBe(4);

    await srv2.close();

    // 3. Verify historical v1_28 played session is preserved safely without destruction across server restart
    const legacyTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meritum_legacy_v1_'));
    const legacySrv1 = await createMeritumServer({ port: 0, pgliteDataDir: legacyTmpDir });
    const legacySession = createGameSession({
      id: 'ses_legacy_hist',
      joinCode: 'OLD28',
      name: 'Histórico v1_28',
      boardVersion: 'v1_28',
    });
    startNextRound(legacySession, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'leg_start' });
    await legacySrv1.db.deleteSession(legacySrv1.getRealSession().id);
    await legacySrv1.db.saveSession(legacySession);
    await legacySrv1.close();

    const legacySrv2 = await createMeritumServer({ port: 0, pgliteDataDir: legacyTmpDir });
    const preservedLegacy = legacySrv2.getRealSession();
    expect(preservedLegacy.id).toBe('ses_legacy_hist');
    expect(preservedLegacy.boardVersion).toBe('v1_28');
    expect(preservedLegacy.tiles.length).toBe(28);
    expect(preservedLegacy.currentRoundId).toBe(1);
    await legacySrv2.close();
    fs.rmSync(legacyTmpDir, { recursive: true, force: true });

    fs.rmSync(tmpDir, { recursive: true, force: true });
  }, 30000);

  it('Assigns 1st joiner as operator, subsequent joiners as read-only spectators, and handles 60 simultaneous WebSocket connections with low latency', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meritum_load_test_'));
    const srv = await createMeritumServer({
      port: 0,
      pgliteDataDir: tmpDir,
    });
    const baseUrl = `http://127.0.0.1:${srv.port}`;
    const sockets: ClientSocket[] = [];

    try {
      // Connect 12 team captains (1st person per each of the 12 corporations)
      const captainSockets: Record<string, ClientSocket> = {};
      for (const cid of COMPANY_IDS) {
        const joinRes = await fetch(`${baseUrl}/api/sessions/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            joinCode: 'MERITUM',
            name: `${cid}_Captain`,
            companyId: cid,
          }),
        }).then((r) => r.json());
        expect(joinRes.ok).toBe(true);
        expect(joinRes.isCaptain).toBe(true);
        expect(joinRes.isSpectator).toBe(false);

        const sock = createClientSocket(baseUrl, {
          auth: { token: joinRes.token, role: 'TEAM', sessionId: 'MERITUM' },
        });
        await new Promise<void>((resolve) => sock.on('connect', () => resolve()));
        sockets.push(sock);
        captainSockets[cid] = sock;
      }

      // Verify 2nd person joining OPENAI enters automatically as a read-only Spectator (isCaptain=false, isSpectator=true)
      const spectatorJoin = await fetch(`${baseUrl}/api/sessions/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          joinCode: 'MERITUM',
          name: 'Spectator_OpenAI',
          companyId: 'OPENAI',
        }),
      });
      expect(spectatorJoin.status).toBe(200);
      const spectatorBody = await spectatorJoin.json();
      expect(spectatorBody.ok).toBe(true);
      expect(spectatorBody.isCaptain).toBe(false);
      expect(spectatorBody.isSpectator).toBe(true);
      expect(spectatorBody.view.myIsSpectator).toBe(true);

      const spectatorSock = createClientSocket(baseUrl, {
        auth: { token: spectatorBody.token, role: 'TEAM', sessionId: 'MERITUM' },
      });
      await new Promise<void>((resolve) => spectatorSock.on('connect', () => resolve()));
      sockets.push(spectatorSock);

      // Verify availability endpoint reports 12 captains, 1 spectator on OPENAI, and maxOperatorsPerTeam = 1
      const avail = await fetch(`${baseUrl}/api/sessions/availability?joinCode=MERITUM`).then((r) =>
        r.json()
      );
      expect(avail.ok).toBe(true);
      expect(avail.maxOperatorsPerTeam).toBe(1);
      expect(avail.occupiedCompanies.length).toBe(12);
      expect(avail.participantCounts.OPENAI).toBe(2);
      expect(avail.spectatorCounts.OPENAI).toBe(1);
      expect(avail.hasCaptainByCompany.OPENAI).toBe(true);

      // Connect 1 Admin + 1 Bank + 45 Display sockets = 60 active WebSocket connections total (12 cap + 1 spec + 1 admin + 1 bank + 45 display)
      const adminAuth = await fetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'ADMIN', pin: 'MERITUM-ADMIN-2026' }),
      }).then((r) => r.json());
      const adminSock = createClientSocket(baseUrl, {
        auth: { token: adminAuth.token, role: 'ADMIN', sessionId: 'MERITUM' },
      });
      await new Promise<void>((resolve) => adminSock.on('connect', () => resolve()));
      sockets.push(adminSock);

      const bankAuth = await fetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'BANK', pin: 'MERITUM-BANK-2026' }),
      }).then((r) => r.json());
      const bankSock = createClientSocket(baseUrl, {
        auth: { token: bankAuth.token, role: 'BANK', sessionId: 'MERITUM' },
      });
      await new Promise<void>((resolve) => bankSock.on('connect', () => resolve()));
      sockets.push(bankSock);

      for (let d = 0; d < 45; d++) {
        const dSock = createClientSocket(baseUrl, {
          auth: { role: 'DISPLAY', sessionId: 'MERITUM' },
        });
        await new Promise<void>((resolve) => dSock.on('connect', () => resolve()));
        sockets.push(dSock);
      }

      expect(sockets.length).toBe(60);
      const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
      expect(health.connectedSockets).toBe(60);

      // Admin opens Round 1 -> verify Spectator's roll.request over WebSocket is strictly rejected with SPECTATOR_READ_ONLY!
      const t0 = performance.now();
      await new Promise<void>((resolve) => {
        adminSock.emit('admin.advancePhase', { requestId: 'load_r1' }, () => resolve());
      });

      const specRollAck = await new Promise<{ ok: boolean; code?: string }>((resolve) => {
        spectatorSock.emit(
          'roll.request',
          {
            sessionId: srv.getRealSession().id,
            roundId: 1,
            requestId: 'spec_roll_ws_denied',
            companyId: 'OPENAI',
          },
          (ack: { ok: boolean; code?: string }) => resolve(ack)
        );
      });
      expect(specRollAck.ok).toBe(false);
      expect(specRollAck.code).toBe('SPECTATOR_READ_ONLY');
      await Promise.all(
        COMPANY_IDS.map(
          (cid) =>
            new Promise<void>((resolve) => {
              captainSockets[cid].emit(
                'roll.request',
                {
                  sessionId: srv.getRealSession().id,
                  roundId: 1,
                  companyId: cid,
                  requestId: `load_roll_${cid}`,
                },
                () => resolve()
              );
            })
        )
      );
      const elapsedMs = performance.now() - t0;
      expect(elapsedMs).toBeLessThan(3000);
      expect(srv.getRealSession().phase).toBe('MOVE_SETTLE');
    } finally {
      for (const s of sockets) {
        s.disconnect();
      }
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 45000);

  it('Admin QR configurator updates /api/qr, syncs live to Display, supports preview mode, and survives session reset', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meritum_qr_test_'));
    const srv = await createMeritumServer({ port: 0, pgliteDataDir: tmpDir });
    const baseUrl = `http://127.0.0.1:${srv.port}`;
    const sockets: ClientSocket[] = [];

    try {
      const adminAuth = await fetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'ADMIN', pin: 'MERITUM-ADMIN-2026' }),
      }).then((r) => r.json());

      const adminSock = createClientSocket(baseUrl, {
        auth: { token: adminAuth.token, role: 'ADMIN', sessionId: 'MERITUM' },
      });
      await new Promise<void>((resolve) => adminSock.on('connect', () => resolve()));
      sockets.push(adminSock);

      const displaySock = createClientSocket(baseUrl, {
        auth: { role: 'DISPLAY', sessionId: 'MERITUM' },
      });
      await new Promise<void>((resolve) => displaySock.on('connect', () => resolve()));
      sockets.push(displaySock);

      // Non-admin (DISPLAY) must be rejected when trying to update QR config
      const forbiddenAck = await new Promise<{ ok: boolean; code?: string }>((resolve) => {
        displaySock.emit(
          'admin.updateQrConfig',
          {
            sessionId: srv.getRealSession().id,
            requestId: 'qr_forbidden',
            patch: { title: 'HACKED' },
          },
          (ack: { ok: boolean; code?: string }) => resolve(ack)
        );
      });
      expect(forbiddenAck.ok).toBe(false);
      expect(forbiddenAck.code).toBe('FORBIDDEN_ROLE');

      // Preview query must not mutate persisted QR config
      const previewRes = await fetch(
        `${baseUrl}/api/qr?joinCode=MERITUM&preview=1&customBaseUrl=${encodeURIComponent(
          'https://preview.example.com'
        )}&darkColor=%230F3D91`
      ).then((r) => r.json());
      expect(previewRes.ok).toBe(true);
      expect(previewRes.joinUrl).toBe('https://preview.example.com/play?join=MERITUM');
      expect(previewRes.qrConfig.darkColor).toBe('#0F3D91');

      // Listen for live display update
      const displaySynced = new Promise<{ qr?: { title?: string; customBaseUrl?: string; displaySize?: string } }>(
        (resolve) => {
          displaySock.once('display.modeChanged', (payload) => resolve(payload));
        }
      );

      // Admin updates QR configuration
      const updateAck = await new Promise<{ ok: boolean; data?: { customBaseUrl: string; title: string; displaySize: string } }>((resolve) => {
        adminSock.emit(
          'admin.updateQrConfig',
          {
            sessionId: srv.getRealSession().id,
            requestId: 'qr_update_1',
            patch: {
              customBaseUrl: 'https://meritum.meritumtalks.com',
              title: 'ESCANEA Y JUEGA',
              subtitle: 'Elige tu empresa ahora',
              darkColor: '#0F3D91',
              lightColor: '#FFFFFF',
              displaySize: 'LG',
              errorCorrectionLevel: 'Q',
              margin: 3,
              showUrlText: false,
            },
          },
          (ack: { ok: boolean; data?: { customBaseUrl: string; title: string; displaySize: string } }) =>
            resolve(ack)
        );
      });
      expect(updateAck.ok).toBe(true);
      expect(updateAck.data?.customBaseUrl).toBe('https://meritum.meritumtalks.com');
      expect(updateAck.data?.displaySize).toBe('LG');

      const syncedDisplay = await displaySynced;
      expect(syncedDisplay.qr?.title).toBe('ESCANEA Y JUEGA');
      expect(syncedDisplay.qr?.customBaseUrl).toBe('https://meritum.meritumtalks.com');
      expect(syncedDisplay.qr?.displaySize).toBe('LG');

      // Saved /api/qr now serves the configured base URL & style
      const savedQrRes = await fetch(`${baseUrl}/api/qr?joinCode=MERITUM`).then((r) => r.json());
      expect(savedQrRes.ok).toBe(true);
      expect(savedQrRes.joinUrl).toBe('https://meritum.meritumtalks.com/play?join=MERITUM');
      expect(savedQrRes.qrConfig.darkColor).toBe('#0F3D91');
      expect(savedQrRes.qrConfig.margin).toBe(3);
      expect(savedQrRes.qrConfig.showUrlText).toBe(false);

      // Custom full URL override takes precedence over base URL
      const fullOverrideAck = await new Promise<{ ok: boolean }>((resolve) => {
        adminSock.emit(
          'admin.updateQrConfig',
          {
            sessionId: srv.getRealSession().id,
            requestId: 'qr_update_full',
            patch: { customFullUrl: 'https://meritum.meritumtalks.com/play?join=MERITUM&slot=vip' },
          },
          (ack: { ok: boolean }) => resolve(ack)
        );
      });
      expect(fullOverrideAck.ok).toBe(true);
      const fullQrRes = await fetch(`${baseUrl}/api/qr?joinCode=MERITUM`).then((r) => r.json());
      expect(fullQrRes.joinUrl).toBe('https://meritum.meritumtalks.com/play?join=MERITUM&slot=vip');

      // Resetting the live session preserves the custom QR configuration!
      const resetAck = await new Promise<{ ok: boolean }>((resolve) => {
        adminSock.emit(
          'admin.resetSession',
          { target: 'LIVE', confirmText: 'RESET', requestId: 'qr_reset_preserve' },
          (ack: { ok: boolean }) => resolve(ack)
        );
      });
      expect(resetAck.ok).toBe(true);
      const afterResetQr = await fetch(`${baseUrl}/api/qr?joinCode=MERITUM`).then((r) => r.json());
      expect(afterResetQr.joinUrl).toBe('https://meritum.meritumtalks.com/play?join=MERITUM&slot=vip');
      expect(afterResetQr.qrConfig.title).toBe('ESCANEA Y JUEGA');

      // Resetting QR to defaults works cleanly
      const resetQrAck = await new Promise<{ ok: boolean }>((resolve) => {
        adminSock.emit(
          'admin.updateQrConfig',
          {
            sessionId: srv.getRealSession().id,
            requestId: 'qr_reset_defaults',
            patch: {},
            resetToDefaults: true,
          },
          (ack: { ok: boolean }) => resolve(ack)
        );
      });
      expect(resetQrAck.ok).toBe(true);
      const defaultQrRes = await fetch(`${baseUrl}/api/qr?joinCode=MERITUM`).then((r) => r.json());
      expect(defaultQrRes.qrConfig.customFullUrl).toBe('');
      expect(defaultQrRes.qrConfig.customBaseUrl).toBe('');
      expect(defaultQrRes.qrConfig.title).toBe('ÚNETE A TU CORPORACIÓN');
    } finally {
      for (const s of sockets) {
        s.disconnect();
      }
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 30000);

  it('Police console authenticates with POLICE_PIN, receives live alerts, and enforces mandatory fines via WebSocket', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meritum_police_test_'));
    const srv = await createMeritumServer({ port: 0, pgliteDataDir: tmpDir });
    const baseUrl = `http://127.0.0.1:${srv.port}`;
    const sockets: ClientSocket[] = [];

    try {
      // Wrong PIN rejected
      const badAuth = await fetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'POLICE', pin: 'WRONG' }),
      }).then((r) => r.json());
      expect(badAuth.ok).toBe(false);

      // Valid POLICE PIN succeeds
      const polAuth = await fetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'POLICE', pin: 'MERITUM-POLICE-2026' }),
      }).then((r) => r.json());
      expect(polAuth.ok).toBe(true);
      expect(polAuth.role).toBe('POLICE');

      const policeSock = createClientSocket(baseUrl, {
        auth: { token: polAuth.token, role: 'POLICE', sessionId: 'MERITUM' },
      });
      await new Promise<void>((resolve) => policeSock.on('connect', () => resolve()));
      sockets.push(policeSock);

      // Join OPENAI player socket
      const oaiJoin = await fetch(`${baseUrl}/api/sessions/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ joinCode: 'MERITUM', name: 'Elena', companyId: 'OPENAI' }),
      }).then((r) => r.json());
      const oaiSock = createClientSocket(baseUrl, {
        auth: { token: oaiJoin.token, role: 'TEAM', sessionId: 'MERITUM' },
      });
      await new Promise<void>((resolve) => oaiSock.on('connect', () => resolve()));
      sockets.push(oaiSock);

      // Seed an active game round + open police alert for OPENAI
      const real = srv.getRealSession();
      startNextRound(real, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'srv_pol_r1' });
      real.policeAlerts.push({
        id: 'pol_ws_test_1',
        sessionId: real.id,
        roundId: 1,
        companyId: 'OPENAI',
        kind: 'UNETHICAL_CAUGHT',
        sourceCorner: 'GOVERNMENT',
        title: '🚨 Opción Poco Ética Fallida (Gobierno)',
        detail: 'OpenAI fue sorprendida evadiendo impuesto estatal.',
        status: 'OPEN',
        finedAmountCents: null,
        paidCashCents: 0,
        unpaidReceivableCents: 0,
        fineReason: null,
        finedAtRound: null,
        finedAt: null,
        dismissedAt: null,
        createdAt: new Date().toISOString(),
      });

      const oaiReceivedFine = new Promise<{ id: string; finedAmountCents: number }>((resolve) => {
        oaiSock.once('police.fine', (payload) => resolve(payload));
      });

      const fineAck = await new Promise<{ ok: boolean }>((resolve) => {
        policeSock.emit(
          'police.fine.issue',
          {
            sessionId: real.id,
            requestId: 'ws_pol_fine_1',
            alertId: 'pol_ws_test_1',
            amountCents: toCents(120),
            reason: 'Evasión tributaria detectada',
          },
          (ack: { ok: boolean }) => resolve(ack)
        );
      });
      expect(fineAck.ok).toBe(true);

      const fineNotice = await oaiReceivedFine;
      expect(fineNotice.id).toBe('pol_ws_test_1');
      expect(fineNotice.finedAmountCents).toBe(toCents(120));
      expect(real.teams.OPENAI.cashCents).toBe(toCents(880));

      // Police can also issue a DIRECT discretionary fine to OPENAI with NO prior alert and NO reason!
      const oaiReceivedDirect = new Promise<{ kind: string; finedAmountCents: number }>((resolve) => {
        oaiSock.once('police.fine', (payload) => resolve(payload));
      });
      const directAck = await new Promise<{ ok: boolean }>((resolve) => {
        policeSock.emit(
          'police.fine.direct',
          {
            sessionId: real.id,
            requestId: 'ws_pol_direct_1',
            companyId: 'OPENAI',
            amountCents: toCents(80),
          },
          (ack: { ok: boolean }) => resolve(ack)
        );
      });
      expect(directAck.ok).toBe(true);
      const directNotice = await oaiReceivedDirect;
      expect(directNotice.kind).toBe('DIRECT_FINE');
      expect(directNotice.finedAmountCents).toBe(toCents(80));
      expect(real.teams.OPENAI.cashCents).toBe(toCents(800));
    } finally {
      for (const s of sockets) {
        s.disconnect();
      }
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 30000);

  it('Admin live language switching (ES <-> EN) broadcasts via WebSocket, exposes via /api/health, and persists across session reset', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meritum-lang-test-'));
    const srv = await createMeritumServer({ port: 0, pgliteDataDir: tmpDir });
    const sockets: ClientSocket[] = [];

    try {
      const baseUrl = `http://127.0.0.1:${srv.port}`;

      // Default language is Spanish
      const healthBefore = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
      expect(healthBefore.language).toBe('es');

      const adminAuth = await fetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'ADMIN', pin: 'MERITUM-ADMIN-2026' }),
      }).then((r) => r.json());
      expect(adminAuth.ok).toBe(true);

      const adminSock = createClientSocket(baseUrl, {
        auth: { token: adminAuth.token, role: 'ADMIN' },
        transports: ['websocket'],
      });
      // Unauthenticated listener (simulating a user sitting on a login/join screen!)
      const anonSock = createClientSocket(baseUrl, {
        auth: { role: 'DISPLAY' },
        transports: ['websocket'],
      });
      sockets.push(adminSock, anonSock);

      await Promise.all([
        new Promise<void>((resolve) => adminSock.once('connect', () => resolve())),
        new Promise<void>((resolve) => anonSock.once('connect', () => resolve())),
      ]);

      const langBroadcastPromise = new Promise<{ language: string }>((resolve) => {
        anonSock.once('session.language', (payload: { language: string }) => resolve(payload));
      });

      const switchAck = await new Promise<{ ok: boolean }>((resolve) => {
        adminSock.emit(
          'admin.updateRules',
          {
            sessionId: srv.getRealSession().id,
            patch: { language: 'en' },
            reason: 'Switch event to English',
            requestId: 'lang_ws_en',
          },
          (ack: { ok: boolean }) => resolve(ack)
        );
      });
      expect(switchAck.ok).toBe(true);

      const broadcastPayload = await langBroadcastPromise;
      expect(broadcastPayload.language).toBe('en');

      const healthEn = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
      expect(healthEn.language).toBe('en');

      const availEn = await fetch(`${baseUrl}/api/sessions/availability?joinCode=MERITUM`).then((r) =>
        r.json()
      );
      expect(availEn.language).toBe('en');

      // Wrong PIN now returns English error
      const badPinEn = await fetch(`${baseUrl}/api/auth/role`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'POLICE', pin: 'WRONG' }),
      }).then((r) => r.json());
      expect(badPinEn.ok).toBe(false);
      expect(badPinEn.error).toContain('Incorrect Police PIN');

      // Language persists across LIVE session reset!
      const resetAck = await new Promise<{ ok: boolean }>((resolve) => {
        adminSock.emit(
          'admin.resetSession',
          { target: 'LIVE', confirmText: 'RESET', requestId: 'lang_reset_live' },
          (ack: { ok: boolean }) => resolve(ack)
        );
      });
      expect(resetAck.ok).toBe(true);
      expect(srv.getRealSession().rules.language).toBe('en');
    } finally {
      for (const s of sockets) {
        s.disconnect();
      }
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 30000);
});
