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
});
