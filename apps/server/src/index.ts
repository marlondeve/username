import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import QRCode from 'qrcode';
import { Server as SocketIOServer, Socket } from 'socket.io';
import {
  ActionAck,
  AdminBankInjectionSchema,
  AdminCompensatingEntrySchema,
  AdminUpdateQrConfigSchema,
  BOARD_SIZE_V1,
  BOARD_SIZE_V2,
  BankDilemmaDecideSchema,
  COMPANY_IDS,
  CompanyId,
  DisplayModeChangeSchema,
  GameSession,
  LoanDecideSchema,
  LoanRepaySchema,
  LoanRequestSchema,
  MAX_OPERATORS_PER_TEAM,
  OfferCreateSchema,
  OfferRespondSchema,
  PoliceAlert,
  PoliceAlertArchiveSchema,
  PoliceDirectFineSchema,
  PoliceFineIssueSchema,
  ProductPurchaseSchema,
  ProductQuizActivateSchema,
  ProductQuizAnswerSchema,
  ProductQuizStartSchema,
  QrConfig,
  ReceivablePaySchema,
  RoleSession,
  RoleType,
  RollRequestSchema,
  ServerDecideSchema,
  ServerHackSchema,
  ServerPurchaseRequestSchema,
  ServerReassignSchema,
  ServerRecoverSchema,
  formatMC,
  inferBoardVersion,
  normalizeQrConfig,
} from '@meritum/protocol';
import {
  activateWonProductWithCode,
  appendAuditLog,
  appendEvent,
  archivePoliceAlert,
  assignTeamCaptain,
  buildRoleSessionView,
  calculateRanking,
  closeCurrentRound,
  createGameSession,
  createShareOffer,
  decideBankLoan,
  decideServerUpgrade,
  extendPhaseTimer,
  hackRivalServer,
  issueDirectPoliceFine,
  issuePoliceFine,
  joinTeamParticipant,
  kickParticipant,
  openInvestPhase,
  pauseSession,
  postAdminBankInjection,
  postAdminCompensatingEntry,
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
  updateQrConfig,
  updateSessionRules,
} from '@meritum/game-engine';
import { GameDatabase } from './db.js';
import { DemoGuidedStep, createIsolatedDemoSession, runGuidedDemoStep } from './demo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST_DIR = path.resolve(__dirname, '../../web/dist');
const ROOT_LOGOS_DIR = path.resolve(__dirname, '../../../logos');

/**
 * Preserves BOTH legacy v1_28 (28-tile) and official v2_52 (52-tile) sessions
 * so existing historical games and ledger records are never damaged or deleted.
 */
function isCompatibleSession(s: GameSession): boolean {
  return (
    Array.isArray(s.tiles) &&
    (s.tiles.length === BOARD_SIZE_V1 || s.tiles.length === BOARD_SIZE_V2) &&
    COMPANY_IDS.every((cid) => Boolean(s.teams?.[cid]))
  );
}

/**
 * Only an untouched auto-seeded empty lobby (round 0, no plays, no real participants)
 * from v1_28 can be refreshed cleanly to v2_52 on boot without risking any historical data.
 */
function isUntouchedEmptyLegacyLobby(s: GameSession): boolean {
  return (
    s.tiles.length === BOARD_SIZE_V1 &&
    s.phase === 'LOBBY' &&
    s.currentRoundId === 0 &&
    s.journalEntries.length <= 1 &&
    Object.keys(s.rounds ?? {}).length === 0 &&
    (s.isDemo || (s.participants?.length ?? 0) === 0)
  );
}

export function detectLanIpv4(): string {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] ?? []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

export interface MeritumServerInstance {
  httpServer: http.Server;
  io: SocketIOServer;
  db: GameDatabase;
  port: number;
  getRealSession: () => GameSession;
  getDemoSession: () => GameSession;
  close: () => Promise<void>;
}

