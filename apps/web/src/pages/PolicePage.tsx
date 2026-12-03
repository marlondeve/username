import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  COMPANIES,
  COMPANY_IDS,
  CompanyId,
  PoliceAlert,
  formatGameCountdown,
  toCents,
} from '@meritum/protocol';
import { useGameSocket } from '../useGameSocket.js';
import { CompanyLogo } from '../components/CompanyLogo.js';
import { soundFX } from '../sound.js';
import { withBase } from '../basePath.js';
import { useI18n } from '../i18n.js';

type PoliceTab = 'OPEN' | 'DIRECT' | 'IGNORED' | 'FINED';

const FINE_PRESETS = ['50', '100', '150', '200', '300'] as const;

export const PolicePage: React.FC = () => {
  const { isEn, tr, tPhaseShort, tCornerTheme, tMc, tTime } = useI18n();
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
    if (connected && initialSession && token) {
      switchSession(initialSession);
    }
  }, [connected, initialSession, token, switchSession]);

  const [pinInput, setPinInput] = useState('MERITUM-POLICE-2026');
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PoliceTab>('OPEN');
  const [muted, setMuted] = useState(false);

  // Per-alert fine amount & custom reason inputs
  const [fineAmounts, setFineAmounts] = useState<Record<string, string>>({});
  const [fineReasons, setFineReasons] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // Direct discretionary fine (any company, no prior alert or reason required)
  const [directCompanyId, setDirectCompanyId] = useState<CompanyId>('OPENAI');
  const [directAmount, setDirectAmount] = useState<string>('100');
  const [directReason, setDirectReason] = useState<string>('');
  const [directSubmitting, setDirectSubmitting] = useState<boolean>(false);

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
        setAuthError(res.error || tr('PIN de Policía inválido', 'Invalid Police PIN'));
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
                {tr('POLICÍA DEL MERCADO (/police)', 'MARKET POLICE (/police)')}
              </div>
              <div className="text-[11px] text-slate-400">
                {tr(
                  'Consola Móvil de Detección y Multas',
                  'Mobile Detection & Fines Console'
                )}
              </div>
            </div>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-slate-300">
            {tr(
              'Recibe alertas en vivo cuando una empresa cometa una acción poco ética o sea detectada al hackear un servidor (sin descuento automático), y emite multas obligatorias desde alertas o directamente a cualquier empresa.',
              'Receive live alerts when a company takes an unethical action or is caught hacking a server (no automatic deduction), and issue mandatory fines from alerts or directly to any company.'
            )}
          </p>

          <label className="mt-5 block text-xs font-bold uppercase text-slate-300">
            {tr('PIN de Policía', 'Police PIN')}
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
            {tr('🚔 Acceder a Consola Policial', '🚔 Access Police Console')}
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
  const getAlertTitle = (alert: PoliceAlert) =>
    isEn && alert.titleEn ? alert.titleEn : alert.title;
  const getAlertDetail = (alert: PoliceAlert) =>
    isEn && alert.detailEn ? alert.detailEn : alert.detail;

  const handleIssueFine = async (alert: PoliceAlert) => {
    if (submittingId) return;
    const rawMc = Number(getAmountStr(alert.id));
    if (!Number.isFinite(rawMc) || rawMc <= 0) {
      setLastError(
        tr(
          'Ingresa un monto de multa válido mayor a 0 MC.',
          'Enter a valid fine amount greater than 0 MC.'
        )
      );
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
          tr(
            `⚖️ Multa obligatoria de ${tMc(toCents(rawMc))} aplicada a ${compName}.${
              ack.data.unpaidReceivableCents > 0
                ? ` (Efectivo: ${tMc(ack.data.paidCashCents)} • Mora: ${tMc(ack.data.unpaidReceivableCents)})`
                : ''
            }`,
            `⚖️ Mandatory fine of ${tMc(toCents(rawMc))} issued to ${compName}.${
              ack.data.unpaidReceivableCents > 0
                ? ` (Cash: ${tMc(ack.data.paidCashCents)} • Arrears: ${tMc(ack.data.unpaidReceivableCents)})`
                : ''
            }`
          )
        );
        if (popupAlertId === alert.id) {
          setPopupAlertId(null);
        }
      }
    } finally {
      setSubmittingId(null);
    }
  };

  const handleDirectFine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (directSubmitting) return;
    const rawMc = Number(directAmount);
    if (!Number.isFinite(rawMc) || rawMc <= 0) {
      setLastError(
        tr(
          'Ingresa un monto de multa válido mayor a 0 MC.',
          'Enter a valid fine amount greater than 0 MC.'
        )
      );
      return;
    }
    setDirectSubmitting(true);
    setLastError(null);
    try {
      const ack = await emitAction<{
        alert: PoliceAlert;
        paidCashCents: number;
        unpaidReceivableCents: number;
      }>('police.fine.direct', {
        companyId: directCompanyId,
        amountCents: toCents(rawMc),
        reason: directReason.trim() || undefined,
      });
      if (ack.ok && ack.data) {
        const compName = COMPANIES[directCompanyId].shortName;
        setDirectReason('');
        setStatusMsg(
          tr(
            `⚖️ Multa directa obligatoria de ${tMc(toCents(rawMc))} aplicada a ${compName}.${
              ack.data.unpaidReceivableCents > 0
                ? ` (Efectivo: ${tMc(ack.data.paidCashCents)} • Mora: ${tMc(ack.data.unpaidReceivableCents)})`
                : ''
            }`,
            `⚖️ Direct mandatory fine of ${tMc(toCents(rawMc))} issued to ${compName}.${
              ack.data.unpaidReceivableCents > 0
                ? ` (Cash: ${tMc(ack.data.paidCashCents)} • Arrears: ${tMc(ack.data.unpaidReceivableCents)})`
                : ''
            }`
          )
        );
      }
    } finally {
      setDirectSubmitting(false);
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
            ? tr(
                `↩ Alerta de ${COMPANIES[alert.companyId].shortName} reactivada en cola principal.`,
                `↩ Alert for ${COMPANIES[alert.companyId].shortName} reopened in main queue.`
              )
            : tr(
                `🗂 Alerta de ${COMPANIES[alert.companyId].shortName} archivada (puedes emitir la multa más adelante si lo decides).`,
                `🗂 Alert for ${COMPANIES[alert.companyId].shortName} archived (you can still issue the fine later if you decide to).`
              )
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
                {tr('Ronda', 'Round')} {alert.roundId}
                {alert.createdAt ? ` • ${tTime(alert.createdAt)}` : ''} •{' '}
                {tr('Efectivo actual', 'Current cash')}:{' '}
                <strong className="text-emerald-300">{tMc(teamCash)}</strong>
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
            {isHack
              ? tr('👾 Hackeo', '👾 Hack')
              : `🚨 ${alert.sourceCorner ? tCornerTheme(alert.sourceCorner) : tr('Ética', 'Ethics')}`}
          </span>
        </div>

        <div className="rounded-xl bg-slate-950/90 border border-slate-800 px-2.5 py-2 text-[11px] leading-snug text-slate-200">
          <div className="font-bold text-white">{getAlertTitle(alert)}</div>
          <div className="mt-0.5 text-slate-300">{getAlertDetail(alert)}</div>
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
              placeholder={tr('Motivo de la multa (opcional)...', 'Fine reason (optional)...')}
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
              {isBusy
                ? tr('Cobrando...', 'Charging...')
                : tr(`⚖️ Multar ${amountVal || '0'} MC`, `⚖️ Fine ${amountVal || '0'} MC`)}
            </button>

            {isArchived ? (
              <button
                type="button"
                data-testid={`police-reopen-btn-${alert.id}`}
                disabled={!connected || isBusy}
                onClick={() => handleArchiveAlert(alert, true)}
                className="btn-secondary py-2 text-xs font-bold"
              >
                {tr('↩ Volver a Activas', '↩ Reopen to Active')}
              </button>
            ) : (
              <button
                type="button"
                data-testid={`police-archive-btn-${alert.id}`}
                disabled={!connected || isBusy}
                onClick={() => handleArchiveAlert(alert, false)}
                className="btn-secondary py-2 text-xs font-bold"
              >
                {tr('🗂 Archivar (Sin multar)', '🗂 Archive (No fine)')}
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
                {tr('POLICÍA DEL MERCADO', 'MARKET POLICE')}
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-300 font-mono-num">
                <span>R{sessionView.currentRoundId}</span>
                <span>•</span>
                <span className="font-bold text-amber-300">
                  {sessionView.paused ? tr('PAUSA', 'PAUSED') : tPhaseShort(sessionView.phase)}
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
              title={tr(
                'Cambiar entre Sala Oficial y Demo',
                'Switch between Official and Demo rooms'
              )}
            >
              {sessionView.joinCode}
            </button>
            <button
              type="button"
              data-testid="police-mute-toggle"
              onClick={() => setMuted((m) => !m)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
              title={tr('Activar / Silenciar alarma policial', 'Mute / Unmute police alarm')}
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
            <div className="text-[8px] font-sans uppercase text-rose-300">
              {tr('Alertas Activas', 'Active Alerts')}
            </div>
            <div data-testid="police-open-count" className="text-sm font-black text-white">
              {openAlerts.length}
            </div>
          </div>
          <div className="rounded-lg border border-slate-700 bg-slate-900/80 py-1">
            <div className="text-[8px] font-sans uppercase text-slate-400">
              {tr('Archivadas', 'Archived')}
            </div>
            <div className="text-sm font-black text-slate-200">{ignoredAlerts.length}</div>
          </div>
          <div className="rounded-lg border border-blue-500/40 bg-blue-950/35 py-1">
            <div className="text-[8px] font-sans uppercase text-blue-300">
              {tr('Total Multado', 'Total Fined')}
            </div>
            <div className="text-sm font-black text-blue-200">
              {tMc(totalFinedCents)}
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
                  {tr('Radar Policial en Escucha', 'Police Radar Listening')}
                </div>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  {tr(
                    'Aún no hay detecciones pendientes. Aquí saltará una alerta automática cuando una empresa sea detectada en una acción poco ética o hackeo de servidor (20%), sin descuentos automáticos. También puedes usar la pestaña ⚖️ Multar para sancionar directamente a cualquier empresa.',
                    'No pending detections yet. An automatic alert will pop up here whenever a company is detected on an unethical move or server hack (20%), with no automatic deductions. You can also use the ⚖️ Direct tab to fine any company directly.'
                  )}
                </p>
              </div>
            ) : (
              openAlerts.map((a) => renderAlertCard(a, false))
            )}
          </>
        )}

        {activeTab === 'DIRECT' && (
          <form
            onSubmit={handleDirectFine}
            data-testid="police-direct-fine-form"
            className="rounded-2xl border border-amber-400/50 bg-slate-900/90 p-3.5 space-y-3 shadow-lg"
          >
            <div>
              <div className="font-display text-xs font-black uppercase text-amber-300">
                {tr('⚖️ Multa Directa a Cualquier Empresa', '⚖️ Direct Fine to Any Company')}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-300 leading-snug">
                {tr(
                  'Emite una multa obligatoria al instante a cualquier corporación, sin necesidad de alerta previa ni motivo obligatorio.',
                  'Issue an instant mandatory fine to any corporation — no prior alert or reason required.'
                )}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                {tr('1. Selecciona la Empresa', '1. Select Target Company')}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {COMPANY_IDS.map((cid) => {
                  const comp = COMPANIES[cid];
                  const team = sessionView.teams[cid];
                  const selected = directCompanyId === cid;
                  return (
                    <button
                      key={cid}
                      type="button"
                      data-testid={`police-direct-company-${cid}`}
                      onClick={() => setDirectCompanyId(cid)}
                      className={`flex items-center justify-between gap-1.5 rounded-xl border px-2 py-2 text-left transition-all ${
                        selected
                          ? 'border-rose-400 bg-rose-500/20 text-white shadow-sm shadow-rose-500/30'
                          : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <CompanyLogo companyId={cid} size="xs" />
                        <span className="truncate text-[11px] font-extrabold">{comp.shortName}</span>
                      </span>
                      <span className="shrink-0 text-right leading-none">
                        <span className="block font-mono-num text-[10px] font-bold text-emerald-300">
                          {tMc(team?.cashCents ?? 0, false)}
                        </span>
                        {team?.inDefault && (
                          <span className="text-[8px] font-black uppercase text-rose-400">
                            {tr('MORA', 'DUE')}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
                <span>{tr('2. Define el Monto (MC)', '2. Set Fine Amount (MC)')}</span>
                <span className="font-mono-num text-emerald-300">
                  {COMPANIES[directCompanyId].shortName}:{' '}
                  {tMc(sessionView.teams[directCompanyId]?.cashCents ?? 0)}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {FINE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDirectAmount(preset)}
                    className={`rounded-lg border py-1.5 font-mono-num text-[11px] font-black transition-colors ${
                      directAmount === preset
                        ? 'border-rose-400 bg-rose-500/25 text-white'
                        : 'border-slate-700 bg-slate-950/80 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  data-testid="police-direct-amount-input"
                  type="number"
                  min={1}
                  step={10}
                  value={directAmount}
                  onChange={(e) => setDirectAmount(e.target.value)}
                  className="w-28 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono-num text-sm font-black text-white"
                  placeholder="MC"
                />
                <input
                  data-testid="police-direct-reason-input"
                  type="text"
                  maxLength={200}
                  value={directReason}
                  onChange={(e) => setDirectReason(e.target.value)}
                  placeholder={tr(
                    'Motivo opcional (puedes dejarlo vacío)',
                    'Optional reason (can leave blank)'
                  )}
                  className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            <button
              type="submit"
              data-testid="police-direct-fine-submit"
              disabled={!canIssueFineNow || directSubmitting}
              className="w-full rounded-xl bg-gradient-to-r from-rose-600 to-red-600 py-3 text-xs font-black text-white shadow-lg shadow-rose-950/40 hover:from-rose-500 hover:to-red-500 disabled:opacity-45"
            >
              {directSubmitting
                ? tr('Emitiendo multa...', 'Issuing fine...')
                : tr(
                    `⚖️ Multar a ${COMPANIES[directCompanyId].shortName} (${directAmount || '0'} MC)`,
                    `⚖️ Fine ${COMPANIES[directCompanyId].shortName} (${directAmount || '0'} MC)`
                  )}
            </button>
            {!canIssueFineNow && (
              <div className="text-center text-[10px] text-amber-300">
                {tr(
                  'Las multas se habilitan cuando la partida está en curso (fuera de Lobby/Pausa).',
                  'Fines are enabled while a match is actively running (not in Lobby/Paused).'
                )}
              </div>
            )}
          </form>
        )}

        {activeTab === 'IGNORED' && (
          <>
            {ignoredAlerts.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-400">
                {tr(
                  'No tienes alertas archivadas. Las alertas que decidas no multar aún quedan aquí por si decides cobrar la multa más adelante.',
                  'You have no archived alerts. Alerts you choose not to fine yet stay here in case you decide to issue the fine later.'
                )}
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
                {tr(
                  'Todavía no has emitido ninguna multa en esta partida.',
                  'You have not issued any fines in this match yet.'
                )}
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
                        -{tMc(a.finedAmountCents ?? 0)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 flex items-center gap-1.5 flex-wrap">
                      {a.kind === 'DIRECT_FINE' && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-300 border border-amber-400/40">
                          {tr('Directa', 'Direct')}
                        </span>
                      )}
                      <span>{a.fineReason || getAlertTitle(a)}</span>
                    </div>
                    <div className="flex items-center justify-between font-mono-num text-[10px] text-slate-400">
                      <span>
                        {tr('Infracción', 'Offense')} R{a.roundId} → {tr('Multada', 'Fined')} R
                        {a.finedAtRound ?? a.roundId}
                        {a.finedAt ? ` • ${tTime(a.finedAt)}` : ''}
                      </span>
                      <span>
                        {tr('Ef', 'Cash')}:{tMc(a.paidCashCents, false)}
                        {a.unpaidReceivableCents > 0
                          ? ` • ${tr('Mora', 'Arrears')}:${tMc(a.unpaidReceivableCents, false)}`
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
      <nav className="shrink-0 grid grid-cols-4 border-t border-slate-800 bg-slate-950/95 px-1.5 py-1.5 gap-1">
        {(
          [
            ['OPEN', tr('🚨 Alertas', '🚨 Alerts'), openAlerts.length],
            ['DIRECT', tr('⚖️ Multar', '⚖️ Direct'), null],
            ['IGNORED', tr('🗂 Archivo', '🗂 Archive'), ignoredAlerts.length],
            ['FINED', tr('✅ Multas', '✅ Fined'), finedAlerts.length],
          ] as const
        ).map(([tabKey, label, count]) => (
          <button
            key={tabKey}
            type="button"
            data-testid={`police-tab-${tabKey}`}
            onClick={() => setActiveTab(tabKey)}
            className={`flex items-center justify-center gap-1 rounded-xl py-2 px-1 text-[10px] font-black transition-colors ${
              activeTab === tabKey
                ? tabKey === 'DIRECT'
                  ? 'bg-rose-600/30 text-rose-200 border border-rose-400/60'
                  : 'bg-blue-600/30 text-blue-200 border border-blue-400/60'
                : 'bg-slate-900/70 text-slate-400 border border-transparent'
            }`}
          >
            <span className="truncate">{label}</span>
            {count !== null && (
              <span className="rounded-full bg-slate-950/80 px-1.5 py-[1px] font-mono-num text-[9px]">
                {count}
              </span>
            )}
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
                    {popupAlert.kind === 'SERVER_HACK_DETECTED'
                      ? tr(
                          '¡DETECCIÓN EN VIVO — HACKEO DE SERVIDOR!',
                          'LIVE DETECTION — SERVER HACK!'
                        )
                      : tr('¡DETECCIÓN POLICIAL EN VIVO!', 'LIVE POLICE DETECTION!')}
                  </div>
                  <div className="text-sm font-black text-white truncate">
                    {COMPANIES[popupAlert.companyId].name} • {tr('Ronda', 'Round')}{' '}
                    {popupAlert.roundId}
                  </div>
                </div>
              </div>
              <CompanyLogo companyId={popupAlert.companyId} size="md" />
            </div>

            <div className="rounded-xl border border-rose-500/40 bg-slate-900/95 p-3 text-xs space-y-1">
              <div className="font-extrabold text-amber-300">{getAlertTitle(popupAlert)}</div>
              <div className="text-slate-100 leading-relaxed">{getAlertDetail(popupAlert)}</div>
              <div className="pt-1 font-mono-num text-[11px] text-emerald-300">
                {tr(
                  `Efectivo actual de ${COMPANIES[popupAlert.companyId].shortName}:`,
                  `${COMPANIES[popupAlert.companyId].shortName} current cash:`
                )}{' '}
                <strong>
                  {tMc(sessionView.teams[popupAlert.companyId]?.cashCents ?? 0)}
                </strong>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase text-slate-300">
                {tr('Definir Multa Obligatoria (MC)', 'Set Mandatory Fine (MC)')}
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
                  placeholder={tr('Motivo de la multa (opcional)', 'Fine reason (optional)')}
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
                {tr('⏸ Decidir Luego', '⏸ Decide Later')}
              </button>
              <button
                type="button"
                disabled={!canIssueFineNow || submittingId === popupAlert.id}
                onClick={() => handleIssueFine(popupAlert)}
                className="rounded-xl bg-gradient-to-r from-rose-600 to-red-600 py-2.5 text-xs font-black text-white shadow-lg hover:from-rose-500 hover:to-red-500 disabled:opacity-45"
              >
                {tr(
                  `⚖️ Multar ${getAmountStr(popupAlert.id) || '0'} MC`,
                  `⚖️ Fine ${getAmountStr(popupAlert.id) || '0'} MC`
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
