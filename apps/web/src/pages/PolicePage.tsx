import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  COMPANIES,
  PoliceAlert,
  formatGameCountdown,
  formatMC,
  toCents,
} from '@meritum/protocol';
import { useGameSocket } from '../useGameSocket.js';
import { CompanyLogo } from '../components/CompanyLogo.js';
import { soundFX } from '../sound.js';
import { withBase } from '../basePath.js';

type PoliceTab = 'OPEN' | 'IGNORED' | 'FINED';

const FINE_PRESETS = ['50', '100', '150', '200', '300'] as const;

export const PolicePage: React.FC = () => {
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
    setLastError,
    emitAction,
    switchSession,
  } = useGameSocket({
    role: 'POLICE',
    tokenKey: 'meritum_police_token',
    defaultSessionId: initialSession,
  });

  useEffect(() => {
    if (initialSession && token) {
      switchSession(initialSession);
    }
  }, [initialSession, token, switchSession]);

  const [pinInput, setPinInput] = useState('MERITUM-POLICE-2026');
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PoliceTab>('OPEN');
  const [muted, setMuted] = useState(false);

  // Per-alert fine amount & custom reason inputs
  const [fineAmounts, setFineAmounts] = useState<Record<string, string>>({});
  const [fineReasons, setFineReasons] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // Instant popup queue when a brand-new detection arrives live
  const [popupAlertId, setPopupAlertId] = useState<string | null>(null);
  const seenOpenIdsRef = useRef<Set<string>>(new Set());
  const initializedSessionRef = useRef<string | null>(null);

  const allAlerts = sessionView?.policeAlerts ?? [];

  useEffect(() => {
    if (!sessionView || sessionView.myRole !== 'POLICE') return;
    const openAlerts = (sessionView.policeAlerts ?? []).filter((a) => a.status === 'OPEN');

    // First load for a session: mark existing alerts as seen so reload doesn't spam popups,
    // except if a brand-new alert arrives afterwards!
    if (initializedSessionRef.current !== sessionView.id) {
      initializedSessionRef.current = sessionView.id;
      seenOpenIdsRef.current = new Set(openAlerts.map((a) => a.id));
      return;
    }

    const newlyArrived = openAlerts.filter((a) => !seenOpenIdsRef.current.has(a.id));
    if (newlyArrived.length > 0) {
      for (const a of newlyArrived) {
        seenOpenIdsRef.current.add(a.id);
      }
      const latest = newlyArrived[newlyArrived.length - 1];
      setPopupAlertId(latest.id);
      soundFX.playPoliceAlert(muted);
      try {
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.([180, 90, 180]);
        }
      } catch {
        // Ignore vibrate failure on unsupported devices
      }
    }
  }, [sessionView?.id, sessionView?.myRole, sessionView?.policeAlerts, muted]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await fetch(withBase('/api/auth/role'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'POLICE', pin: pinInput, sessionId: initialSession }),
      }).then((r) => r.json());
      if (!res.ok) {
        setAuthError(res.error || 'PIN de Policía inválido');
        return;
      }
      setToken(res.token);
      setSessionView(res.view);
    } catch (err) {
      setAuthError(String(err));
    }
  };

  if (!token || !sessionView || sessionView.myRole !== 'POLICE') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#040814] p-4">
        <form
          onSubmit={handleLogin}
          data-testid="police-login-form"
          className="glass-panel w-full max-w-md rounded-2xl border-2 border-blue-500/50 p-7"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-400/60 bg-blue-600/25 text-xl">
              🚔
            </span>
            <div>
              <div className="font-display text-lg font-black text-blue-300">
                POLICÍA DEL MERCADO (/police)
              </div>
              <div className="text-[11px] text-slate-400">
                Consola Móvil de Detección y Multas
              </div>
            </div>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-slate-300">
            Recibe alertas en vivo cuando una empresa falle una opción poco ética o sea detectada al
            hackear un servidor, y decide libremente el monto y el momento de cobrar multas
            obligatorias.
          </p>

          <label className="mt-5 block text-xs font-bold uppercase text-slate-300">
            PIN de Policía
          </label>
          <input
            data-testid="police-pin-input"
            type="password"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white"
          />

          {authError && (
            <div className="mt-3 rounded-lg bg-rose-500/20 p-2 text-xs font-bold text-rose-300">
              {authError}
            </div>
          )}

          <button
            data-testid="police-login-submit"
            type="submit"
            className="btn-primary mt-5 w-full py-3 text-sm font-black"
          >
            🚔 Acceder a Consola Policial
          </button>
        </form>
      </div>
    );
  }

  const openAlerts = allAlerts
    .filter((a) => a.status === 'OPEN')
    .slice()
    .reverse();
  const ignoredAlerts = allAlerts
    .filter((a) => a.status === 'IGNORED')
    .slice()
    .reverse();
  const finedAlerts = allAlerts
    .filter((a) => a.status === 'FINED')
    .slice()
    .reverse();
  const totalFinedCents = finedAlerts.reduce((sum, a) => sum + (a.finedAmountCents ?? 0), 0);

  const popupAlert: PoliceAlert | null =
    popupAlertId ? allAlerts.find((a) => a.id === popupAlertId && a.status === 'OPEN') ?? null : null;

  const canIssueFineNow =
    connected &&
    !sessionView.paused &&
    sessionView.phase !== 'LOBBY' &&
    sessionView.phase !== 'FINISHED';

  const getAmountStr = (alertId: string) => fineAmounts[alertId] ?? '150';

  const handleIssueFine = async (alert: PoliceAlert) => {
    if (submittingId) return;
    const rawMc = Number(getAmountStr(alert.id));
    if (!Number.isFinite(rawMc) || rawMc <= 0) {
      setLastError('Ingresa un monto de multa válido mayor a 0 MC.');
      return;
    }
    setSubmittingId(alert.id);
    setLastError(null);
    try {
      const ack = await emitAction<{
        alert: PoliceAlert;
        paidCashCents: number;
        unpaidReceivableCents: number;
      }>('police.fine.issue', {
        alertId: alert.id,
        amountCents: toCents(rawMc),
        reason: (fineReasons[alert.id] ?? '').trim() || undefined,
      });
      if (ack.ok && ack.data) {
        const compName = COMPANIES[alert.companyId].shortName;
        setStatusMsg(
          `⚖️ Multa obligatoria de ${formatMC(toCents(rawMc))} aplicada a ${compName}.${
            ack.data.unpaidReceivableCents > 0
              ? ` (Efectivo: ${formatMC(ack.data.paidCashCents)} • Mora: ${formatMC(ack.data.unpaidReceivableCents)})`
              : ''
          }`
        );
        if (popupAlertId === alert.id) {
          setPopupAlertId(null);
        }
      }
    } finally {
      setSubmittingId(null);
    }
  };

  const handleArchiveAlert = async (alert: PoliceAlert, reopen = false) => {
    if (submittingId) return;
    setSubmittingId(alert.id);
    try {
      const ack = await emitAction('police.alert.archive', {
        alertId: alert.id,
        reopen,
      });
      if (ack.ok) {
        setStatusMsg(
          reopen
            ? `↩ Alerta de ${COMPANIES[alert.companyId].shortName} reactivada en cola principal.`
            : `🗂 Alerta de ${COMPANIES[alert.companyId].shortName} archivada (puedes emitir la multa más adelante si lo decides).`
        );
        if (popupAlertId === alert.id) {
          setPopupAlertId(null);
        }
      }
    } finally {
      setSubmittingId(null);
    }
  };

  const renderAlertCard = (alert: PoliceAlert, isArchived = false) => {
    const comp = COMPANIES[alert.companyId];
    const teamCash = sessionView.teams[alert.companyId]?.cashCents ?? 0;
    const isHack = alert.kind === 'SERVER_HACK_DETECTED';
    const amountVal = getAmountStr(alert.id);
    const reasonVal = fineReasons[alert.id] ?? '';
    const isBusy = submittingId === alert.id;

    return (
      <div
        key={alert.id}
        data-testid={`police-alert-card-${alert.id}`}
        style={{ borderColor: isHack ? '#e879f9' : '#f43f5e' }}
        className="rounded-2xl border-l-4 border border-slate-800 bg-slate-900/95 p-3 text-xs space-y-2.5 shadow-lg"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CompanyLogo companyId={alert.companyId} size="sm" />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-white truncate">{comp.name}</span>
                <span
                  style={{ backgroundColor: comp.color, color: '#020617' }}
                  className="rounded px-1.5 py-[1px] font-mono-num text-[9px] font-black shrink-0"
                >
                  {comp.badge}
                </span>
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400 font-mono-num">
                Ronda {alert.roundId} • Efectivo actual:{' '}
                <strong className="text-emerald-300">{formatMC(teamCash)}</strong>
              </div>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
              isHack
                ? 'bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/50'
                : 'bg-rose-500/25 text-rose-200 border border-rose-400/50'
            }`}
          >
            {isHack ? '👾 Hackeo' : `🚨 ${alert.sourceCorner ?? 'Ética'}`}
          </span>
        </div>

        <div className="rounded-xl bg-slate-950/90 border border-slate-800 px-2.5 py-2 text-[11px] leading-snug text-slate-200">
          <div className="font-bold text-white">{alert.title}</div>
          <div className="mt-0.5 text-slate-300">{alert.detail}</div>
        </div>

        {/* Custom Fine Amount Controls */}
        <div className="space-y-2">
          <div className="grid grid-cols-5 gap-1">
            {FINE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setFineAmounts((prev) => ({ ...prev, [alert.id]: preset }))}
                className={`rounded-lg border py-1 font-mono-num text-[10px] font-black transition-colors ${
                  amountVal === preset
                    ? 'border-blue-400 bg-blue-500/25 text-blue-200'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              data-testid={`police-fine-amount-${alert.id}`}
              type="number"
              min={1}
              step={10}
              value={amountVal}
              onChange={(e) =>
                setFineAmounts((prev) => ({ ...prev, [alert.id]: e.target.value }))
              }
              placeholder="MC"
              className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-num text-xs font-bold text-white"
            />
            <input
              data-testid={`police-fine-reason-${alert.id}`}
              type="text"
              maxLength={200}
              value={reasonVal}
              onChange={(e) =>
                setFineReasons((prev) => ({ ...prev, [alert.id]: e.target.value }))
              }
              placeholder="Motivo de la multa (opcional)..."
              className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid={`police-issue-fine-btn-${alert.id}`}
              disabled={!canIssueFineNow || isBusy}
              onClick={() => handleIssueFine(alert)}
              className="rounded-xl bg-gradient-to-r from-rose-600 to-red-600 py-2 text-xs font-black text-white shadow hover:from-rose-500 hover:to-red-500 disabled:opacity-45"
            >
              {isBusy ? 'Cobrando...' : `⚖️ Multar ${amountVal || '0'} MC`}
            </button>

            {isArchived ? (
              <button
                type="button"
                data-testid={`police-reopen-btn-${alert.id}`}
                disabled={!connected || isBusy}
                onClick={() => handleArchiveAlert(alert, true)}
                className="btn-secondary py-2 text-xs font-bold"
              >
                ↩ Volver a Activas
              </button>
            ) : (
              <button
                type="button"
                data-testid={`police-archive-btn-${alert.id}`}
                disabled={!connected || isBusy}
                onClick={() => handleArchiveAlert(alert, false)}
                className="btn-secondary py-2 text-xs font-bold"
              >
                🗂 Archivar (Sin multar)
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="police-dashboard"
      className="mx-auto flex h-[100dvh] w-full max-w-lg flex-col overflow-hidden bg-[#040814] text-slate-100"
    >
      {/* MOBILE TACTICAL HEADER */}
      <header className="shrink-0 border-b border-blue-500/35 bg-gradient-to-r from-slate-950 via-[#07152e] to-slate-950 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-blue-400/60 bg-blue-600/25 text-base">
              🚔
            </span>
            <div className="min-w-0 leading-tight">
              <div className="font-display text-xs font-black tracking-wide text-blue-300 truncate">
                POLICÍA DEL MERCADO
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-300 font-mono-num">
                <span>R{sessionView.currentRoundId}</span>
                <span>•</span>
                <span className="font-bold text-amber-300">
                  {sessionView.paused ? 'PAUSA' : sessionView.phase}
                </span>
                <span>•</span>
                <span className="text-cyan-300">
                  {remainingSeconds !== null ? `${remainingSeconds}s` : '—'}
                </span>
                <span>•</span>
                <span className="text-emerald-400 font-bold">
                  {formatGameCountdown(gameRemainingSeconds)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => switchSession(sessionView.isDemo ? 'MERITUM' : 'DEMO26')}
              className={`rounded-lg border px-2 py-1 text-[10px] font-black ${
                sessionView.isDemo
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                  : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
              }`}
              title="Cambiar entre Sala Oficial y Demo"
            >
              {sessionView.joinCode}
            </button>
            <button
              type="button"
              data-testid="police-mute-toggle"
              onClick={() => setMuted((m) => !m)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
              title="Activar / Silenciar alarma policial"
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                connected ? 'bg-emerald-400' : 'bg-rose-500'
              }`}
            />
          </div>
        </div>

        {/* Compact KPI Strip */}
        <div className="mt-2 grid grid-cols-3 gap-1.5 text-center font-mono-num text-[10px]">
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/35 py-1">
            <div className="text-[8px] font-sans uppercase text-rose-300">Alertas Activas</div>
            <div data-testid="police-open-count" className="text-sm font-black text-white">
              {openAlerts.length}
            </div>
          </div>
          <div className="rounded-lg border border-slate-700 bg-slate-900/80 py-1">
            <div className="text-[8px] font-sans uppercase text-slate-400">Archivadas</div>
            <div className="text-sm font-black text-slate-200">{ignoredAlerts.length}</div>
          </div>
          <div className="rounded-lg border border-blue-500/40 bg-blue-950/35 py-1">
            <div className="text-[8px] font-sans uppercase text-blue-300">Total Multado</div>
            <div className="text-sm font-black text-blue-200">
              {formatMC(totalFinedCents, false)} MC
            </div>
          </div>
        </div>
      </header>

      {/* FEEDBACK / ERROR BANNER */}
      {(lastError || statusMsg) && (
        <div className="shrink-0 px-3 pt-2">
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-bold ${
              lastError
                ? 'border-rose-500/60 bg-rose-950/75 text-rose-200'
                : 'border-blue-400/50 bg-blue-950/70 text-blue-100'
            }`}
          >
            <span className="truncate">{lastError || statusMsg}</span>
            <button
              type="button"
              onClick={() => {
                setLastError(null);
                setStatusMsg(null);
              }}
              className="text-slate-300 hover:text-white"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* MAIN SCROLLABLE ALERT QUEUE */}
      <main className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5">
        {activeTab === 'OPEN' && (
          <>
            {openAlerts.length === 0 ? (
              <div
                data-testid="police-empty-open"
                className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/60 px-5 py-10 text-center"
              >
                <div className="text-3xl">🛡️</div>
                <div className="mt-2 font-display text-xs font-black uppercase text-blue-300">
                  Radar Policial en Escucha
                </div>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  Aún no hay detecciones pendientes. Aquí saltará una alerta automática cada vez que
                  una empresa falle una opción poco ética o sea detectada (20%) hackeando un
                  servidor.
                </p>
              </div>
            ) : (
              openAlerts.map((a) => renderAlertCard(a, false))
            )}
          </>
        )}

        {activeTab === 'IGNORED' && (
          <>
            {ignoredAlerts.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-400">
                No tienes alertas archivadas. Las alertas que decidas no multar aún quedan aquí por
                si decides cobrar la multa más adelante.
              </div>
            ) : (
              ignoredAlerts.map((a) => renderAlertCard(a, true))
            )}
          </>
        )}

        {activeTab === 'FINED' && (
          <>
            {finedAlerts.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-400">
                Todavía no has emitido ninguna multa en esta partida.
              </div>
            ) : (
              finedAlerts.map((a) => {
                const comp = COMPANIES[a.companyId];
                return (
                  <div
                    key={a.id}
                    data-testid={`police-fined-item-${a.id}`}
                    className="rounded-2xl border border-emerald-500/40 bg-slate-900/90 p-3 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-bold text-white min-w-0">
                        <CompanyLogo companyId={a.companyId} size="xs" />
                        <span className="truncate">{comp.name}</span>
                      </span>
                      <span className="font-mono-num font-black text-rose-300 shrink-0">
                        -{formatMC(a.finedAmountCents ?? 0)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300">{a.fineReason || a.title}</div>
                    <div className="flex items-center justify-between font-mono-num text-[10px] text-slate-400">
                      <span>
                        Infracción R{a.roundId} → Multada R{a.finedAtRound ?? a.roundId}
                      </span>
                      <span>
                        Ef:{formatMC(a.paidCashCents, false)}
                        {a.unpaidReceivableCents > 0
                          ? ` • Mora:${formatMC(a.unpaidReceivableCents, false)}`
                          : ''}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </>
        )}
      </main>

      {/* MOBILE BOTTOM NAV */}
      <nav className="shrink-0 grid grid-cols-3 border-t border-slate-800 bg-slate-950/95 px-2 py-1.5 gap-1.5">
        {(
          [
            ['OPEN', '🚨 Alertas', openAlerts.length],
            ['IGNORED', '🗂 Archivadas', ignoredAlerts.length],
            ['FINED', '✅ Multadas', finedAlerts.length],
          ] as const
        ).map(([tabKey, label, count]) => (
          <button
            key={tabKey}
            type="button"
            data-testid={`police-tab-${tabKey}`}
            onClick={() => setActiveTab(tabKey)}
            className={`flex items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-black transition-colors ${
              activeTab === tabKey
                ? 'bg-blue-600/30 text-blue-200 border border-blue-400/60'
                : 'bg-slate-900/70 text-slate-400 border border-transparent'
            }`}
          >
            <span>{label}</span>
            <span className="rounded-full bg-slate-950/80 px-1.5 py-[1px] font-mono-num text-[9px]">
              {count}
            </span>
          </button>
        ))}
      </nav>

      {/* INSTANT POPUP ALERT MODAL WHEN NEW DETECTION ARRIVES LIVE */}
      {popupAlert && (
        <div
          data-testid="police-live-alert-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/92 p-3 backdrop-blur-md"
        >
          <div className="glass-panel w-full max-w-md rounded-2xl border-2 border-rose-500 p-4 space-y-3 shadow-2xl shadow-rose-950/60">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-400 bg-rose-600/30 text-xl animate-pulse">
                  🚨
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="font-display text-[11px] font-black uppercase text-rose-300">
                    ¡DETECCIÓN POLICIAL EN VIVO!
                  </div>
                  <div className="text-sm font-black text-white truncate">
                    {COMPANIES[popupAlert.companyId].name} • Ronda {popupAlert.roundId}
                  </div>
                </div>
              </div>
              <CompanyLogo companyId={popupAlert.companyId} size="md" />
            </div>

            <div className="rounded-xl border border-rose-500/40 bg-slate-900/95 p-3 text-xs space-y-1">
              <div className="font-extrabold text-amber-300">{popupAlert.title}</div>
              <div className="text-slate-100 leading-relaxed">{popupAlert.detail}</div>
              <div className="pt-1 font-mono-num text-[11px] text-emerald-300">
                Efectivo actual de {COMPANIES[popupAlert.companyId].shortName}:{' '}
                <strong>
                  {formatMC(sessionView.teams[popupAlert.companyId]?.cashCents ?? 0)}
                </strong>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase text-slate-300">
                Definir Multa Obligatoria (MC)
              </div>
              <div className="grid grid-cols-5 gap-1">
                {FINE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setFineAmounts((prev) => ({ ...prev, [popupAlert.id]: preset }))
                    }
                    className={`rounded-lg border py-1 font-mono-num text-[11px] font-black ${
                      getAmountStr(popupAlert.id) === preset
                        ? 'border-rose-400 bg-rose-500/25 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  step={10}
                  value={getAmountStr(popupAlert.id)}
                  onChange={(e) =>
                    setFineAmounts((prev) => ({ ...prev, [popupAlert.id]: e.target.value }))
                  }
                  className="w-24 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono-num text-sm font-black text-white"
                />
                <input
                  type="text"
                  maxLength={200}
                  value={fineReasons[popupAlert.id] ?? ''}
                  onChange={(e) =>
                    setFineReasons((prev) => ({ ...prev, [popupAlert.id]: e.target.value }))
                  }
                  placeholder="Motivo de la multa (opcional)"
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPopupAlertId(null)}
                className="btn-secondary py-2.5 text-xs font-bold"
              >
                ⏸ Decidir Luego
              </button>
              <button
                type="button"
                disabled={!canIssueFineNow || submittingId === popupAlert.id}
                onClick={() => handleIssueFine(popupAlert)}
                className="rounded-xl bg-gradient-to-r from-rose-600 to-red-600 py-2.5 text-xs font-black text-white shadow-lg hover:from-rose-500 hover:to-red-500 disabled:opacity-45"
              >
                ⚖️ Multar {getAmountStr(popupAlert.id) || '0'} MC
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
