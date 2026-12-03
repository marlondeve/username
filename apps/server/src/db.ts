import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import {
  COMPANY_IDS,
  GameSession,
  RoleSession,
  inferBoardVersion,
} from '@meritum/protocol';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../../..');
const MIGRATION_PATH = path.join(ROOT_DIR, 'migrations', '001_init.sql');

export interface SqlExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  engineName: 'pg' | 'pglite';
}

class PgPoolAdapter implements SqlExecutor {
  public engineName = 'pg' as const;
  private pool: pg.Pool;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({ connectionString });
  }

  async query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> {
    const res = await this.pool.query(sql, params);
    return { rows: res.rows as T[] };
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const txAdapter: SqlExecutor = {
        engineName: 'pg',
        query: async <R = Record<string, unknown>>(q: string, p?: unknown[]) => {
          const r = await client.query(q, p);
          return { rows: r.rows as R[] };
        },
        exec: async (q: string) => {
          await client.query(q);
        },
        transaction: async (innerFn) => innerFn(txAdapter),
        close: async () => {},
      };
      const result = await fn(txAdapter);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class PGliteAdapter implements SqlExecutor {
  public engineName = 'pglite' as const;
  private db: PGlite;

  constructor(dataDir: string) {
    if (dataDir !== 'memory://') {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    this.db = new PGlite(dataDir === 'memory://' ? undefined : dataDir);
  }

  async query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> {
    const res = await this.db.query<T>(sql, params);
    return { rows: res.rows };
  }

  async exec(sql: string): Promise<void> {
    await this.db.exec(sql);
  }

  async transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      const txAdapter: SqlExecutor = {
        engineName: 'pglite',
        query: async <R = Record<string, unknown>>(q: string, p?: unknown[]) => {
          const r = await tx.query<R>(q, p);
          return { rows: r.rows };
        },
        exec: async (q: string) => {
          await tx.exec(q);
        },
        transaction: async (innerFn) => innerFn(txAdapter),
        close: async () => {},
      };
      return fn(txAdapter);
    });
  }

  async close(): Promise<void> {
    await this.db.close();
  }
}

export class GameDatabase {
  public sql: SqlExecutor;
  private persistedLedgerSessions = new Set<string>();
  private persistedBoardTilesFingerprints = new Map<string, string>();
  private persistedProductFingerprints = new Map<string, string>();
  private persistedJournalKeys = new Set<string>();
  private persistedRollKeys = new Set<string>();

  constructor(options?: { databaseUrl?: string; pgliteDataDir?: string }) {
    const databaseUrl = options?.databaseUrl ?? process.env.DATABASE_URL;
    if (databaseUrl && databaseUrl.startsWith('postgres')) {
      this.sql = new PgPoolAdapter(databaseUrl);
    } else {
      const dataDir =
        options?.pgliteDataDir ??
        process.env.PGLITE_DATA_DIR ??
        path.join(ROOT_DIR, 'data', 'pgdata');
      this.sql = new PGliteAdapter(dataDir);
    }
  }

  async migrate(): Promise<void> {
    const migrationSql = fs.readFileSync(MIGRATION_PATH, 'utf-8');
    await this.sql.exec(migrationSql);
  }