export async function createMeritumServer(options?: {
  port?: number;
  pgliteDataDir?: string;
  databaseUrl?: string;
  adminPin?: string;
  bankPin?: string;
  policePin?: string;
}): Promise<MeritumServerInstance> {
  const db = new GameDatabase({
    databaseUrl: options?.databaseUrl,
    pgliteDataDir: options?.pgliteDataDir,
  });
  await db.migrate();

  const adminPin = options?.adminPin ?? process.env.ADMIN_PIN ?? 'MERITUM-ADMIN-2026';
  const bankPin = options?.bankPin ?? process.env.BANK_PIN ?? 'MERITUM-BANK-2026';
  const policePin = options?.policePin ?? process.env.POLICE_PIN ?? 'MERITUM-POLICE-2026';

  const sessions = new Map<string, GameSession>();
  const roleTokens = new Map<string, RoleSession>();

  const existingSessions = await db.loadAllSessions();
  const now = new Date();

  const compatibleSessions: GameSession[] = [];
  for (const s of existingSessions) {
    if (!isCompatibleSession(s)) {
      await db.deleteSession(s.id);
      continue;
    }
    if (!s.boardVersion) {
      s.boardVersion = inferBoardVersion(s.tiles.length);
    }
    // Upgrade untouched blank v1_28 lobby cleanly to v2_52 while preserving every played v1_28 game intact
    if (isUntouchedEmptyLegacyLobby(s)) {
      await db.deleteSession(s.id);
      continue;
    }
    compatibleSessions.push(s);
  }

  let realSession = compatibleSessions.find((s) => !s.isDemo);
  let demoSession = compatibleSessions.find((s) => s.isDemo);

  // Recovery policy on boot (Section 2.3): if a persisted session expired its deadline while server was down,
  // pause it for admin review without repeating charges!
  for (const s of compatibleSessions) {
    if (
      !s.paused &&
      s.phase !== 'LOBBY' &&
      s.phase !== 'FINISHED' &&
      s.phaseDeadlineAt &&
      new Date(s.phaseDeadlineAt).getTime() < now.getTime()
    ) {
      s.paused = true;
      s.pausedRemainingMs = 10000;
      s.phaseDeadlineAt = null;
      if (s.gameDeadlineAt) {
        s.gamePausedRemainingMs = Math.max(
          0,
          new Date(s.gameDeadlineAt).getTime() - now.getTime()
        );
        s.gameDeadlineAt = null;
      }
      appendAuditLog(s, {
        actorId: 'SYSTEM',
        role: 'ADMIN',
        action: 'SERVER_RECOVERY_PAUSE',
        reason: 'El vencimiento de fase ocurrió durante reinicio del servidor; sesión pausada preventivamente sin repetir cargos.',
        createdAt: now.toISOString(),
      });
      await db.saveSession(s);
    }
    sessions.set(s.id, s);
  }

  if (!realSession) {
    realSession = createGameSession({
      id: 'ses_live_meritum',
      joinCode: 'MERITUM',
      name: 'Meritum Market Conquerors — Evento Oficial',
      isDemo: false,
      now,
    });
    await db.saveSession(realSession);
    sessions.set(realSession.id, realSession);
  }

  if (!demoSession) {
    demoSession = createIsolatedDemoSession(now);
    await db.saveSession(demoSession);
    sessions.set(demoSession.id, demoSession);
  }

  const persistedRoleSessions = await db.loadRoleSessions();
  for (const rs of persistedRoleSessions) {
    roleTokens.set(rs.token, rs);
  }

  function findSessionByIdOrCode(idOrCode?: string): GameSession {
    if (!idOrCode) return realSession!;
    const byId = sessions.get(idOrCode);
    if (byId) return byId;
    const upper = idOrCode.toUpperCase();
    for (const s of sessions.values()) {
      if (s.joinCode.toUpperCase() === upper) return s;
    }
    return realSession!;
  }

  const app = express();
  app.use(cors());
  app.use(express.json());
  if (fs.existsSync(ROOT_LOGOS_DIR)) {
    app.use('/logos', express.static(ROOT_LOGOS_DIR));
  }

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: '*' },
  });

  // Track socket metadata for targeted role-filtered syncs
  interface SocketMeta {
    sessionId: string;
    role: RoleType;
    companyId?: CompanyId;
    participantId?: string;
  }
  const socketMetaMap = new Map<string, SocketMeta>();

  function broadcastSessionSync(
    session: GameSession,
    extraEvent?: { name: string; payload: unknown } | { name: string; payload: unknown }[]
  ) {
    const nowTime = new Date();
    const extraEvents = extraEvent
      ? Array.isArray(extraEvent)
        ? extraEvent
        : [extraEvent]
      : [];
    const viewCache = new Map<string, ReturnType<typeof buildRoleSessionView>>();

    for (const [socketId, meta] of socketMetaMap.entries()) {
      if (meta.sessionId !== session.id) continue;
      const sock = io.sockets.sockets.get(socketId);
      if (!sock) continue;
      for (const ev of extraEvents) {
        sock.emit(ev.name, ev.payload);
      }
      const cacheKey = `${meta.role}:${meta.companyId ?? ''}:${meta.participantId ?? ''}`;
      let view = viewCache.get(cacheKey);
      if (!view) {
        view = buildRoleSessionView(
          session,
          {
            role: meta.role,
            companyId: meta.companyId,
            participantId: meta.participantId,
          },
          nowTime
        );
        viewCache.set(cacheKey, view);
      }
      sock.emit('state.sync', view);
    }
  }

  function emitPoliceAlertToOfficers(session: GameSession, alert: PoliceAlert) {
    for (const [socketId, sMeta] of socketMetaMap.entries()) {
      if (
        sMeta.sessionId === session.id &&
        (sMeta.role === 'POLICE' || sMeta.role === 'ADMIN')
      ) {
        io.sockets.sockets.get(socketId)?.emit('police.alert', alert);
      }
    }
  }

  // REST Endpoints
  app.get('/api/health', (_req, res) => {
    const lanIp = detectLanIpv4();
    res.json({
      ok: true,
      serverNow: new Date().toISOString(),
      dbEngine: db.sql.engineName,
      connectedSockets: io.engine.clientsCount,
      lanIp,
      realSessionId: realSession!.id,
      realJoinCode: realSession!.joinCode,
      demoSessionId: demoSession!.id,
      demoJoinCode: demoSession!.joinCode,
      language: realSession!.rules.language,
      demoLanguage: demoSession!.rules.language,
    });
  });

  app.get('/api/qr', async (req, res) => {
    try {
      const requestedKey = String(
        req.query.sessionId || req.query.joinCode || realSession!.joinCode
      );
      const targetSession = findSessionByIdOrCode(requestedKey);
      const joinCode = String(req.query.joinCode || targetSession.joinCode);
      const savedQr = normalizeQrConfig(targetSession.display.qr);

      let effectiveQr: QrConfig = savedQr;
      if (req.query.preview === '1') {
        const previewPatch: Partial<QrConfig> = {};
        if (typeof req.query.customBaseUrl === 'string') {
          previewPatch.customBaseUrl = req.query.customBaseUrl;
        }
        if (typeof req.query.customFullUrl === 'string') {
          previewPatch.customFullUrl = req.query.customFullUrl;
        }
        if (typeof req.query.darkColor === 'string') {
          previewPatch.darkColor = req.query.darkColor;
        }
        if (typeof req.query.lightColor === 'string') {
          previewPatch.lightColor = req.query.lightColor;
        }
        if (typeof req.query.errorCorrectionLevel === 'string') {
          previewPatch.errorCorrectionLevel = req.query
            .errorCorrectionLevel as QrConfig['errorCorrectionLevel'];
        }
        if (typeof req.query.margin === 'string' && req.query.margin.trim() !== '') {
          previewPatch.margin = Number(req.query.margin);
        }
        effectiveQr = normalizeQrConfig({ ...savedQr, ...previewPatch });
      }

      const forwardedHost = String(req.headers['x-forwarded-host'] || '')
        .split(',')[0]
        .trim();
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
        .split(',')[0]
        .trim();
      const forwardedPrefix = String(
        req.headers['x-forwarded-prefix'] || req.query.basePath || ''
      )
        .trim()
        .replace(/\/+$/, '');
      const hostHeader = forwardedHost || req.headers.host || `${detectLanIpv4()}:${port}`;
      const lanIp = detectLanIpv4();
      const effectiveHost = hostHeader.replace(/^(localhost|127\.0\.0\.1)/i, lanIp);
      const proto = forwardedProto || req.protocol;
      const autoBaseUrl =
        process.env.PUBLIC_BASE_URL && process.env.PUBLIC_BASE_URL.trim().length > 0
          ? process.env.PUBLIC_BASE_URL.trim().replace(/\/+$/, '')
          : `${proto}://${effectiveHost}${forwardedPrefix}`;

      const hasValidCustomFull = /^https?:\/\/.+/i.test(effectiveQr.customFullUrl);
      const hasValidCustomBase = /^https?:\/\/.+/i.test(effectiveQr.customBaseUrl);
      const baseUrl = hasValidCustomBase ? effectiveQr.customBaseUrl : autoBaseUrl;
      const joinUrl = hasValidCustomFull
        ? effectiveQr.customFullUrl
        : `${baseUrl}/play?join=${encodeURIComponent(joinCode)}`;

      const qrDataUrl = await QRCode.toDataURL(joinUrl, {
        errorCorrectionLevel: effectiveQr.errorCorrectionLevel,
        margin: effectiveQr.margin,
        width: req.query.hiRes === '1' ? 1024 : 400,
        color: {
          dark: effectiveQr.darkColor,
          light: effectiveQr.lightColor,
        },
      });
      res.json({
        ok: true,
        joinCode,
        joinUrl,
        baseUrl,
        autoBaseUrl,
        lanIp,
        qrConfig: effectiveQr,
        qrDataUrl,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: String(err) });
    }
  });

  app.post('/api/auth/role', async (req, res) => {
    const { role, pin, sessionId } = req.body as {
      role: 'ADMIN' | 'BANK' | 'DISPLAY' | 'POLICE';
      pin?: string;
      sessionId?: string;
    };
    const targetSession = findSessionByIdOrCode(sessionId);
    const isEn = targetSession.rules.language === 'en';

    if (role === 'ADMIN') {
      if (pin !== adminPin) {
        res.status(401).json({
          ok: false,
          code: 'INVALID_PIN',
          error: isEn ? 'Incorrect Admin PIN.' : 'PIN de Administración incorrecto.',
        });
        return;
      }
    } else if (role === 'BANK') {
      if (pin !== bankPin) {
        res.status(401).json({
          ok: false,
          code: 'INVALID_PIN',
          error: isEn ? 'Incorrect Bank PIN.' : 'PIN de Banca incorrecto.',
        });
        return;
      }
    } else if (role === 'POLICE') {
      if (pin !== policePin) {
        res.status(401).json({
          ok: false,
          code: 'INVALID_PIN',
          error: isEn ? 'Incorrect Police PIN.' : 'PIN de Policía incorrecto.',
        });
        return;
      }
    } else if (role !== 'DISPLAY') {
      res.status(400).json({
        ok: false,
        code: 'INVALID_ROLE',
        error: isEn ? 'Invalid role.' : 'Rol inválido.',
      });
      return;
    }

    const token = `tok_${role.toLowerCase()}_${crypto.randomUUID().replace(/-/g, '')}`;
    const roleSession: RoleSession = {
      token,
      sessionId: targetSession.id,
      role,
    };
    roleTokens.set(token, roleSession);
    await db.saveRoleSession(roleSession);

    res.json({
      ok: true,
      token,
      role,
      sessionId: targetSession.id,
      view: buildRoleSessionView(targetSession, { role }),
    });
  });

  app.get('/api/sessions/availability', (req, res) => {
    const joinCode = String(req.query.joinCode || 'MERITUM');
    const targetSession = findSessionByIdOrCode(joinCode);
    const participantCounts = {} as Record<CompanyId, number>;
    const spectatorCounts = {} as Record<CompanyId, number>;
    const hasCaptainByCompany = {} as Record<CompanyId, boolean>;
    const captainNames = {} as Record<CompanyId, string | null>;
    const occupiedCompanies: CompanyId[] = [];
    for (const cid of COMPANY_IDS) {
      const members = targetSession.participants.filter((p) => p.companyId === cid);
      const captain =
        members.find((p) => p.id === targetSession.teams[cid].captainParticipantId) ??
        members.find((p) => p.isCaptain) ??
        null;
      participantCounts[cid] = members.length;
      spectatorCounts[cid] = captain ? Math.max(0, members.length - 1) : members.length;
      hasCaptainByCompany[cid] = Boolean(captain);
      captainNames[cid] = captain?.name ?? null;
      if (captain) {
        occupiedCompanies.push(cid);
      }
    }
    res.json({
      ok: true,
      sessionId: targetSession.id,
      joinCode: targetSession.joinCode,
      language: targetSession.rules.language,
      maxOperatorsPerTeam: MAX_OPERATORS_PER_TEAM,
      maxParticipantsPerTeam: MAX_OPERATORS_PER_TEAM,
      participantCounts,
      spectatorCounts,
      hasCaptainByCompany,
      captainNames,
      occupiedCompanies,
    });
  });

  app.post('/api/sessions/join', async (req, res) => {
    const { joinCode, name, companyId, participantId, token } = req.body as {
      joinCode?: string;
      name?: string;
      companyId?: CompanyId;
      participantId?: string;
      token?: string;
    };

    if (token && roleTokens.has(token)) {
      const existingRole = roleTokens.get(token)!;
      const targetSession = findSessionByIdOrCode(existingRole.sessionId);
      let rejoinedCaptain = false;
      if (existingRole.participantId && existingRole.companyId) {
        const rejoined = joinTeamParticipant(targetSession, {
          participantId: existingRole.participantId,
          name: name || 'Participante',
          companyId: existingRole.companyId,
        });
        rejoinedCaptain = Boolean(rejoined.data?.isCaptain);
        await db.saveSession(targetSession);
        broadcastSessionSync(targetSession);
      }
      res.json({
        ok: true,
        token,
        role: existingRole.role,
        companyId: existingRole.companyId,
        participantId: existingRole.participantId,
        isCaptain: rejoinedCaptain,
        isSpectator: existingRole.role === 'TEAM' ? !rejoinedCaptain : false,
        sessionId: targetSession.id,
        view: buildRoleSessionView(targetSession, {
          role: existingRole.role,
          companyId: existingRole.companyId,
          participantId: existingRole.participantId,
        }),
      });
      return;
    }

    const targetSession = findSessionByIdOrCode(joinCode);
    if (!name || !name.trim() || !companyId || !COMPANY_IDS.includes(companyId)) {
      const isEn = targetSession.rules.language === 'en';
      res.status(400).json({
        ok: false,
        code: 'INVALID_JOIN_PARAMS',
        error: isEn
          ? `Please enter your name and select one of the ${COMPANY_IDS.length} corporations.`
          : `Debes indicar tu nombre y seleccionar una de las ${COMPANY_IDS.length} empresas.`,
      });
      return;
    }

    const joined = joinTeamParticipant(targetSession, {
      participantId,
      name: name.trim(),
      companyId,
    });

    if (!joined.ok || !joined.data) {
      res.status(400).json(joined);
      return;
    }

    const newToken = `tok_team_${crypto.randomUUID().replace(/-/g, '')}`;
    const roleSession: RoleSession = {
      token: newToken,
      sessionId: targetSession.id,
      role: 'TEAM',
      companyId,
      participantId: joined.data.id,
    };
    roleTokens.set(newToken, roleSession);
    await db.saveRoleSession(roleSession);
    await db.saveSession(targetSession);

    broadcastSessionSync(targetSession);

    res.json({
      ok: true,
      token: newToken,
      role: 'TEAM',
      companyId,
      participantId: joined.data.id,
      isCaptain: joined.data.isCaptain,
      isSpectator: !joined.data.isCaptain,
      sessionId: targetSession.id,
      view: buildRoleSessionView(targetSession, {
        role: 'TEAM',
        companyId,
        participantId: joined.data.id,
      }),
    });
  });

  // Export General Ledger as CSV (Section 4.3 & 4.2)
  app.get('/api/sessions/:id/export/ledger.csv', (req, res) => {
    const session = findSessionByIdOrCode(req.params.id);
    const rows: string[] = [
      'Sequence,EntryId,Round,Phase,Kind,Actor,IdempotencyKey,Owner,AccountType,DebitMC,CreditMC,Memo,CreatedAt',
    ];
    for (const entry of session.journalEntries) {
      for (const line of entry.lines) {
        const debitMc = (line.debitCents / 100).toFixed(2);
        const creditMc = (line.creditCents / 100).toFixed(2);
        const safeMemo = `"${line.memo.replace(/"/g, '""')}"`;
        rows.push(
          [
            entry.sequence,
            entry.id,
            entry.roundId,
            entry.phase,
            entry.kind,
            entry.actorId,
            entry.idempotencyKey,
            line.ownerId,
            line.accountType,
            debitMc,
            creditMc,
            safeMemo,
            entry.createdAt,
          ].join(',')
        );
      }
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="meritum_ledger_${session.joinCode}.csv"`
    );
    res.send(rows.join('\n'));
  });

  // Export Final Results, KPIs & Audit Log as JSON (Section 4.2 & 5.5)
  app.get('/api/sessions/:id/export/results.json', (req, res) => {
    const session = findSessionByIdOrCode(req.params.id);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="meritum_results_${session.joinCode}.json"`
    );
    res.send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          sessionId: session.id,
          joinCode: session.joinCode,
          name: session.name,
          isDemo: session.isDemo,
          phase: session.phase,
          currentRoundId: session.currentRoundId,
          ranking: session.ranking,
          teams: session.teams,
          bankCashCents: session.bankCashCents,
          products: session.products,
          loans: session.loans,
          receivables: session.receivables,
          auditLogs: session.auditLogs,
        },
        null,
        2
      )
    );
  });

  // WebSocket Connection & Contract Handler
  io.on('connection', (socket: Socket) => {
    const authToken = String(socket.handshake.auth?.token || socket.handshake.query?.token || '');
    const requestedSession = String(
      socket.handshake.auth?.sessionId || socket.handshake.query?.sessionId || ''
    );
    const requestedRole = String(
      socket.handshake.auth?.role || socket.handshake.query?.role || 'DISPLAY'
    ) as RoleType;

    let meta: SocketMeta;
    if (authToken && roleTokens.has(authToken)) {
      const rs = roleTokens.get(authToken)!;
      const targetSession = findSessionByIdOrCode(requestedSession || rs.sessionId);
      meta = {
        sessionId: targetSession.id,
        role: rs.role,
        companyId: rs.companyId,
        participantId: rs.participantId,
      };
      if (rs.participantId) {
        const part = targetSession.participants.find((p) => p.id === rs.participantId);
        if (part) {
          part.connected = true;
          part.lastSeenAt = new Date().toISOString();
        }
      }
    } else {
      const targetSession = findSessionByIdOrCode(requestedSession);
      meta = {
        sessionId: targetSession.id,
        role: requestedRole === 'DISPLAY' ? 'DISPLAY' : 'DISPLAY',
      };
    }

    socketMetaMap.set(socket.id, meta);
    const currentSession = findSessionByIdOrCode(meta.sessionId);
    socket.emit(
      'state.sync',
      buildRoleSessionView(currentSession, {
        role: meta.role,
        companyId: meta.companyId,
        participantId: meta.participantId,
      })
    );

    socket.on(
      'session.join',
      async (
        payload: {
          sessionId?: string;
          joinCode?: string;
          token?: string;
          name?: string;
          companyId?: CompanyId;
          participantId?: string;
          requestId?: string;
        },
        cb?: (ack: ActionAck) => void
      ) => {
        const requestId = payload?.requestId ?? 'join_req';
        try {
          if (payload.token && roleTokens.has(payload.token)) {
            const rs = roleTokens.get(payload.token)!;
            const target = findSessionByIdOrCode(payload.sessionId || payload.joinCode || rs.sessionId);
            meta = {
              sessionId: target.id,
              role: rs.role,
              companyId: rs.companyId,
              participantId: rs.participantId,
            };
            socketMetaMap.set(socket.id, meta);
            let participantStatusChanged = false;
            if (rs.participantId) {
              const part = target.participants.find((p) => p.id === rs.participantId);
              if (part) {
                if (!part.connected) {
                  participantStatusChanged = true;
                }
                part.connected = true;
                part.lastSeenAt = new Date().toISOString();
                await db.saveSession(target);
              }
            }
            const view = buildRoleSessionView(target, meta);
            socket.emit('state.sync', view);
            if (participantStatusChanged) {
              broadcastSessionSync(target);
            }
            cb?.({ ok: true, requestId, data: view, sessionVersion: target.version });
            return;
          }

          if (payload.name && payload.companyId) {
            const target = findSessionByIdOrCode(payload.joinCode || payload.sessionId);
            const joined = joinTeamParticipant(target, {
              participantId: payload.participantId,
              name: payload.name,
              companyId: payload.companyId,
            });
            if (!joined.ok || !joined.data) {
              cb?.({ ...joined, requestId });
              return;
            }
            const token = `tok_team_${crypto.randomUUID().replace(/-/g, '')}`;
            const rs: RoleSession = {
              token,
              sessionId: target.id,
              role: 'TEAM',
              companyId: payload.companyId,
              participantId: joined.data.id,
            };
            roleTokens.set(token, rs);
            await db.saveRoleSession(rs);
            await db.saveSession(target);

            meta = {
              sessionId: target.id,
              role: 'TEAM',
              companyId: payload.companyId,
              participantId: joined.data.id,
            };
            socketMetaMap.set(socket.id, meta);
            broadcastSessionSync(target);
            cb?.({
              ok: true,
              requestId,
              data: {
                token,
                participant: joined.data,
                view: buildRoleSessionView(target, meta),
              },
              sessionVersion: target.version,
            });
            return;
          }

          // Switch active session (e.g. Admin/Bank/Display toggling between Live and Demo session)
          if (payload.sessionId || payload.joinCode) {
            const target = findSessionByIdOrCode(payload.sessionId || payload.joinCode);
            meta.sessionId = target.id;
            socketMetaMap.set(socket.id, meta);
            const view = buildRoleSessionView(target, meta);
            socket.emit('state.sync', view);
            cb?.({ ok: true, requestId, data: view, sessionVersion: target.version });
            return;
          }

          cb?.({ ok: false, requestId, code: 'INVALID_JOIN', error: 'Datos de unión incompletos.' });
        } catch (err) {
          cb?.({ ok: false, requestId, code: 'SERVER_ERROR', error: String(err) });
        }
      }
    );

    socket.on('roll.request', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = RollRequestSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message ?? 'Invalid roll request',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const phaseBefore = session.phase;
      const ack = submitTeamRoll(session, req.companyId, {
        role: meta.role,
        actorId: meta.companyId ?? 'ADMIN',
        participantId: meta.participantId,
        requestId: req.requestId,
      });

      if (ack.ok) {
        await db.saveSession(session);
        const eventsToEmit: { name: string; payload: unknown }[] = [
          {
            name: 'roll.confirmed',
            payload: { roundId: session.currentRoundId, companyId: req.companyId },
          },
        ];
        if (phaseBefore === 'ROLL' && session.phase === 'MOVE_SETTLE') {
          const r = session.rounds[session.currentRoundId];
          eventsToEmit.push(
            {
              name: 'round.reveal',
              payload: { roundId: session.currentRoundId, rolls: r?.rolls },
            },
            {
              name: 'movement.resolved',
              payload: {
                roundId: session.currentRoundId,
                transfers: r?.settlementTransfers ?? [],
              },
            },
            {
              name: 'ranking.updated',
              payload: { ranking: session.ranking },
            }
          );
        }
        broadcastSessionSync(session, eventsToEmit);
      }
      cb?.(ack);
    });

    socket.on('product.purchase', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = ProductPurchaseSchema.safeParse(raw);
      cb?.({
        ok: false,
        requestId: parsed.success ? parsed.data.requestId : 'invalid',
        code: 'QUIZ_REQUIRED',
        error:
          'Para adquirir tu casilla debes responder correctamente la pregunta de opción múltiple del producto.',
      });
    });

    socket.on('product.quiz.start', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = ProductQuizStartSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para iniciar pregunta de adquisición de casilla.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = startProductQuizChallenge(
        session,
        { companyId: req.companyId, tileIndex: req.tileIndex },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session);
      }
      cb?.(ack);
    });

    socket.on('product.quiz.answer', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = ProductQuizAnswerSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para responder pregunta de casilla.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = submitProductQuizAnswer(
        session,
        {
          companyId: req.companyId,
          challengeId: req.challengeId,
          selectedOptionIndex: req.selectedOptionIndex,
        },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session, {
          name: 'ranking.updated',
          payload: { ranking: session.ranking },
        });
      }
      cb?.(ack);
    });

    socket.on('product.quiz.activate', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = ProductQuizActivateSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Ingresa un código físico válido de 3 caracteres para activar el producto.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = activateWonProductWithCode(
        session,
        {
          companyId: req.companyId,
          challengeId: req.challengeId,
          code: req.code,
        },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session, {
          name: 'ranking.updated',
          payload: { ranking: session.ranking },
        });
      }
      cb?.(ack);
    });

    socket.on('server.purchase.request', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = ServerPurchaseRequestSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Ingresa un código de 4 caracteres válido para comprar el servidor.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = requestServerUpgrade(
        session,
        { companyId: req.companyId, tileIndex: req.tileIndex, code: req.code },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session, [
          {
            name: 'ledger.posted',
            payload: { roundId: session.currentRoundId, kind: 'SERVER_PURCHASE' },
          },
          {
            name: 'ranking.updated',
            payload: { ranking: session.ranking },
          },
        ]);
      }
      cb?.(ack);
    });

    socket.on('server.reassign', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = ServerReassignSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para reasignar servidor.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = reassignTeamServer(
        session,
        {
          companyId: req.companyId,
          fromTileIndex: req.fromTileIndex,
          toTileIndex: req.toTileIndex,
        },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session, {
          name: 'ranking.updated',
          payload: { ranking: session.ranking },
        });
      }
      cb?.(ack);
    });

    socket.on('server.hack', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = ServerHackSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Ingresa un código físico de 4 caracteres válido para hackear un servidor.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const policeCountBefore = (session.policeAlerts ?? []).length;
      const ack = hackRivalServer(
        session,
        {
          companyId: req.companyId,
          targetTileIndex: req.targetTileIndex ?? null,
          code: req.code,
        },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok && ack.data) {
        await db.saveSession(session);
        broadcastSessionSync(session, [
          {
            name: 'server.hacked',
            payload: {
              mode: ack.data.mode,
              victimCompanyId: ack.data.victimCompanyId,
              victimTileIndex: ack.data.victimTileIndex,
              victimProductName: ack.data.victimProductName,
              effectiveFromRound: ack.data.effectiveFromRound,
            },
          },
          {
            name: 'ranking.updated',
            payload: { ranking: session.ranking },
          },
        ]);
        const newAlerts = (session.policeAlerts ?? []).slice(policeCountBefore);
        for (const alert of newAlerts) {
          emitPoliceAlertToOfficers(session, alert);
        }
      }
      cb?.(ack);
    });

    socket.on('server.recover', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = ServerRecoverSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para recuperar el servidor hackeado.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = recoverHackedServer(
        session,
        {
          companyId: req.companyId,
          upgradeId: req.upgradeId,
          targetTileIndex: req.targetTileIndex,
        },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok && ack.data) {
        await db.saveSession(session);
        broadcastSessionSync(session, [
          {
            name: 'server.recovered',
            payload: {
              upgradeId: ack.data.upgradeId,
              companyId: ack.data.companyId,
              attackerLostServer: ack.data.attackerLostServer,
              targetTileIndex: ack.data.targetTileIndex,
              targetProductName: ack.data.targetProductName,
              costCents: ack.data.costCents,
              effectiveFromRound: ack.data.effectiveFromRound,
              shielded: ack.data.shielded,
            },
          },
          {
            name: 'ledger.posted',
            payload: { roundId: session.currentRoundId, kind: 'SERVER_RECOVERY' },
          },
          {
            name: 'ranking.updated',
            payload: { ranking: session.ranking },
          },
        ]);
      }
      cb?.(ack);
    });

    socket.on('bank.dilemma.decide', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = BankDilemmaDecideSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para resolver factura bancaria.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const policeCountBefore = (session.policeAlerts ?? []).length;
      const ack = resolveBankInvoiceDilemma(
        session,
        {
          companyId: req.companyId,
          dilemmaId: req.dilemmaId,
          decision: req.decision,
        },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        const eventsToEmit: { name: string; payload: unknown }[] = [
          {
            name: 'ranking.updated',
            payload: { ranking: session.ranking },
          },
        ];
        if (
          ack.data &&
          (ack.data.paidCashCents > 0 ||
            ack.data.unpaidReceivableCents > 0 ||
            ack.data.creditedCashCents > 0)
        ) {
          eventsToEmit.push({
            name: 'ledger.posted',
            payload: {
              roundId: session.currentRoundId,
              kind:
                ack.data.creditedCashCents > 0
                  ? 'CORNER_CARD_GAIN'
                  : ack.data.caught
                    ? 'BANK_INVOICE_PENALTY'
                    : 'BANK_INVOICE_PAYMENT',
            },
          });
        }
        broadcastSessionSync(session, eventsToEmit);
        const newAlerts = (session.policeAlerts ?? []).slice(policeCountBefore);
        for (const alert of newAlerts) {
          emitPoliceAlertToOfficers(session, alert);
        }
      }
      if (ack.ok && ack.data && meta.role === 'TEAM') {
        cb?.({
          ...ack,
          data: {
            ...ack.data,
            caught: false,
          },
        });
      } else {
        cb?.(ack);
      }
    });

    socket.on('police.fine.direct', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = PoliceDirectFineSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error:
            parsed.error.issues[0]?.message ??
            'Datos inválidos para emitir multa policial directa.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = issueDirectPoliceFine(
        session,
        {
          companyId: req.companyId,
          amountCents: req.amountCents,
          reason: req.reason,
        },
        {
          role: meta.role,
          actorId: meta.role === 'POLICE' ? 'POLICE' : 'ADMIN',
          requestId: req.requestId,
        }
      );
      if (ack.ok && ack.data) {
        await db.saveSession(session);
        broadcastSessionSync(session, [
          {
            name: 'ledger.posted',
            payload: { roundId: session.currentRoundId, kind: 'POLICE_FINE' },
          },
          {
            name: 'ranking.updated',
            payload: { ranking: session.ranking },
          },
        ]);
        for (const [socketId, sMeta] of socketMetaMap.entries()) {
          if (
            sMeta.sessionId === session.id &&
            sMeta.role === 'TEAM' &&
            sMeta.companyId === ack.data.alert.companyId
          ) {
            io.sockets.sockets.get(socketId)?.emit('police.fine', ack.data.alert);
          }
        }
      }
      cb?.(ack);
    });

    socket.on('police.fine.issue', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = PoliceFineIssueSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message ?? 'Datos inválidos para emitir multa policial.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = issuePoliceFine(
        session,
        {
          alertId: req.alertId,
          amountCents: req.amountCents,
          reason: req.reason,
        },
        {
          role: meta.role,
          actorId: meta.role === 'POLICE' ? 'POLICE' : 'ADMIN',
          requestId: req.requestId,
        }
      );
      if (ack.ok && ack.data) {
        await db.saveSession(session);
        broadcastSessionSync(session, [
          {
            name: 'ledger.posted',
            payload: { roundId: session.currentRoundId, kind: 'POLICE_FINE' },
          },
          {
            name: 'ranking.updated',
            payload: { ranking: session.ranking },
          },
        ]);
        for (const [socketId, sMeta] of socketMetaMap.entries()) {
          if (
            sMeta.sessionId === session.id &&
            sMeta.role === 'TEAM' &&
            sMeta.companyId === ack.data.alert.companyId
          ) {
            io.sockets.sockets.get(socketId)?.emit('police.fine', ack.data.alert);
          }
        }
      }
      cb?.(ack);
    });

    socket.on('police.alert.archive', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = PoliceAlertArchiveSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para archivar alerta policial.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = archivePoliceAlert(
        session,
        { alertId: req.alertId, reopen: req.reopen },
        {
          role: meta.role,
          actorId: meta.role === 'POLICE' ? 'POLICE' : 'ADMIN',
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session);
      }
      cb?.(ack);
    });

    socket.on('server.decide', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = ServerDecideSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para decisión de servidor.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = decideServerUpgrade(
        session,
        { upgradeId: req.upgradeId, decision: req.decision, reason: req.reason },
        {
          role: meta.role,
          actorId: meta.role === 'BANK' ? 'BANK' : 'ADMIN',
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session, {
          name: 'ranking.updated',
          payload: { ranking: session.ranking },
        });
      }
      cb?.(ack);
    });

    socket.on('offer.create', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = OfferCreateSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para crear oferta.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = createShareOffer(
        session,
        {
          buyerCompanyId: req.buyerCompanyId,
          sellerCompanyId: req.sellerCompanyId,
          tileIndex: req.tileIndex,
          priceCents: req.priceCents,
          expiresAtRound: req.expiresAtRound,
        },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session);
      }
      cb?.(ack);
    });

    socket.on('offer.respond', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = OfferRespondSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para responder oferta.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = respondToShareOffer(
        session,
        {
          offerId: req.offerId,
          actorCompanyId: req.actorCompanyId,
          decision: req.decision,
          counterPriceCents: req.counterPriceCents,
        },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session, {
          name: 'ranking.updated',
          payload: { ranking: session.ranking },
        });
      }
      cb?.(ack);
    });

    socket.on('loan.request', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = LoanRequestSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para solicitud de préstamo.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = requestBankLoan(
        session,
        { companyId: req.companyId, principalCents: req.principalCents },
        {
          role: meta.role,
          actorId: meta.companyId ?? 'ADMIN',
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session);
      }
      cb?.(ack);
    });

    socket.on('loan.decide', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = LoanDecideSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para decisión de préstamo.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = decideBankLoan(
        session,
        { loanId: req.loanId, decision: req.decision, reason: req.reason },
        {
          role: meta.role,
          actorId: meta.role === 'BANK' ? 'BANK' : 'ADMIN',
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        const eventsToEmit: { name: string; payload: unknown }[] = [
          {
            name: 'ranking.updated',
            payload: { ranking: session.ranking },
          },
        ];
        if (req.decision === 'APPROVE') {
          eventsToEmit.unshift({
            name: 'ledger.posted',
            payload: { roundId: session.currentRoundId, kind: 'LOAN_DISBURSEMENT' },
          });
        } else if (ack.data) {
          eventsToEmit.unshift({
            name: 'loan.rejected',
            payload: {
              loanId: ack.data.id,
              companyId: ack.data.borrowerCompanyId,
              principalCents: ack.data.principalCents,
              reason: ack.data.reason ?? 'Rechazado por la Banca',
            },
          });
        }
        broadcastSessionSync(session, eventsToEmit);
      }
      cb?.(ack);
    });

    socket.on('loan.repay', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = LoanRepaySchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para amortización de préstamo.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = repayBankLoan(
        session,
        { companyId: req.companyId, loanId: req.loanId, amountCents: req.amountCents },
        {
          role: meta.role,
          actorId: meta.companyId ?? (meta.role === 'BANK' ? 'BANK' : 'ADMIN'),
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session, {
          name: 'ranking.updated',
          payload: { ranking: session.ranking },
        });
      }
      cb?.(ack);
    });

    socket.on('receivable.pay', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = ReceivablePaySchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para pago de deuda.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = settleOpenReceivable(
        session,
        { companyId: req.companyId, receivableId: req.receivableId },
        {
          role: meta.role,
          actorId: meta.companyId ?? (meta.role === 'BANK' ? 'BANK' : 'ADMIN'),
          participantId: meta.participantId,
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session, {
          name: 'ranking.updated',
          payload: { ranking: session.ranking },
        });
      }
      cb?.(ack);
    });

    socket.on('display.modeChanged', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = DisplayModeChangeSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para modo de pantalla.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = setDisplayMode(session, req, {
        role: meta.role,
        actorId: 'ADMIN',
        requestId: req.requestId,
      });
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session, {
          name: 'display.modeChanged',
          payload: session.display,
        });
      }
      cb?.(ack);
    });

    socket.on('admin.updateQrConfig', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = AdminUpdateQrConfigSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message ?? 'Datos inválidos para configuración del QR.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = updateQrConfig(
        session,
        { patch: req.patch, resetToDefaults: req.resetToDefaults },
        {
          role: meta.role,
          actorId: 'ADMIN',
          requestId: req.requestId,
        }
      );
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session, {
          name: 'display.modeChanged',
          payload: session.display,
        });
      }
      cb?.(ack);
    });

    socket.on(
      'admin.pause',
      async (payload: { sessionId?: string; requestId?: string }, cb?: (ack: ActionAck) => void) => {
        const session = findSessionByIdOrCode(payload?.sessionId || meta.sessionId);
        const ack = pauseSession(session, {
          role: meta.role,
          actorId: 'ADMIN',
          requestId: payload?.requestId ?? 'pause',
        });
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session);
        }
        cb?.(ack);
      }
    );

    socket.on(
      'admin.resume',
      async (payload: { sessionId?: string; requestId?: string }, cb?: (ack: ActionAck) => void) => {
        const session = findSessionByIdOrCode(payload?.sessionId || meta.sessionId);
        const ack = resumeSession(session, {
          role: meta.role,
          actorId: 'ADMIN',
          requestId: payload?.requestId ?? 'resume',
        });
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session);
        }
        cb?.(ack);
      }
    );

    socket.on(
      'admin.extendTimer',
      async (
        payload: { sessionId?: string; extraSeconds?: number; requestId?: string },
        cb?: (ack: ActionAck) => void
      ) => {
        const session = findSessionByIdOrCode(payload?.sessionId || meta.sessionId);
        const ack = extendPhaseTimer(session, payload?.extraSeconds ?? 15, {
          role: meta.role,
          actorId: 'ADMIN',
          requestId: payload?.requestId ?? 'ext',
        });
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session);
        }
        cb?.(ack);
      }
    );

    socket.on(
      'admin.advancePhase',
      async (payload: { sessionId?: string; requestId?: string }, cb?: (ack: ActionAck) => void) => {
        const requestId = payload?.requestId ?? 'adv';
        if (meta.role !== 'ADMIN') {
          cb?.({
            ok: false,
            requestId,
            code: 'FORBIDDEN_ROLE',
            error: 'Solo Administración puede avanzar fases.',
          });
          return;
        }
        const session = findSessionByIdOrCode(payload?.sessionId || meta.sessionId);
        const ctx = { role: 'ADMIN' as const, actorId: 'ADMIN' as const, requestId };
        let ack: ActionAck;

        if (session.phase === 'LOBBY' || session.phase === 'ROUND_CLOSE') {
          ack = startNextRound(session, ctx);
        } else if (session.phase === 'ROLL') {
          ack = resolveMoveAndSettle(session, ctx);
        } else if (session.phase === 'MOVE_SETTLE') {
          ack = openInvestPhase(session, ctx);
        } else if (session.phase === 'INVEST') {
          ack = closeCurrentRound(session, ctx);
        } else {
          ack = {
            ok: false,
            requestId,
            code: 'ALREADY_FINISHED',
            error: 'La partida ya ha finalizado.',
          };
        }

        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session, {
            name: 'round.phaseChanged',
            payload: { roundId: session.currentRoundId, phase: session.phase },
          });
        }
        cb?.(ack);
      }
    );

    socket.on(
      'admin.finishAfterRound',
      async (
        payload: { sessionId?: string; immediateIfClosed?: boolean; requestId?: string },
        cb?: (ack: ActionAck) => void
      ) => {
        const requestId = payload?.requestId ?? 'fin';
        if (meta.role !== 'ADMIN') {
          cb?.({
            ok: false,
            requestId,
            code: 'FORBIDDEN_ROLE',
            error: 'Solo Administración puede finalizar la partida.',
          });
          return;
        }
        const session = findSessionByIdOrCode(payload?.sessionId || meta.sessionId);
        if (session.phase === 'FINISHED') {
          cb?.({
            ok: true,
            requestId,
            data: { phase: session.phase, finishScheduledAfterRound: true },
            sessionVersion: session.version,
          });
          return;
        }

        const now = new Date();
        const createdAt = now.toISOString();
        const adminCtx = { role: 'ADMIN' as const, actorId: 'ADMIN' as const, requestId, now };

        // Unpause cleanly so closing steps never fail with GAME_PAUSED
        session.paused = false;
        session.pausedRemainingMs = null;
        session.finishScheduledAfterRound = true;

        if (payload?.immediateIfClosed !== false) {
          if (session.phase === 'ROLL') {
            resolveMoveAndSettle(session, { ...adminCtx, requestId: `${requestId}_settle` });
          }
          if (session.phase === 'MOVE_SETTLE') {
            openInvestPhase(session, { ...adminCtx, requestId: `${requestId}_inv` });
          }
          if (session.phase === 'INVEST' || session.phase === 'ROUND_CLOSE') {
            closeCurrentRound(session, { ...adminCtx, requestId: `${requestId}_close` });
          } else if (session.phase === 'LOBBY') {
            calculateRanking(session);
            session.phase = 'FINISHED';
            session.phaseStartedAt = createdAt;
            session.phaseDeadlineAt = null;
            if (session.gameDeadlineAt) {
              session.gamePausedRemainingMs = Math.max(
                0,
                new Date(session.gameDeadlineAt).getTime() - Date.now()
              );
              session.gameDeadlineAt = null;
            }
            session.display.mode = 'PODIUM';
            session.display.cameraMode = 'OVERVIEW';
            session.display.cameraFocusCompanyId = null;
            session.display.updatedAt = createdAt;
            appendEvent(session, {
              type: 'game.finished',
              title: 'Partida Finalizada — Podio Oficial',
              detail: `Cierre administrativo ejecutado. Líder actual: ${session.ranking[0]?.companyId ?? 'N/A'}.`,
              actorId: 'ADMIN',
              createdAt,
            });
          }
        }

        session.display.cameraMode = 'OVERVIEW';
        session.display.cameraFocusCompanyId = null;
        session.version += 1;
        session.updatedAt = createdAt;
        await db.saveSession(session);
        broadcastSessionSync(session, {
          name: session.phase === 'FINISHED' ? 'game.finished' : 'round.phaseChanged',
          payload: { roundId: session.currentRoundId, phase: session.phase },
        });
        cb?.({
          ok: true,
          requestId,
          data: {
            phase: session.phase,
            finishScheduledAfterRound: session.finishScheduledAfterRound,
          },
          sessionVersion: session.version,
        });
      }
    );

    socket.on(
      'admin.updateRules',
      async (
        payload: {
          sessionId?: string;
          patch?: Record<string, unknown>;
          reason?: string;
          requestId?: string;
        },
        cb?: (ack: ActionAck) => void
      ) => {
        const requestId = payload?.requestId ?? 'rules';
        try {
          const session = findSessionByIdOrCode(payload?.sessionId || meta.sessionId);
          const ack = updateSessionRules(
            session,
            payload?.patch ?? {},
            payload?.reason || 'Ajuste de configuración por organizador',
            {
              role: meta.role,
              actorId: 'ADMIN',
              requestId,
            }
          );
          if (ack.ok) {
            await db.saveSession(session);
            broadcastSessionSync(session);
            if (payload?.patch && 'language' in payload.patch) {
              io.emit('session.language', {
                sessionId: session.id,
                joinCode: session.joinCode,
                isDemo: session.isDemo,
                language: session.rules.language,
              });
            }
          }
          cb?.(ack);
        } catch (err) {
          cb?.({
            ok: false,
            requestId,
            code: 'SERVER_ERROR',
            error: `Error al guardar parámetros: ${String(err)}`,
          });
        }
      }
    );

    socket.on(
      'admin.assignCaptain',
      async (
        payload: {
          sessionId?: string;
          companyId: CompanyId;
          participantId: string;
          requestId?: string;
        },
        cb?: (ack: ActionAck) => void
      ) => {
        const requestId = payload?.requestId ?? 'cap';
        const session = findSessionByIdOrCode(payload?.sessionId || meta.sessionId);
        const ack = assignTeamCaptain(
          session,
          { companyId: payload.companyId, participantId: payload.participantId },
          { role: meta.role, actorId: 'ADMIN', requestId }
        );
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session);
        }
        cb?.(ack);
      }
    );

    socket.on(
      'admin.kickParticipant',
      async (
        payload: {
          sessionId?: string;
          participantId: string;
          reason?: string;
          requestId?: string;
        },
        cb?: (ack: ActionAck) => void
      ) => {
        const requestId = payload?.requestId ?? 'kick';
        const session = findSessionByIdOrCode(payload?.sessionId || meta.sessionId);
        const ack = kickParticipant(
          session,
          { participantId: payload.participantId, reason: payload.reason },
          { role: meta.role, actorId: 'ADMIN', requestId }
        );
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session);
        }
        cb?.(ack);
      }
    );

    socket.on(
      'admin.updateProductCatalog',
      async (
        payload: {
          sessionId?: string;
          tileIndex: number;
          name?: string;
          priceCents?: number;
          baseRentCents?: number;
          requestId?: string;
        },
        cb?: (ack: ActionAck) => void
      ) => {
        const requestId = payload?.requestId ?? 'prod_cat';
        const session = findSessionByIdOrCode(payload?.sessionId || meta.sessionId);
        const ack = updateProductCatalogItem(
          session,
          {
            tileIndex: payload.tileIndex,
            name: payload.name,
            priceCents: payload.priceCents,
            baseRentCents: payload.baseRentCents,
          },
          { role: meta.role, actorId: 'ADMIN', requestId }
        );
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session);
        }
        cb?.(ack);
      }
    );

    socket.on(
      'admin.compensatingEntry',
      async (raw: unknown, cb?: (ack: ActionAck) => void) => {
        const parsed = AdminCompensatingEntrySchema.safeParse(raw);
        if (!parsed.success) {
          cb?.({
            ok: false,
            requestId: 'invalid',
            code: 'VALIDATION_ERROR',
            error: 'Datos inválidos para asiento compensatorio.',
          });
          return;
        }
        const req = parsed.data;
        const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
        const ack = postAdminCompensatingEntry(session, req, {
          role: meta.role,
          actorId: 'ADMIN',
          requestId: req.requestId,
        });
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session, {
            name: 'ledger.posted',
            payload: { roundId: session.currentRoundId, kind: 'ADMIN_COMPENSATION' },
          });
        }
        cb?.(ack);
      }
    );

    socket.on('admin.bankInjection', async (raw: unknown, cb?: (ack: ActionAck) => void) => {
      const parsed = AdminBankInjectionSchema.safeParse(raw);
      if (!parsed.success) {
        cb?.({
          ok: false,
          requestId: 'invalid',
          code: 'VALIDATION_ERROR',
          error: 'Datos inválidos para inyección de capital bancario.',
        });
        return;
      }
      const req = parsed.data;
      const session = findSessionByIdOrCode(req.sessionId || meta.sessionId);
      const ack = postAdminBankInjection(session, req, {
        role: meta.role,
        actorId: 'ADMIN',
        requestId: req.requestId,
      });
      if (ack.ok) {
        await db.saveSession(session);
        broadcastSessionSync(session);
      }
      cb?.(ack);
    });

    socket.on(
      'admin.bankApprovalMode',
      async (
        payload: { sessionId?: string; autoApproveServerPurchases: boolean; requestId?: string },
        cb?: (ack: ActionAck) => void
      ) => {
        const requestId = payload?.requestId ?? 'bank_mode';
        if (meta.role !== 'ADMIN' && meta.role !== 'BANK') {
          cb?.({
            ok: false,
            requestId,
            code: 'FORBIDDEN_ROLE',
            error: 'Solo Banca o Administración pueden cambiar el modo de aprobación de servidores.',
          });
          return;
        }
        const session = findSessionByIdOrCode(payload?.sessionId || meta.sessionId);
        session.rules.autoApproveServerPurchases = Boolean(payload.autoApproveServerPurchases);
        session.version += 1;
        await db.saveSession(session);
        broadcastSessionSync(session);
        cb?.({
          ok: true,
          requestId,
          data: { autoApproveServerPurchases: session.rules.autoApproveServerPurchases },
          sessionVersion: session.version,
        });
      }
    );

    socket.on(
      'admin.demoStep',
      async (
        payload: { step: DemoGuidedStep; requestId?: string },
        cb?: (ack: ActionAck) => void
      ) => {
        const requestId = payload?.requestId ?? 'demo_step';
        if (meta.role !== 'ADMIN') {
          cb?.({
            ok: false,
            requestId,
            code: 'FORBIDDEN_ROLE',
            error: 'Solo Administración puede ejecutar pasos guiados de demostración.',
          });
          return;
        }
        try {
          runGuidedDemoStep(demoSession!, payload.step);
          await db.saveSession(demoSession!);
          broadcastSessionSync(demoSession!);
          cb?.({
            ok: true,
            requestId,
            data: { step: payload.step, phase: demoSession!.phase },
            sessionVersion: demoSession!.version,
          });
        } catch (err) {
          cb?.({ ok: false, requestId, code: 'DEMO_ERROR', error: String(err) });
        }
      }
    );

    socket.on(
      'admin.resetSession',
      async (
        payload: { target: 'DEMO' | 'LIVE'; confirmText: string; requestId?: string },
        cb?: (ack: ActionAck) => void
      ) => {
        const requestId = payload?.requestId ?? 'reset';
        if (meta.role !== 'ADMIN') {
          cb?.({
            ok: false,
            requestId,
            code: 'FORBIDDEN_ROLE',
            error: 'Solo Administración puede reiniciar sesiones.',
          });
          return;
        }

        const resetAndSyncSession = async (freshSession: GameSession) => {
          sessions.set(freshSession.id, freshSession);
          await db.deleteSession(freshSession.id);
          await db.saveSession(freshSession);

          // Evict stale TEAM tokens from this reset session & re-persist active ADMIN/BANK tokens
          for (const [tok, rs] of Array.from(roleTokens.entries())) {
            if (rs.sessionId === freshSession.id) {
              if (rs.role === 'TEAM') {
                roleTokens.delete(tok);
              } else {
                await db.saveRoleSession(rs);
              }
            }
          }

          // Notify connected TEAM sockets on the reset session so mobile clients return cleanly to Join
          for (const [socketId, sMeta] of socketMetaMap.entries()) {
            if (sMeta.sessionId === freshSession.id && sMeta.role === 'TEAM') {
              const sock = io.sockets.sockets.get(socketId);
              sock?.emit('session.reset', { sessionId: freshSession.id, joinCode: freshSession.joinCode });
            }
          }

          broadcastSessionSync(freshSession);
        };

        if (payload.target === 'DEMO') {
          const preservedQr = demoSession?.display?.qr
            ? normalizeQrConfig(demoSession.display.qr)
            : undefined;
          const preservedLanguage = demoSession?.rules?.language ?? 'es';
          demoSession = createIsolatedDemoSession();
          demoSession.rules.language = preservedLanguage;
          if (preservedQr) {
            demoSession.display.qr = preservedQr;
          }
          await resetAndSyncSession(demoSession);
          cb?.({
            ok: true,
            requestId,
            data: { sessionId: demoSession.id, joinCode: demoSession.joinCode },
            sessionVersion: demoSession.version,
          });
          return;
        }
        if (payload.target === 'LIVE' && payload.confirmText === 'RESET') {
          const preservedQr = realSession?.display?.qr
            ? normalizeQrConfig(realSession.display.qr)
            : undefined;
          const preservedLanguage = realSession?.rules?.language ?? 'es';
          realSession = createGameSession({
            id: 'ses_live_meritum',
            joinCode: 'MERITUM',
            name: 'Meritum Market Conquerors — Evento Oficial',
            isDemo: false,
            rules: { language: preservedLanguage },
          });
          if (preservedQr) {
            realSession.display.qr = preservedQr;
          }
          await resetAndSyncSession(realSession);
          cb?.({
            ok: true,
            requestId,
            data: { sessionId: realSession.id, joinCode: realSession.joinCode },
            sessionVersion: realSession.version,
          });
          return;
        }
        cb?.({
          ok: false,
          requestId,
          code: 'CONFIRMATION_REQUIRED',
          error: 'Confirmación inválida para reinicio de sesión.',
        });
      }
    );

    socket.on('disconnect', async () => {
      const m = socketMetaMap.get(socket.id);
      socketMetaMap.delete(socket.id);
      if (m && m.participantId) {
        const s = findSessionByIdOrCode(m.sessionId);
        const part = s.participants.find((p) => p.id === m.participantId);
        if (part) {
          part.connected = false;
          part.lastSeenAt = new Date().toISOString();
          await db.saveSession(s);
          broadcastSessionSync(s);
        }
      }
    });
  });

  // Authoritative Phase Clock Ticker (checks deadlines every 500ms)
  const clockInterval = setInterval(async () => {
    const nowTime = new Date();
    for (const session of sessions.values()) {
      if (
        session.paused ||
        session.phase === 'LOBBY' ||
        session.phase === 'FINISHED' ||
        !session.phaseDeadlineAt
      ) {
        continue;
      }
      const deadlineMs = new Date(session.phaseDeadlineAt).getTime();
      if (nowTime.getTime() < deadlineMs) {
        continue;
      }

      const sysCtx = {
        role: 'ADMIN' as const,
        actorId: 'SYSTEM' as const,
        requestId: `clock_${session.id}_r${session.currentRoundId}_${session.phase}`,
        now: nowTime,
      };

      if (session.phase === 'ROLL') {
        const ack = resolveMoveAndSettle(session, sysCtx);
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session, {
            name: 'movement.resolved',
            payload: {
              roundId: session.currentRoundId,
              transfers: ack.data?.settlementTransfers ?? [],
            },
          });
        }
      } else if (session.phase === 'MOVE_SETTLE') {
        const ack = openInvestPhase(session, sysCtx);
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session, {
            name: 'round.phaseChanged',
            payload: { roundId: session.currentRoundId, phase: session.phase },
          });
        }
      } else if (session.phase === 'INVEST') {
        const ack = closeCurrentRound(session, sysCtx);
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session, {
            name: ack.data?.finished ? 'game.finished' : 'round.phaseChanged',
            payload: { roundId: session.currentRoundId, phase: session.phase },
          });
        }
      } else if (session.phase === 'ROUND_CLOSE') {
        const ack = startNextRound(session, sysCtx);
        if (ack.ok) {
          await db.saveSession(session);
          broadcastSessionSync(session, {
            name: 'round.started',
            payload: { roundId: session.currentRoundId, phase: session.phase },
          });
        }
      }
    }
  }, 500);

  // Serve built frontend in production if apps/web/dist exists (supports root / and XAMPP reverse-proxy X-Forwarded-Prefix)
  if (fs.existsSync(WEB_DIST_DIR)) {
    const indexHtmlPath = path.join(WEB_DIST_DIR, 'index.html');
    app.use(express.static(WEB_DIST_DIR, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        next();
        return;
      }
      const rawPrefix = String(req.headers['x-forwarded-prefix'] || '')
        .split(',')[0]
        .trim()
        .replace(/\/+$/, '');
      if (rawPrefix && /^\/[a-zA-Z0-9/_-]+$/.test(rawPrefix)) {
        const html = fs
          .readFileSync(indexHtmlPath, 'utf-8')
          .replace(/(href|src)="\/assets\//g, `$1="${rawPrefix}/assets/`);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(html);
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  const desiredPort = options?.port ?? Number(process.env.PORT || 4000);
  await new Promise<void>((resolve) => {
    httpServer.listen(desiredPort, '0.0.0.0', () => resolve());
  });
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : desiredPort;

  return {
    httpServer,
    io,
    db,
    port,
    getRealSession: () => realSession!,
    getDemoSession: () => demoSession!,
    close: async () => {
      clearInterval(clockInterval);
      await new Promise<void>((resolve) => io.close(() => resolve()));
      if (httpServer.listening) {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
      await db.close();
    },
  };
}

// Direct CLI execution entrypoint
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(fileURLToPath(import.meta.url)).toLowerCase();

if (isMain) {
  createMeritumServer()
    .then((srv) => {
      const lanIp = detectLanIpv4();
      console.log(`=============================================================`);
      console.log(` MERITUM MARKET CONQUERORS — Authoritative Server Active`);
      console.log(` Local URL:   http://localhost:${srv.port}`);
      console.log(` LAN Event:   http://${lanIp}:${srv.port}`);
      console.log(`   /display   -> Pantalla Gigante 3D Cinematográfica`);
      console.log(`   /admin     -> Dirección del Evento (PIN: ${process.env.ADMIN_PIN || 'MERITUM-ADMIN-2026'})`);
      console.log(`   /bank      -> Operación Financiera (PIN: ${process.env.BANK_PIN || 'MERITUM-BANK-2026'})`);
      console.log(`   /police    -> Policía del Mercado (PIN: ${process.env.POLICE_PIN || 'MERITUM-POLICE-2026'})`);
      console.log(`   /play      -> Participantes Móviles (Join: ${srv.getRealSession().joinCode} / Demo: ${srv.getDemoSession().joinCode})`);
      console.log(`=============================================================`);
    })
    .catch((err) => {
      console.error('Failed to start Meritum server:', err);
      process.exit(1);
    });
}
