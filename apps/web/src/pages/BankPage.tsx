import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  COMPANIES,
  COMPANY_IDS,
  formatGameCountdown,
} from '@meritum/protocol';
import { useGameSocket } from '../useGameSocket.js';
import { CompanyLogo } from '../components/CompanyLogo.js';
import { withBase } from '../basePath.js';
import { useI18n } from '../i18n.js';

export const BankPage: React.FC = () => {
  const { tr, tPhase, tMc } = useI18n();
  const [searchParams] = useSearchParams();
  const initialSession = searchParams.get('session') || undefined;

  const {
    token,
    setToken,
    sessionView,
    setSessionView,
    connected,
    remainingSeconds,
    gameRemainingSeconds,
    lastError,
    emitAction,
    switchSession,
  } = useGameSocket({
    role: 'BANK',
    tokenKey: 'meritum_bank_token',
    defaultSessionId: initialSession,
  });

  useEffect(() => {
    if (connected && initialSession && token) {
      switchSession(initialSession);
    }
  }, [connected, initialSession, token, switchSession]);

  const [pinInput, setPinInput] = useState('MERITUM-BANK-2026');
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await fetch(withBase('/api/auth/role'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'BANK', pin: pinInput, sessionId: initialSession }),
      }).then((r) => r.json());
      if (!res.ok) {
        setAuthError(res.error || tr('PIN de Banca inválido', 'Invalid Bank PIN'));
        return;
      }
      setToken(res.token);
      setSessionView(res.view);
    } catch (err) {
      setAuthError(String(err));
    }
  };

  if (!token || !sessionView || sessionView.myRole !== 'BANK') {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <form
          onSubmit={handleLogin}
          data-testid="bank-login-form"
          className="glass-panel w-full max-w-md rounded-2xl p-8"
        >
          <div className="font-display text-xl font-black text-amber-400">
            {tr('OPERACIÓN FINANCIERA — BANCA (/bank)', 'FINANCIAL OPERATIONS — BANK (/bank)')}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {tr(
              'Terminal exclusiva del operador de la Banca central para aprobar préstamos, supervisar solvencia, infraestructura y libro mayor.',
              'Exclusive central Bank operator terminal to approve loans, monitor solvency, infrastructure, and the general ledger.'
            )}
          </p>

          <label className="mt-5 block text-xs font-bold uppercase text-slate-300">
            {tr('PIN de Banca', 'Bank PIN')}
          </label>
          <input
            data-testid="bank-pin-input"
            type="password"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
          />

          {authError && (
            <div className="mt-3 rounded bg-red-500/20 p-2 text-xs text-red-300">
              {authError}
            </div>
          )}

          <button
            data-testid="bank-login-submit"
            type="submit"
            className="btn-primary mt-5 w-full"
          >
            {tr('Acceder a Terminal de Banca', 'Access Bank Terminal')}
          </button>
        </form>
      </div>
    );
  }

  const loans = sessionView.bankLoans ?? [];
  const pendingLoans = loans.filter((l) => l.status === 'PENDING');
  const expiredLoans = loans.filter((l) => l.status === 'EXPIRED');
  const activeLoans = loans.filter((l) => l.status === 'ACTIVE');
  const canDecideLoans = connected && sessionView.phase === 'INVEST' && !sessionView.paused;
  const receivables = sessionView.bankReceivables ?? [];
  const openReceivables = receivables.filter((r) => r.status === 'OPEN');
  const serverUpgrades = sessionView.bankServerUpgrades ?? [];
  const pendingServers = serverUpgrades.filter((u) => u.status === 'PENDING_BANK');
  const journalEntries = sessionView.journalEntries ?? [];

  const totalLoansReceivableCents = activeLoans.reduce(
    (s, l) => s + l.remainingDueCents,
    0
  );
  const totalOpenReceivablesCents = openReceivables.reduce(
    (s, r) => s + r.remainingAmountCents,
    0
  );

  return (
    <div data-testid="bank-dashboard" className="min-h-screen p-6">
      <header className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl px-6 py-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-display text-lg font-black text-amber-400">
              {tr('TERMINAL DE BANCA CENTRAL (/bank)', 'CENTRAL BANK TERMINAL (/bank)')}
            </h1>
            <span className="rounded bg-slate-800 px-2.5 py-0.5 font-mono-num text-xs font-bold text-slate-300">
              {tr('Sala', 'Room')}: {sessionView.joinCode} • {tr('Ronda', 'Round')}{' '}
              {sessionView.currentRoundId} ({tPhase(sessionView.phase)})
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>
              {tr('Reloj', 'Clock')}: {remainingSeconds !== null ? `${remainingSeconds}s` : '—'}
            </span>
            <span>•</span>
            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/45 bg-emerald-950/40 px-2 py-0.5 font-mono-num text-xs font-black text-emerald-400">
              <span className="font-sans text-[10px] font-bold uppercase text-emerald-300">
                {tr('Total:', 'Total:')}
              </span>
              <span data-testid="bank-game-timer">
                {formatGameCountdown(gameRemainingSeconds)}
              </span>
            </span>
            <span>•</span>
            <span>
              {tr('Conexión', 'Connection')}:{' '}
              {connected ? tr('🟢 En línea', '🟢 Online') : tr('🔴 Reconectando', '🔴 Reconnecting')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => switchSession('MERITUM')}
            className={!sessionView.isDemo ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
          >
            {tr('Sala Oficial (MERITUM)', 'Official Room (MERITUM)')}
          </button>
          <button
            onClick={() => switchSession('DEMO26')}
            className={sessionView.isDemo ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
          >
            {tr('Sala Demo (DEMO26)', 'Demo Room (DEMO26)')}
          </button>
          <a
            data-testid="bank-export-csv-btn"
            href={withBase(`/api/sessions/${sessionView.id}/export/ledger.csv`)}
            className="btn-secondary text-xs no-underline"
          >
            {tr('⬇ Exportar Libro Mayor (CSV)', '⬇ Export General Ledger (CSV)')}
          </a>
        </div>
      </header>

      {(lastError || statusMsg) && (
        <div className="mt-4 rounded-xl border border-amber-500/40 bg-slate-900/90 px-4 py-2 text-xs font-bold text-amber-300">
          {lastError || statusMsg}
        </div>
      )}

      {/* Top Financial KPI Cards */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="glass-card p-5 border-l-4 border-amber-400">
          <div className="text-xs uppercase text-slate-400">
            {tr('Capital Líquido Disponible', 'Available Liquid Capital')}
          </div>
          <div
            data-testid="bank-cash-available"
            className="font-mono-num mt-1 text-2xl font-black text-white"
          >
            {tMc(sessionView.bankCashCents)}
          </div>
        </div>

        <div className="glass-card p-5 border-l-4 border-cyan-400">
          <div className="text-xs uppercase text-slate-400">
            {tr('Préstamos Activos por Cobrar', 'Active Loans Receivable')}
          </div>
          <div className="font-mono-num mt-1 text-2xl font-black text-cyan-300">
            {tMc(totalLoansReceivableCents)}
          </div>
          <div className="text-[11px] text-slate-400">
            {activeLoans.length}{' '}
            {tr('préstamos vigentes', activeLoans.length === 1 ? 'active loan' : 'active loans')}
          </div>
        </div>

        <div className="glass-card p-5 border-l-4 border-rose-400">
          <div className="text-xs uppercase text-slate-400">
            {tr('Cuentas por Cobrar / Mora', 'Accounts Receivable / Arrears')}
          </div>
          <div className="font-mono-num mt-1 text-2xl font-black text-rose-300">
            {tMc(totalOpenReceivablesCents)}
          </div>
          <div className="text-[11px] text-slate-400">
            {openReceivables.length}{' '}
            {tr(
              'obligaciones pendientes',
              openReceivables.length === 1 ? 'pending obligation' : 'pending obligations'
            )}
          </div>
        </div>

        <div className="glass-card p-5 flex flex-col justify-between">
          <div className="text-xs uppercase text-slate-400">
            {tr('Aprobación de Servidores', 'Server Approvals')}
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200">
              {sessionView.rules.autoApproveServerPurchases
                ? tr('⚡ Auto-aprobación activa', '⚡ Auto-approval active')
                : tr('✋ Aprobación manual', '✋ Manual approval')}
            </span>
            <button
              data-testid="bank-toggle-server-mode"
              onClick={async () => {
                const ack = await emitAction('admin.bankApprovalMode', {
                  autoApproveServerPurchases: !sessionView.rules.autoApproveServerPurchases,
                });
                if (ack.ok) {
                  setStatusMsg(
                    tr(
                      'Modo de aprobación de servidores actualizado.',
                      'Server approval mode updated.'
                    )
                  );
                }
              }}
              className="btn-secondary text-[11px] py-1 px-2"
            >
              {tr('Cambiar Modo', 'Switch Mode')}
            </button>
          </div>
        </div>
      </div>

      {/* Queues & General Ledger */}
      <div className="mt-6 grid grid-cols-12 gap-6">
        {/* Left 6 Cols: Pending Loans & Server Queues + Active Obligations */}
        <div className="col-span-12 lg:col-span-6 space-y-6">
          <section className="glass-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-extrabold uppercase text-amber-400">
                {tr('1. Cola de Solicitudes de Préstamo', '1. Loan Request Queue')} ({pendingLoans.length})
              </h2>
              <span className="rounded bg-slate-800/90 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                {tr('Máx 1/equipo/ronda', 'Max 1/team/round')} •{' '}
                {sessionView.phase === 'INVEST'
                  ? tr('Ventana INVEST abierta', 'INVEST window open')
                  : tr('Expiran al cerrar INVEST', 'Expire when INVEST closes')}
                {expiredLoans.length > 0
                  ? ` • ${expiredLoans.length} ${tr('expirada(s)', 'expired')}`
                  : ''}
              </span>
            </div>
            <div className="mt-3 space-y-2.5">
              {pendingLoans.length === 0 ? (
                <div className="text-xs italic text-slate-500">
                  {tr('No hay solicitudes de préstamo pendientes.', 'No pending loan requests.')}
                </div>
              ) : (
                pendingLoans.map((ln) => {
                  const c = COMPANIES[ln.borrowerCompanyId];
                  const borrowerCash = sessionView.teams[ln.borrowerCompanyId]?.cashCents ?? 0;
                  return (
                    <div
                      key={ln.id}
                      data-testid={`bank-pending-loan-${ln.id}`}
                      style={{ borderColor: c.color }}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-l-4 bg-slate-900/90 p-3.5 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2 font-bold text-white">
                          <CompanyLogo companyId={ln.borrowerCompanyId} size="sm" />
                          <span>
                            {c.badge} — {c.name} {tr('solicita', 'requests')}{' '}
                            <span className="text-amber-300 font-mono-num">
                              {tMc(ln.principalCents)}
                            </span>
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400 font-mono-num">
                          {tr('Comisión 10%', '10% Fee')}: {tMc(ln.feeCents)} •{' '}
                          {tr('Total a devolver', 'Total due')}:{' '}
                          <strong className="text-white">{tMc(ln.totalDueCents)}</strong> •{' '}
                          {tr('Plazo', 'Term')}: {sessionView.rules.loanTermRounds}{' '}
                          {tr('rondas', 'rounds')} • {tr('Efectivo actual equipo', 'Team current cash')}:{' '}
                          {tMc(borrowerCash)}
                        </div>
                        <div className="mt-1 text-[10px] text-amber-200/80">
                          ⌛{' '}
                          {tr(
                            `Responder antes del cierre de la ventana INVEST (Ronda ${ln.roundRequested}); de lo contrario expirará automáticamente.`,
                            `Respond before the INVEST window closes (Round ${ln.roundRequested}); otherwise it will expire automatically.`
                          )}
                        </div>
                      </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            data-testid={`bank-reject-reason-${ln.id}`}
                            disabled={!canDecideLoans}
                            value={rejectReasons[ln.id] ?? ''}
                            onChange={(e) =>
                              setRejectReasons((prev) => ({ ...prev, [ln.id]: e.target.value }))
                            }
                            placeholder={tr(
                              'Motivo si rechaza (opcional)',
                              'Rejection reason (optional)'
                            )}
                            className="w-44 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-white placeholder:text-slate-500 disabled:opacity-50"
                          />
                          <button
                            data-testid={`bank-approve-loan-${ln.id}`}
                            disabled={!canDecideLoans}
                            onClick={() =>
                              emitAction('loan.decide', {
                                loanId: ln.id,
                                decision: 'APPROVE',
                                reason: tr(
                                  'Autorizado por operador de Banca',
                                  'Authorized by Bank operator'
                                ),
                              })
                            }
                            className="btn-success text-xs"
                          >
                            ✓ {tr('Aprobar', 'Approve')}
                          </button>
                          <button
                            data-testid={`bank-reject-loan-${ln.id}`}
                            disabled={!canDecideLoans}
                            onClick={() =>
                              emitAction('loan.decide', {
                                loanId: ln.id,
                                decision: 'REJECT',
                                reason:
                                  (rejectReasons[ln.id] ?? '').trim() ||
                                  tr(
                                    'Solicitud rechazada por el comité de riesgo de la Banca.',
                                    'Request rejected by the Bank risk committee.'
                                  ),
                              })
                            }
                            className="btn-danger text-xs"
                          >
                            ✕ {tr('Rechazar', 'Reject')}
                          </button>
                        </div>
                      </div>
                      );
                })
              )}
                    </div>
          </section>

          <section className="glass-card p-5">
            <h2 className="font-display text-sm font-extrabold uppercase text-cyan-400">
              {tr('2. Cola Manual de Servidores', '2. Manual Server Queue')} ({pendingServers.length})
            </h2>
            <div className="mt-3 space-y-2">
              {pendingServers.length === 0 ? (
                <div className="text-xs italic text-slate-500">
                  {tr('Sin solicitudes de servidor en espera.', 'No server requests waiting.')}
                </div>
              ) : (
                pendingServers.map((u) => {
                  const c = COMPANIES[u.companyId];
                  const prodName = sessionView.products[u.tileIndex]?.name ?? `#${u.tileIndex}`;
                  return (
                    <div
                      key={u.id}
                      className="flex items-center justify-between rounded-lg bg-slate-900/90 p-3 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <CompanyLogo companyId={u.companyId} size="sm" />
                        <div>
                          <span className="font-bold text-white">
                            {c.name} → {tr('Servidor en', 'Server on')} {prodName}
                          </span>
                          <div className="font-mono-num text-[11px] text-slate-400">
                            {tr('Costo', 'Cost')}: {tMc(u.costCents)} (
                            {tr('Efectivo Ronda', 'Effective Round')} {u.effectiveFromRound})
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() =>
                            emitAction('server.decide', {
                              upgradeId: u.id,
                              decision: 'APPROVE',
                            })
                          }
                          className="btn-success text-xs"
                        >
                          {tr('Aprobar', 'Approve')}
                        </button>
                        <button
                          onClick={() =>
                            emitAction('server.decide', {
                              upgradeId: u.id,
                              decision: 'REJECT',
                            })
                          }
                          className="btn-danger text-xs"
                        >
                          {tr('Rechazar', 'Reject')}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Active Loans & Open Receivables */}
          <section className="glass-card p-5">
            <h2 className="font-display text-sm font-extrabold uppercase text-slate-300">
              {tr(
                '3. Cartera de Préstamos y Obligaciones en Mora',
                '3. Loan Portfolio & Overdue Obligations'
              )}
            </h2>
            <div className="mt-3 space-y-2 text-xs">
              {activeLoans.map((ln) => (
                <div
                  key={ln.id}
                  className="flex items-center justify-between rounded bg-slate-900/80 px-3 py-2"
                >
                  <span className="flex items-center gap-2">
                    <CompanyLogo companyId={ln.borrowerCompanyId} size="xs" />
                    <span>
                      {tr('Préstamo', 'Loan')}{' '}
                      <strong>{COMPANIES[ln.borrowerCompanyId].name}</strong> (
                      {tr('Vence Ronda', 'Due Round')} {ln.dueRound})
                    </span>
                  </span>
                  <span className="font-mono-num font-bold text-cyan-300">
                    {tr('Saldo', 'Balance')}: {tMc(ln.remainingDueCents)}
                  </span>
                </div>
              ))}
              {openReceivables.map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between rounded border border-rose-500/40 bg-rose-950/30 px-3 py-2"
                >
                  <span className="flex items-center gap-2">
                    <CompanyLogo companyId={rec.debtorCompanyId} size="xs" />
                    <span>
                      <strong>{tr('MORA:', 'ARREARS:')}</strong>{' '}
                      {COMPANIES[rec.debtorCompanyId].name} {tr('debe a', 'owes')}{' '}
                      {rec.beneficiaryId} ({rec.description})
                    </span>
                  </span>
                  <span className="font-mono-num font-bold text-rose-300">
                    {tMc(rec.remainingAmountCents)}
                  </span>
                </div>
              ))}
              {activeLoans.length === 0 && openReceivables.length === 0 && (
                <div className="text-xs italic text-slate-500">
                  {tr(
                    'No hay préstamos activos ni equipos en mora.',
                    'No active loans or teams in arrears.'
                  )}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right 6 Cols: Double-Entry General Ledger */}
        <div className="col-span-12 lg:col-span-6">
          <section className="glass-card p-5 h-full flex flex-col">
            <div className="space-y-2">
              <h2 className="font-display text-sm font-extrabold uppercase text-amber-400">
                {tr('4. Libro Mayor de Doble Entrada', '4. Double-Entry General Ledger')} (
                {journalEntries.length}{' '}
                {tr('asientos', journalEntries.length === 1 ? 'entry' : 'entries')})
              </h2>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 font-mono-num text-[10px] text-slate-300">
                {COMPANY_IDS.map((cid) => (
                  <span
                    key={cid}
                    className="flex items-center gap-1 rounded bg-slate-900/90 border border-slate-800 px-1.5 py-1"
                  >
                    <CompanyLogo companyId={cid} size="xs" />
                    <span className="font-bold" style={{ color: COMPANIES[cid].color }}>
                      {COMPANIES[cid].badge}
                    </span>
                    <span className="ml-auto text-white">
                      {tMc(sessionView.teams[cid].cashCents, false)}
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-3 max-h-[540px] overflow-y-auto space-y-2 pr-1">
              {journalEntries
                .slice()
                .reverse()
                .map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-bold text-slate-200">
                      <span>
                        #{entry.sequence} • R{entry.roundId} [{entry.kind}]
                      </span>
                      <span className="font-mono-num text-[10px] text-slate-400">
                        {entry.actorId}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-300">
                      {entry.description}
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1 border-t border-slate-800/80 pt-1.5 font-mono-num text-[10px] text-slate-400">
                      {entry.lines.map((l) => (
                        <div key={l.id}>
                          {l.ownerId}:{l.accountType}{' '}
                          {l.debitCents > 0
                            ? `D:${tMc(l.debitCents, false)}`
                            : `C:${tMc(l.creditCents, false)}`}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