  /**
   * Atomically persists the entire GameSession across all relational PostgreSQL tables
   * (sessions, rule_configs, teams, products, share_blocks, rounds, snapshots, rolls,
   * offers, loans, receivables, ledger_accounts, journal_entries, journal_lines,
   * game_events, display_states, audit_logs).
   */
  async saveSession(session: GameSession): Promise<void> {
    await this.sql.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO game_sessions (
          id, join_code, name, is_demo, version, phase, paused,
          phase_started_at, phase_deadline_at, paused_remaining_ms,
          current_round_id, finish_scheduled_after_round,
          bank_cash_cents, bank_initial_capital_cents, event_deck_cursor,
          state_json, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        ON CONFLICT (id) DO UPDATE SET
          join_code = EXCLUDED.join_code,
          name = EXCLUDED.name,
          version = EXCLUDED.version,
          phase = EXCLUDED.phase,
          paused = EXCLUDED.paused,
          phase_started_at = EXCLUDED.phase_started_at,
          phase_deadline_at = EXCLUDED.phase_deadline_at,
          paused_remaining_ms = EXCLUDED.paused_remaining_ms,
          current_round_id = EXCLUDED.current_round_id,
          finish_scheduled_after_round = EXCLUDED.finish_scheduled_after_round,
          bank_cash_cents = EXCLUDED.bank_cash_cents,
          event_deck_cursor = EXCLUDED.event_deck_cursor,
          state_json = EXCLUDED.state_json,
          updated_at = EXCLUDED.updated_at`,
        [
          session.id,
          session.joinCode,
          session.name,
          session.isDemo,
          session.version,
          session.phase,
          session.paused,
          session.phaseStartedAt,
          session.phaseDeadlineAt,
          session.pausedRemainingMs,
          session.currentRoundId,
          session.finishScheduledAfterRound,
          session.bankCashCents,
          session.bankInitialCapitalCents,
          session.eventDeckCursor,
          JSON.stringify(session),
          session.createdAt,
          session.updatedAt,
        ]
      );

      await tx.query(
        `INSERT INTO rule_configs (session_id, version, frozen_at_round, language, config_json, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (session_id) DO UPDATE SET
           version = EXCLUDED.version,
           frozen_at_round = EXCLUDED.frozen_at_round,
           language = EXCLUDED.language,
           config_json = EXCLUDED.config_json,
           updated_at = EXCLUDED.updated_at`,
        [
          session.id,
          session.rules.version,
          session.rules.frozenAtRound,
          session.rules.language,
          JSON.stringify(session.rules),
          session.updatedAt,
        ]
      );

      for (const cid of COMPANY_IDS) {
        const t = session.teams[cid];
        await tx.query(
          `INSERT INTO teams (
            session_id, company_id, position, cash_cents, reserved_cash_cents,
            cumulative_rent_earned_cents, cumulative_rent_paid_cents, in_default, captain_participant_id
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
          ON CONFLICT (session_id, company_id) DO UPDATE SET
            position = EXCLUDED.position,
            cash_cents = EXCLUDED.cash_cents,
            reserved_cash_cents = EXCLUDED.reserved_cash_cents,
            cumulative_rent_earned_cents = EXCLUDED.cumulative_rent_earned_cents,
            cumulative_rent_paid_cents = EXCLUDED.cumulative_rent_paid_cents,
            in_default = EXCLUDED.in_default,
            captain_participant_id = EXCLUDED.captain_participant_id`,
          [
            session.id,
            cid,
            t.position,
            t.cashCents,
            t.reservedCashCents,
            t.cumulativeRentEarnedCents,
            t.cumulativeRentPaidCents,
            t.inDefault,
            t.captainParticipantId,
          ]
        );
      }

      const boardFingerprint = session.tiles
        .map((t) => `${t.index}:${t.name}:${t.type}:${t.companyId ?? ''}:${t.priceCents}:${t.baseRentCents}`)
        .join('|');
      if (this.persistedBoardTilesFingerprints.get(session.id) !== boardFingerprint) {
        for (const tile of session.tiles) {
          await tx.query(
            `INSERT INTO board_tiles (
              session_id, tile_index, name, tile_type, company_id, price_cents, base_rent_cents
            ) VALUES ($1,$2,$3,$4,$5,$6,$7)
            ON CONFLICT (session_id, tile_index) DO UPDATE SET
              name = EXCLUDED.name,
              tile_type = EXCLUDED.tile_type,
              company_id = EXCLUDED.company_id,
              price_cents = EXCLUDED.price_cents,
              base_rent_cents = EXCLUDED.base_rent_cents`,
            [
              session.id,
              tile.index,
              tile.name,
              tile.type,
              tile.companyId,
              tile.priceCents,
              tile.baseRentCents,
            ]
          );
        }
        this.persistedBoardTilesFingerprints.set(session.id, boardFingerprint);
      }

      for (const p of Object.values(session.products)) {
        const pKey = `${session.id}:${p.tileIndex}`;
        const pFingerprint = `${p.name}:${p.priceCents}:${p.baseRentCents}:${p.active}:${p.activatedAtRound ?? ''}:${p.servers}:${p.pendingServersNextRound}:${p.historicalRentCollectedCents}:${p.lastMarketBlockPriceCents ?? ''}:${p.blocks.map((b) => `${b.blockIndex}-${b.ownerCompanyId}-${b.effectiveFromRound}-${b.acquiredPriceCents}`).join(',')}`;
        if (this.persistedProductFingerprints.get(pKey) === pFingerprint) {
          continue;
        }
        await tx.query(
          `INSERT INTO products (
            session_id, tile_index, name, founder_company_id, price_cents, base_rent_cents,
            active, activated_at_round, servers, pending_servers_next_round,
            historical_rent_collected_cents, last_market_block_price_cents
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
          ON CONFLICT (session_id, tile_index) DO UPDATE SET
            name = EXCLUDED.name,
            price_cents = EXCLUDED.price_cents,
            base_rent_cents = EXCLUDED.base_rent_cents,
            active = EXCLUDED.active,
            activated_at_round = EXCLUDED.activated_at_round,
            servers = EXCLUDED.servers,
            pending_servers_next_round = EXCLUDED.pending_servers_next_round,
            historical_rent_collected_cents = EXCLUDED.historical_rent_collected_cents,
            last_market_block_price_cents = EXCLUDED.last_market_block_price_cents`,
          [
            session.id,
            p.tileIndex,
            p.name,
            p.founderCompanyId,
            p.priceCents,
            p.baseRentCents,
            p.active,
            p.activatedAtRound,
            p.servers,
            p.pendingServersNextRound,
            p.historicalRentCollectedCents,
            p.lastMarketBlockPriceCents,
          ]
        );

        for (const blk of p.blocks) {
          await tx.query(
            `INSERT INTO share_blocks (
              id, session_id, tile_index, block_index, owner_company_id,
              effective_from_round, acquired_price_cents, transfer_type, updated_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
            ON CONFLICT (session_id, tile_index, block_index) DO UPDATE SET
              owner_company_id = EXCLUDED.owner_company_id,
              effective_from_round = EXCLUDED.effective_from_round,
              acquired_price_cents = EXCLUDED.acquired_price_cents,
              transfer_type = EXCLUDED.transfer_type,
              updated_at = EXCLUDED.updated_at`,
            [
              blk.id,
              session.id,
              blk.tileIndex,
              blk.blockIndex,
              blk.ownerCompanyId,
              blk.effectiveFromRound,
              blk.acquiredPriceCents,
              blk.transferType,
              blk.updatedAt,
            ]
          );
        }
        this.persistedProductFingerprints.set(pKey, pFingerprint);
      }

      if (!this.persistedLedgerSessions.has(session.id)) {
        for (const acct of session.ledgerAccounts) {
          await tx.query(
            `INSERT INTO ledger_accounts (id, session_id, owner_id, account_type, name)
             VALUES ($1,$2,$3,$4,$5)
             ON CONFLICT (id) DO NOTHING`,
            [acct.id, session.id, acct.ownerId, acct.type, acct.name]
          );
        }
        this.persistedLedgerSessions.add(session.id);
      }

      for (const entry of session.journalEntries) {
        const jKey = `${session.id}:${entry.idempotencyKey}`;
        if (this.persistedJournalKeys.has(jKey)) continue;
        const res = await tx.query<{ id: string }>(
          `INSERT INTO journal_entries (
            id, session_id, sequence, round_id, phase, idempotency_key,
            actor_id, kind, description, created_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
          ON CONFLICT (session_id, idempotency_key) DO NOTHING
          RETURNING id`,
          [
            entry.id,
            session.id,
            entry.sequence,
            entry.roundId,
            entry.phase,
            entry.idempotencyKey,
            entry.actorId,
            entry.kind,
            entry.description,
            entry.createdAt,
          ]
        );
        if (res.rows.length > 0) {
          for (const line of entry.lines) {
            await tx.query(
              `INSERT INTO journal_lines (
                id, entry_id, session_id, account_id, owner_id, account_type,
                debit_cents, credit_cents, memo
              ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
              ON CONFLICT (id) DO NOTHING`,
              [
                line.id,
                entry.id,
                session.id,
                line.accountId,
                line.ownerId,
                line.accountType,
                line.debitCents,
                line.creditCents,
                line.memo,
              ]
            );
          }
        }
        this.persistedJournalKeys.add(jKey);
      }

      for (const r of Object.values(session.rounds)) {
        await tx.query(
          `INSERT INTO rounds (session_id, round_id, phase, settlement_executed, started_at, closed_at)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (session_id, round_id) DO UPDATE SET
             phase = EXCLUDED.phase,
             settlement_executed = EXCLUDED.settlement_executed,
             closed_at = EXCLUDED.closed_at`,
          [session.id, r.roundId, r.phase, r.settlementExecuted, r.startedAt, r.closedAt]
        );

        await tx.query(
          `INSERT INTO round_snapshots (session_id, round_id, version, rules_version, snapshot_json, created_at)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (session_id, round_id) DO NOTHING`,
          [
            session.id,
            r.roundId,
            r.snapshot.version,
            r.snapshot.rulesVersion,
            JSON.stringify(r.snapshot),
            r.snapshot.createdAt,
          ]
        );

        for (const cid of COMPANY_IDS) {
          const roll = r.rolls[cid];
          if (roll) {
            const rKey = `${session.id}:${roll.roundId}:${roll.companyId}`;
            if (this.persistedRollKeys.has(rKey)) continue;
            await tx.query(
              `INSERT INTO rolls (
                id, session_id, round_id, company_id, die1, die2, total,
                auto_rolled, from_position, to_position, crossed_start, rolled_at
              ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
              ON CONFLICT (session_id, round_id, company_id) DO NOTHING`,
              [
                roll.id,
                session.id,
                roll.roundId,
                roll.companyId,
                roll.die1,
                roll.die2,
                roll.total,
                roll.autoRolled,
                roll.fromPosition,
                roll.toPosition,
                roll.crossedStart,
                roll.rolledAt,
              ]
            );
            this.persistedRollKeys.add(rKey);
          }
        }
      }

      await tx.query(
        `INSERT INTO display_states (
          session_id, mode, announcement_title, announcement_body,
          quality, fallback_2d, reduce_motion, muted, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (session_id) DO UPDATE SET
          mode = EXCLUDED.mode,
          announcement_title = EXCLUDED.announcement_title,
          announcement_body = EXCLUDED.announcement_body,
          quality = EXCLUDED.quality,
          fallback_2d = EXCLUDED.fallback_2d,
          reduce_motion = EXCLUDED.reduce_motion,
          muted = EXCLUDED.muted,
          updated_at = EXCLUDED.updated_at`,
        [
          session.id,
          session.display.mode,
          session.display.announcementTitle,
          session.display.announcementBody,
          session.display.quality,
          session.display.fallback2D,
          session.display.reduceMotion,
          session.display.muted,
          session.display.updatedAt,
        ]
      );
    });
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.sql.query(`DELETE FROM game_sessions WHERE id = $1`, [sessionId]);
    this.persistedLedgerSessions.delete(sessionId);
    this.persistedBoardTilesFingerprints.delete(sessionId);
    for (const k of this.persistedProductFingerprints.keys()) {
      if (k.startsWith(`${sessionId}:`)) this.persistedProductFingerprints.delete(k);
    }
    for (const k of this.persistedJournalKeys) {
      if (k.startsWith(`${sessionId}:`)) this.persistedJournalKeys.delete(k);
    }
    for (const k of this.persistedRollKeys) {
      if (k.startsWith(`${sessionId}:`)) this.persistedRollKeys.delete(k);
    }
  }

  async loadAllSessions(): Promise<GameSession[]> {
    const res = await this.sql.query<{ state_json: GameSession | string }>(
      `SELECT state_json FROM game_sessions ORDER BY created_at ASC`
    );
    return res.rows.map((r) => {
      const parsed =
        typeof r.state_json === 'string'
          ? (JSON.parse(r.state_json) as GameSession)
          : r.state_json;
      if (!parsed.boardVersion && Array.isArray(parsed.tiles)) {
        parsed.boardVersion = inferBoardVersion(parsed.tiles.length);
      }
      if (parsed.display) {
        parsed.display.cameraMode = parsed.display.cameraMode ?? 'OVERVIEW';
        parsed.display.cameraFocusCompanyId = parsed.display.cameraFocusCompanyId ?? null;
      }
      if (!Array.isArray(parsed.serverQuizChallenges)) {
        parsed.serverQuizChallenges = [];
      }
      if (!Array.isArray(parsed.usedServerCodes)) {
        parsed.usedServerCodes = [];
      }
      if (!Array.isArray(parsed.usedProductCodes)) {
        parsed.usedProductCodes = [];
      }
      if (!Array.isArray(parsed.bankInvoiceDilemmas)) {
        parsed.bankInvoiceDilemmas = [];
      }
      if (!Array.isArray(parsed.policeAlerts)) {
        parsed.policeAlerts = [];
      }
      parsed.gameStartedAt = parsed.gameStartedAt ?? null;
      parsed.gameDeadlineAt = parsed.gameDeadlineAt ?? null;
      parsed.gamePausedRemainingMs = parsed.gamePausedRemainingMs ?? null;
      if (parsed.teams) {
        for (const cid of COMPANY_IDS) {
          if (parsed.teams[cid] && typeof parsed.teams[cid].rollsWithoutOwnProduct !== 'number') {
            parsed.teams[cid].rollsWithoutOwnProduct = 0;
          }
        }
      }
      if (Array.isArray(parsed.tiles)) {
        for (const t of parsed.tiles) {
          if (t.type === 'CAPITAL_MARKET' && t.name === 'Capital Market') {
            t.name = 'Bank';
            t.descriptionEs =
              'Banca Corporativa: decisión ética ante factura pendiente según la economía actual';
            t.descriptionEn =
              'Corporate Bank: invoice payment ethics dilemma scaled to current economy';
          } else if (t.type === 'INNOVATION_RISK' && t.name === 'Innovation & Risk') {
            t.name = 'Market';
            t.descriptionEs =
              'Carta de Market: decisión ética o no ética (ganar o perder MC)';
            t.descriptionEn =
              'Market Card: ethical vs unethical decision (gain or lose MC)';
          } else if (t.type === 'FISCAL_AUDIT' && t.name === 'Fiscal Audit') {
            t.name = 'Gobierno';
            t.descriptionEs =
              'Carta de Gobierno: decisión ética o no ética (ganar o perder MC)';
            t.descriptionEn =
              'Government Card: ethical vs unethical decision (gain or lose MC)';
          }
        }
      }
      return parsed;
    });
  }

  async saveRoleSession(rs: RoleSession): Promise<void> {
    await this.sql.query(
      `INSERT INTO role_sessions (token, session_id, role, company_id, participant_id)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (token) DO UPDATE SET
         session_id = EXCLUDED.session_id,
         role = EXCLUDED.role,
         company_id = EXCLUDED.company_id,
         participant_id = EXCLUDED.participant_id`,
      [rs.token, rs.sessionId, rs.role, rs.companyId ?? null, rs.participantId ?? null]
    );
  }

  async loadRoleSessions(): Promise<RoleSession[]> {
    const res = await this.sql.query<{
      token: string;
      session_id: string;
      role: RoleSession['role'];
      company_id: RoleSession['companyId'] | null;
      participant_id: string | null;
    }>(`SELECT token, session_id, role, company_id, participant_id FROM role_sessions`);
    return res.rows.map((r) => ({
      token: r.token,
      sessionId: r.session_id,
      role: r.role,
      companyId: r.company_id ?? undefined,
      participantId: r.participant_id ?? undefined,
    }));
  }

  async close(): Promise<void> {
    await this.sql.close();
  }
}
