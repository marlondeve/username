-- Meritum Market Conquerors — PostgreSQL Durable Schema (Migration 001)
-- Compatible with PostgreSQL 15/16/17 and PGlite (embedded PostgreSQL WASM)

CREATE TABLE IF NOT EXISTS game_sessions (
  id TEXT PRIMARY KEY,
  join_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  version INTEGER NOT NULL DEFAULT 1,
  phase TEXT NOT NULL,
  paused BOOLEAN NOT NULL DEFAULT FALSE,
  phase_started_at TIMESTAMPTZ NOT NULL,
  phase_deadline_at TIMESTAMPTZ,
  paused_remaining_ms INTEGER,
  current_round_id INTEGER NOT NULL DEFAULT 0,
  finish_scheduled_after_round BOOLEAN NOT NULL DEFAULT FALSE,
  bank_cash_cents BIGINT NOT NULL,
  bank_initial_capital_cents BIGINT NOT NULL,
  event_deck_cursor INTEGER NOT NULL DEFAULT 0,
  state_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rule_configs (
  session_id TEXT PRIMARY KEY REFERENCES game_sessions(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  frozen_at_round INTEGER,
  language TEXT NOT NULL DEFAULT 'es',
  config_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS teams (
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  cash_cents BIGINT NOT NULL DEFAULT 0,
  reserved_cash_cents BIGINT NOT NULL DEFAULT 0,
  cumulative_rent_earned_cents BIGINT NOT NULL DEFAULT 0,
  cumulative_rent_paid_cents BIGINT NOT NULL DEFAULT 0,
  in_default BOOLEAN NOT NULL DEFAULT FALSE,
  captain_participant_id TEXT,
  PRIMARY KEY (session_id, company_id)
);

CREATE TABLE IF NOT EXISTS participants (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  company_id TEXT NOT NULL,
  is_captain BOOLEAN NOT NULL DEFAULT FALSE,
  connected BOOLEAN NOT NULL DEFAULT TRUE,
  joined_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS role_sessions (
  token TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  company_id TEXT,
  participant_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS board_tiles (
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  tile_index INTEGER NOT NULL,
  name TEXT NOT NULL,
  tile_type TEXT NOT NULL,
  company_id TEXT,
  price_cents BIGINT NOT NULL DEFAULT 0,
  base_rent_cents BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (session_id, tile_index)
);

CREATE TABLE IF NOT EXISTS products (
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  tile_index INTEGER NOT NULL,
  name TEXT NOT NULL,
  founder_company_id TEXT NOT NULL,
  price_cents BIGINT NOT NULL,
  base_rent_cents BIGINT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT FALSE,
  activated_at_round INTEGER,
  servers INTEGER NOT NULL DEFAULT 0,
  pending_servers_next_round INTEGER NOT NULL DEFAULT 0,
  historical_rent_collected_cents BIGINT NOT NULL DEFAULT 0,
  last_market_block_price_cents BIGINT,
  PRIMARY KEY (session_id, tile_index)
);

CREATE TABLE IF NOT EXISTS share_blocks (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  tile_index INTEGER NOT NULL,
  block_index INTEGER NOT NULL CHECK (block_index >= 0 AND block_index <= 3),
  owner_company_id TEXT NOT NULL,
  effective_from_round INTEGER NOT NULL,
  acquired_price_cents BIGINT NOT NULL,
  transfer_type TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (session_id, tile_index, block_index)
);

CREATE TABLE IF NOT EXISTS server_upgrades (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  round_id INTEGER NOT NULL,
  tile_index INTEGER NOT NULL,
  company_id TEXT NOT NULL,
  cost_cents BIGINT NOT NULL,
  discount_applied_cents BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  effective_from_round INTEGER NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL,
  decided_at TIMESTAMPTZ,
  reason TEXT
);

CREATE TABLE IF NOT EXISTS rounds (
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  round_id INTEGER NOT NULL,
  phase TEXT NOT NULL,
  settlement_executed BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL,
  closed_at TIMESTAMPTZ,
  PRIMARY KEY (session_id, round_id)
);

CREATE TABLE IF NOT EXISTS round_snapshots (
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  round_id INTEGER NOT NULL,
  version INTEGER NOT NULL,
  rules_version INTEGER NOT NULL,
  snapshot_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (session_id, round_id)
);

CREATE TABLE IF NOT EXISTS rolls (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  round_id INTEGER NOT NULL,
  company_id TEXT NOT NULL,
  die1 INTEGER NOT NULL CHECK (die1 >= 1 AND die1 <= 6),
  die2 INTEGER NOT NULL CHECK (die2 >= 1 AND die2 <= 6),
  total INTEGER NOT NULL CHECK (total >= 2 AND total <= 12),
  auto_rolled BOOLEAN NOT NULL DEFAULT FALSE,
  from_position INTEGER NOT NULL,
  to_position INTEGER NOT NULL,
  crossed_start BOOLEAN NOT NULL DEFAULT FALSE,
  rolled_at TIMESTAMPTZ NOT NULL,
  UNIQUE (session_id, round_id, company_id)
);

CREATE TABLE IF NOT EXISTS offers (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  round_created INTEGER NOT NULL,
  expires_at_round INTEGER NOT NULL,
  tile_index INTEGER NOT NULL,
  block_index INTEGER,
  buyer_company_id TEXT NOT NULL,
  seller_company_id TEXT NOT NULL,
  price_cents BIGINT NOT NULL,
  status TEXT NOT NULL,
  counter_offer_price_cents BIGINT,
  effective_from_round INTEGER,
  transfer_type TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS loans (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  borrower_company_id TEXT NOT NULL,
  principal_cents BIGINT NOT NULL,
  fee_cents BIGINT NOT NULL,
  total_due_cents BIGINT NOT NULL,
  remaining_due_cents BIGINT NOT NULL,
  round_requested INTEGER NOT NULL,
  round_approved INTEGER,
  due_round INTEGER,
  status TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS receivables (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  round_created INTEGER NOT NULL,
  debtor_company_id TEXT NOT NULL,
  beneficiary_id TEXT NOT NULL,
  category TEXT NOT NULL,
  original_amount_cents BIGINT NOT NULL,
  remaining_amount_cents BIGINT NOT NULL,
  status TEXT NOT NULL,
  reference_key TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger_accounts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  account_type TEXT NOT NULL,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  round_id INTEGER NOT NULL,
  phase TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (session_id, idempotency_key),
  UNIQUE (session_id, sequence)
);

CREATE TABLE IF NOT EXISTS journal_lines (
  id TEXT PRIMARY KEY,
  entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  account_type TEXT NOT NULL,
  debit_cents BIGINT NOT NULL CHECK (debit_cents >= 0),
  credit_cents BIGINT NOT NULL CHECK (credit_cents >= 0),
  memo TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS game_events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL,
  round_id INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  payload_json JSONB,
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (session_id, sequence)
);

CREATE TABLE IF NOT EXISTS display_states (
  session_id TEXT PRIMARY KEY REFERENCES game_sessions(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  announcement_title TEXT NOT NULL,
  announcement_body TEXT NOT NULL,
  quality TEXT NOT NULL DEFAULT 'HIGH',
  fallback_2d BOOLEAN NOT NULL DEFAULT FALSE,
  reduce_motion BOOLEAN NOT NULL DEFAULT FALSE,
  muted BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  metadata_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
