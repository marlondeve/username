import React, { useEffect, useState } from 'react';
import {
  COMPANIES,
  COMPANY_IDS,
  CompanyId,
  DisplayCameraMode,
  DisplayMode,
  GraphicsQuality,
  formatGameCountdown,
  formatMC,
  toCents,
} from '@meritum/protocol';
import { useGameSocket } from '../useGameSocket.js';
import { CompanyLogo } from '../components/CompanyLogo.js';
import { withBase } from '../basePath.js';

export const AdminPage: React.FC = () => {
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
    role: 'ADMIN',
    tokenKey: 'meritum_admin_token',
  });

  const [pinInput, setPinInput] = useState('MERITUM-ADMIN-2026');
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmLiveReset, setConfirmLiveReset] = useState(false);

  // Announcement state
  const [annTitle, setAnnTitle] = useState('COMUNICADO DEL MERCADO');
  const [annBody, setAnnBody] = useState('Cierre de ronda próximo. Revisen sus ofertas.');

  // Compensating entry state
  const [compFrom, setCompFrom] = useState<CompanyId | 'BANK'>('BANK');
  const [compTo, setCompTo] = useState<CompanyId | 'BANK'>('OPENAI');
  const [compAmountMc, setCompAmountMc] = useState('50');
  const [compReason, setCompReason] = useState('');

  // Bank injection state
  const [injectAmountMc, setInjectAmountMc] = useState('1000');
  const [injectReason, setInjectReason] = useState('');

  // Rule config form (all 4 phase timers default to 120s = 2 minutes)
  const [maxRoundsInput, setMaxRoundsInput] = useState('12');
  const [rollSecInput, setRollSecInput] = useState('120');
  const [moveSettleSecInput, setMoveSettleSecInput] = useState('120');
  const [investSecInput, setInvestSecInput] = useState('120');
  const [roundCloseSecInput, setRoundCloseSecInput] = useState('120');
  const [maxServersInput, setMaxServersInput] = useState('4');
  const [allowResaleInput, setAllowResaleInput] = useState(false);
  const [languageInput, setLanguageInput] = useState<'es' | 'en'>('es');
  const [rulesSaving, setRulesSaving] = useState(false);
  const [rulesFeedback, setRulesFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [editProdTile, setEditProdTile] = useState<number>(1);
  const [editProdName, setEditProdName] = useState<string>('IBM Cloud');
  const [editProdPriceMc, setEditProdPriceMc] = useState<number>(160);
  const [editProdRentMc, setEditProdRentMc] = useState<number>(40);

  useEffect(() => {
    if (sessionView) {
      setMaxRoundsInput(String(sessionView.rules.maxRounds));
      setRollSecInput(String(sessionView.rules.rollPhaseSeconds));
      setMoveSettleSecInput(String(sessionView.rules.moveSettlePhaseSeconds));
      setInvestSecInput(String(sessionView.rules.investPhaseSeconds));
      setRoundCloseSecInput(String(sessionView.rules.roundClosePhaseSeconds));
      setMaxServersInput(String(sessionView.rules.maxServersPerProduct));
      setAllowResaleInput(sessionView.rules.allowSecondaryResale);
      setLanguageInput(sessionView.rules.language);
    }
  }, [sessionView?.id, sessionView?.rules.version, sessionView?.rules.maxRounds]);

  useEffect(() => {
    const p = sessionView?.products[editProdTile];
    if (p) {
      setEditProdName(p.name);
      setEditProdPriceMc(Math.round(p.priceCents / 100));
      setEditProdRentMc(Math.round(p.baseRentCents / 100));
    }
  }, [sessionView?.id, sessionView?.boardVersion]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await fetch(withBase('/api/auth/role'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'ADMIN', pin: pinInput }),
      }).then((r) => r.json());
      if (!res.ok) {
        setAuthError(res.error || 'PIN inválido');
        return;
      }
      setToken(res.token);
      setSessionView(res.view);
    } catch (err) {
      setAuthError(String(err));
    }
  };

  if (!token || !sessionView || sessionView.myRole !== 'ADMIN') {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <form
          onSubmit={handleLogin}
          data-testid="admin-login-form"
          className="glass-panel w-full max-w-md rounded-2xl p-8"
        >
          <div className="font-display text-xl font-black text-cyan-400">
            DIRECCIÓN DEL EVENTO (/admin)
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Ingresa la clave de operador administrativo para controlar la sesión y la pantalla
            gigante.
          </p>

          <label className="mt-5 block text-xs font-bold uppercase text-slate-300">
            PIN Administrativo
          </label>
          <input
            data-testid="admin-pin-input"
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
            data-testid="admin-login-submit"
            type="submit"
            className="btn-primary mt-5 w-full"
          >
            Acceder a Consola de Dirección
          </button>
        </form>
      </div>
    );
  }

  const changeDisplay = async (
    mode: DisplayMode,
    extra?: {
      cameraMode?: DisplayCameraMode;
      cameraFocusCompanyId?: CompanyId | null;
      quality?: GraphicsQuality;
      fallback2D?: boolean;
      muted?: boolean;
    }
  ) => {
    const ack = await emitAction('display.modeChanged', {
      mode,
      announcementTitle: annTitle,
      announcementBody: annBody,
      ...extra,
    });
    if (ack.ok) {
      if (extra?.cameraMode === 'FOLLOW_COMPANY' && extra.cameraFocusCompanyId) {
        setStatusMsg(
          `Cámara enfocada en ${COMPANIES[extra.cameraFocusCompanyId].name} (Casilla #${sessionView.teams[extra.cameraFocusCompanyId].position}).`
        );
      } else if (extra?.cameraMode === 'OVERVIEW') {
        setStatusMsg('Cámara restaurada a vista completa de toda la mesa.');
      } else {
        setStatusMsg(`Pantalla cambiada a modo ${mode}`);
      }
    }
  };

  const handleCompensatingEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const ack = await emitAction('admin.compensatingEntry', {
      fromActorId: compFrom,
      toActorId: compTo,
      amountCents: toCents(Number(compAmountMc)),
      reason: compReason,
    });
    if (ack.ok) {
      setCompReason('');
      setStatusMsg('Asiento compensatorio registrado y auditado.');
    }
  };

  const handleBankInjection = async (e: React.FormEvent) => {
    e.preventDefault();
    const ack = await emitAction('admin.bankInjection', {
      amountCents: toCents(Number(injectAmountMc)),
      reason: injectReason,
    });
    if (ack.ok) {
      setInjectReason('');
      setStatusMsg('Inyección de reserva bancaria autorizada.');
    }
  };

  const handleSaveRules = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (rulesSaving) return;
    const parsedMaxRounds = Math.round(Number(maxRoundsInput));
    const minRoundsAllowed = Math.max(1, sessionView.currentRoundId);
    if (!Number.isFinite(parsedMaxRounds) || parsedMaxRounds < minRoundsAllowed || parsedMaxRounds > 99) {
      const msg = `El máximo de rondas debe ser un número entre ${minRoundsAllowed} y 99.`;
      setRulesFeedback({ ok: false, text: msg });
      setStatusMsg(msg);
      return;
    }

    setRulesSaving(true);
    setRulesFeedback(null);
    try {
      const ack = await emitAction<{ maxRounds: number; version: number }>('admin.updateRules', {
        patch: {
          maxRounds: parsedMaxRounds,
          rollPhaseSeconds: Math.round(Number(rollSecInput)),
          moveSettlePhaseSeconds: Math.round(Number(moveSettleSecInput)),
          investPhaseSeconds: Math.round(Number(investSecInput)),
          roundClosePhaseSeconds: Math.round(Number(roundCloseSecInput)),
          maxServersPerProduct: Math.round(Number(maxServersInput)),
          allowSecondaryResale: allowResaleInput,
          language: languageInput,
        },
        reason: 'Configuración de reglas por organizador en /admin',
      });
      if (ack.ok) {
        const appliedRounds = ack.data?.maxRounds ?? parsedMaxRounds;
        const msg = `✓ Guardado: Máx Rondas actualizado a ${appliedRounds} (v${ack.data?.version ?? sessionView.rules.version + 1}).`;
        setRulesFeedback({ ok: true, text: msg });
        setStatusMsg(msg);
      } else {
        const msg = ack.error || 'No se pudieron guardar los parámetros de reglas.';
        setRulesFeedback({ ok: false, text: msg });
        setStatusMsg(msg);
      }
    } finally {
      setRulesSaving(false);
    }
  };

  return (
    <div data-testid="admin-dashboard" className="min-h-screen p-6">
      {/* Top Bar */}
      <header className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl px-6 py-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-display text-lg font-black text-cyan-400">
              DIRECCIÓN DEL EVENTO (/admin)
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                sessionView.isDemo
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/50'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
              }`}
            >
              {sessionView.isDemo ? 'SESIÓN DEMO (DEMO26)' : 'EVENTO OFICIAL (MERITUM)'}
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Versión Snapshot: v{sessionView.version} • Socket:{' '}
            {connected ? '🟢 Conectado' : '🔴 Desconectado'} • Pantalla actual:{' '}
            <strong className="text-white">{sessionView.display.mode}</strong>
          </div>
        </div>

        {/* Switch Live vs Demo Session */}
        <div className="flex items-center gap-2">
          <button
            data-testid="admin-switch-live"
            onClick={() => switchSession('MERITUM')}
            className={
              !sessionView.isDemo ? 'btn-primary text-xs' : 'btn-secondary text-xs'
            }
          >
            Partida Oficial (MERITUM)
          </button>
          <button
            data-testid="admin-switch-demo"
            onClick={() => switchSession('DEMO26')}
            className={
              sessionView.isDemo ? 'btn-primary text-xs' : 'btn-secondary text-xs'
            }
          >
            Modo Demo Aislado (DEMO26)
          </button>
          <a
            href={withBase(`/api/sessions/${sessionView.id}/export/ledger.csv`)}
            className="btn-secondary text-xs no-underline"
          >
            ⬇ Libro Mayor CSV
          </a>
          <a
            href={withBase(`/api/sessions/${sessionView.id}/export/results.json`)}
            className="btn-secondary text-xs no-underline"
          >
            ⬇ Resultados JSON
          </a>
        </div>
      </header>

      {(lastError || statusMsg) && (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-cyan-500/40 bg-slate-900/90 px-4 py-2.5 text-xs">
          <span className={lastError ? 'text-rose-400 font-bold' : 'text-emerald-300 font-bold'}>
            {lastError || statusMsg}
          </span>
          <button
            onClick={() => setStatusMsg(null)}
            className="text-slate-400 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      <div className="mt-6 grid grid-cols-12 gap-6">
        {/* LEFT 4 COLS: Phase Engine & Clock Control */}
        <div className="col-span-12 lg:col-span-4 space-y-6">
          <section className="glass-card p-5">
            <h2 className="font-display text-sm font-extrabold uppercase text-cyan-400">
              1. Control del Motor de Rondas
            </h2>
            <div className="mt-3 grid grid-cols-4 gap-2 rounded-xl bg-slate-950/80 p-3 text-center">
              <div>
                <div className="text-[10px] text-slate-400">RONDA</div>
                <div
                  data-testid="admin-current-round"
                  className="font-mono-num text-lg font-black text-white"
                >
                  {sessionView.currentRoundId} / {sessionView.rules.maxRounds}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">FASE</div>
                <div
                  data-testid="admin-current-phase"
                  className="font-display text-xs font-black text-amber-300"
                >
                  {sessionView.phase}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">RELOJ</div>
                <div className="font-mono-num text-lg font-black text-cyan-300">
                  {remainingSeconds !== null
                    ? `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')}`
                    : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/35 py-0.5 px-1">
                <div className="text-[9px] font-bold text-emerald-300">TOTAL 1:30</div>
                <div
                  data-testid="admin-game-timer"
                  className="font-mono-num text-base font-black text-emerald-400"
                >
                  {formatGameCountdown(gameRemainingSeconds)}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2.5">
              <button
                data-testid="admin-advance-phase-btn"
                onClick={() => emitAction('admin.advancePhase', {})}
                disabled={sessionView.phase === 'FINISHED'}
                className="btn-primary w-full py-3 text-sm"
              >
                {sessionView.phase === 'LOBBY'
                  ? '▶ Iniciar Partida (Abrir Ronda 1)'
                  : sessionView.phase === 'ROLL'
                    ? '🎲 Cerrar Tirada y Liquidar Movimiento'
                    : sessionView.phase === 'MOVE_SETTLE'
                      ? '💼 Abrir Fase de Inversión (INVEST)'
                      : sessionView.phase === 'INVEST'
                        ? '🔒 Cerrar Ronda y Verificar Invariantes'
                        : sessionView.phase === 'ROUND_CLOSE'
                          ? `▶ Abrir Ronda ${sessionView.currentRoundId + 1}`
                          : '🏁 Partida Finalizada'}
              </button>

              <div className="grid grid-cols-2 gap-2">
                {!sessionView.paused ? (
                  <button
                    data-testid="admin-pause-btn"
                    onClick={() => emitAction('admin.pause', {})}
                    className="btn-secondary text-xs"
                  >
                    ⏸ Pausar Reloj
                  </button>
                ) : (
                  <button
                    data-testid="admin-resume-btn"
                    onClick={() => emitAction('admin.resume', {})}
                    className="btn-success text-xs"
                  >
                    ▶ Reanudar Reloj
                  </button>
                )}

                <button
                  data-testid="admin-extend-timer-btn"
                  onClick={() => emitAction('admin.extendTimer', { extraSeconds: 30 })}
                  className="btn-secondary text-xs"
                >
                  ⏱ +30s Fase Actual
                </button>
              </div>

              <button
                data-testid="admin-finish-round-btn"
                onClick={async () => {
                  const ack = await emitAction('admin.finishAfterRound', {
                    immediateIfClosed: true,
                  });
                  if (ack.ok) {
                    setStatusMsg('🏁 Partida finalizada y podio oficial congelado.');
                  }
                }}
                disabled={sessionView.phase === 'FINISHED'}
                className="btn-danger text-xs mt-1"
              >
                {sessionView.phase === 'FINISHED'
                  ? '🏁 Partida ya Finalizada (Podio Congelado)'
                  : '🏁 Finalizar Partida Ahora y Congelar Podio'}
              </button>

              {/* Reset Current Session (LIVE or DEMO) with 2-click inline confirmation */}
              {!confirmLiveReset ? (
                <button
                  data-testid="admin-reset-session-btn"
                  onClick={() => setConfirmLiveReset(true)}
                  className="btn-secondary border border-rose-500/40 text-rose-300 hover:bg-rose-950/60 text-xs"
                >
                  ↺ Reiniciar {sessionView.isDemo ? 'Sesión Demo (DEMO26)' : 'Partida Oficial (MERITUM)'}
                </button>
              ) : (
                <div className="rounded-xl border border-rose-500/60 bg-rose-950/40 p-2.5 text-xs space-y-2">
                  <div className="font-bold text-rose-200 text-center">
                    ¿Reiniciar {sessionView.isDemo ? 'DEMO26' : 'MERITUM'} al Lobby (Ronda 0, 1.000 MC c/u)?
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      data-testid="admin-reset-session-confirm-btn"
                      onClick={async () => {
                        const target = sessionView.isDemo ? 'DEMO' : 'LIVE';
                        const ack = await emitAction('admin.resetSession', {
                          target,
                          confirmText: 'RESET',
                        });
                        setConfirmLiveReset(false);
                        if (ack.ok) {
                          setStatusMsg(
                            `↺ Sesión ${sessionView.isDemo ? 'DEMO26' : 'MERITUM'} reiniciada limpia en Lobby.`
                          );
                        }
                      }}
                      className="btn-danger text-xs py-1.5"
                    >
                      ✓ Sí, Reiniciar
                    </button>
                    <button
                      onClick={() => setConfirmLiveReset(false)}
                      className="btn-secondary text-xs py-1.5"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Guided Demo Rehearsal Controls */}
          <section className="glass-card border border-amber-500/30 p-5">
            <h2 className="font-display text-sm font-extrabold uppercase text-amber-400">
              2. Ensayo Guiado (Modo Demo Aislado)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Ejecuta secuencias predeterminadas sobre la sesión DEMO26 sin afectar nunca la
              partida oficial.
            </p>
            <div className="mt-3 flex flex-col gap-2">
              <button
                data-testid="demo-step-1-btn"
                onClick={async () => {
                  await switchSession('DEMO26');
                  await emitAction('admin.demoStep', { step: 'STEP_1_OPEN_AND_ROLL' });
                }}
                className="btn-secondary text-left text-xs"
              >
                1️⃣ Demo Paso 1: Abrir Ronda 1 + 12 Tiradas Simultáneas
              </button>
              <button
                data-testid="demo-step-2-btn"
                onClick={async () => {
                  await switchSession('DEMO26');
                  await emitAction('admin.demoStep', {
                    step: 'STEP_2_INVEST_BUY_AND_SHARE',
                  });
                }}
                className="btn-secondary text-left text-xs"
              >
                2️⃣ Demo Paso 2: Compra Producto, 2 Servidores, Venta 25% y Préstamo
              </button>
              <button
                data-testid="demo-step-3-btn"
                onClick={async () => {
                  await switchSession('DEMO26');
                  await emitAction('admin.demoStep', {
                    step: 'STEP_3_ROUND2_RENT_AND_AUDIT',
                  });
                }}
                className="btn-secondary text-left text-xs"
              >
                3️⃣ Demo Paso 3: Ronda 2 Cruce START, Reparto Renta 75/25 y Auditoría
              </button>
              <button
                data-testid="demo-step-4-btn"
                onClick={async () => {
                  await switchSession('DEMO26');
                  await emitAction('admin.demoStep', { step: 'STEP_4_PODIUM' });
                }}
                className="btn-secondary text-left text-xs"
              >
                4️⃣ Demo Paso 4: Cerrar Ronda y Congelar Podio Final
              </button>
              <button
                data-testid="demo-reset-btn"
                onClick={async () => {
                  await switchSession('DEMO26');
                  const ack = await emitAction('admin.resetSession', {
                    target: 'DEMO',
                    confirmText: 'RESET',
                  });
                  if (ack.ok) {
                    setStatusMsg('↺ Sesión Demo (DEMO26) reiniciada al Lobby.');
                  }
                }}
                className="btn-danger text-xs mt-1"
              >
                ↺ Reiniciar Sesión Demo (Preserva Partida Real)
              </button>
            </div>
          </section>
        </div>

        {/* CENTER 4 COLS: Display Screen Remote Control & Pre-game Rules */}
        <div className="col-span-12 lg:col-span-4 space-y-6">
          <section className="glass-card p-5">
            <h2 className="font-display text-sm font-extrabold uppercase text-cyan-400">
              3. Control de Pantalla Gigante (/display)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Cambia la escena proyectada sin alterar el reloj ni la fase del motor.
            </p>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {(
                [
                  ['INTRO', '🎬 Intro & Logos'],
                  ['LOBBY_QR', '📱 Lobby & QR'],
                  ['BOARD_3D', '🎮 Tablero 3D'],
                  ['RANKING', '📊 Ranking Completo'],
                  ['PAUSE', '⏸ Pantalla Pausa'],
                  ['ANNOUNCEMENT', '📢 Anuncio Especial'],
                  ['PODIUM', '🏆 Vista Podio'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  data-testid={`admin-display-mode-${m}`}
                  onClick={() => changeDisplay(m)}
                  className={
                    sessionView.display.mode === m
                      ? 'btn-primary text-xs'
                      : 'btn-secondary text-xs'
                  }
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-4 border-t border-slate-800 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-extrabold uppercase text-amber-300">
                  🎥 Cámara Pantalla Grande (Zoom a Ficha)
                </span>
                <span className="text-[10px] text-slate-400">
                  {sessionView.display.cameraMode === 'FOLLOW_COMPANY' &&
                  sessionView.display.cameraFocusCompanyId
                    ? `Zoom: ${COMPANIES[sessionView.display.cameraFocusCompanyId].shortName}`
                    : 'Vista mesa completa'}
                </span>
              </div>

              <button
                data-testid="admin-camera-overview"
                onClick={() =>
                  changeDisplay('BOARD_3D', {
                    cameraMode: 'OVERVIEW',
                    cameraFocusCompanyId: null,
                  })
                }
                className={`mt-2 w-full py-2 text-xs ${
                  sessionView.display.cameraMode !== 'FOLLOW_COMPANY'
                    ? 'btn-primary'
                    : 'btn-secondary'
                }`}
              >
                🌐 Vista Desde Arriba — Toda la Mesa
              </button>

              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {COMPANY_IDS.map((cid) => {
                  const c = COMPANIES[cid];
                  const pos = sessionView.teams[cid]?.position ?? 0;
                  const isFocused =
                    sessionView.display.cameraMode === 'FOLLOW_COMPANY' &&
                    sessionView.display.cameraFocusCompanyId === cid;
                  return (
                    <button
                      key={cid}
                      data-testid={`admin-camera-focus-${cid}`}
                      onClick={() =>
                        changeDisplay('BOARD_3D', {
                          cameraMode: isFocused ? 'OVERVIEW' : 'FOLLOW_COMPANY',
                          cameraFocusCompanyId: isFocused ? null : cid,
                        })
                      }
                      style={{
                        borderColor: isFocused ? '#facc15' : `${c.color}66`,
                        backgroundColor: isFocused ? `${c.color}38` : 'rgba(15,23,42,0.85)',
                      }}
                      className="flex items-center justify-between gap-1 rounded-lg border px-1.5 py-1.5 text-left transition-all hover:brightness-110"
                      title={`Enfocar cámara en ${c.name} (Casilla #${pos})`}
                    >
                      <span className="flex items-center gap-1 min-w-0">
                        <CompanyLogo companyId={cid} size="xs" />
                        <span className="text-[10px] font-extrabold text-white truncate">
                          {c.shortName}
                        </span>
                      </span>
                      <span className="font-mono-num text-[9px] font-bold text-cyan-300 shrink-0">
                        #{pos}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
              <span className="text-xs text-slate-300">Calidad Render 3D:</span>
              <div className="flex gap-1">
                {(['HIGH', 'MEDIUM', 'LOW'] as GraphicsQuality[]).map((q) => (
                  <button
                    key={q}
                    onClick={() => changeDisplay(sessionView.display.mode, { quality: q })}
                    className={`rounded px-2 py-1 text-[10px] font-bold ${
                      sessionView.display.quality === q
                        ? 'bg-cyan-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {q}
                  </button>
                ))}
                <button
                  onClick={() =>
                    changeDisplay(sessionView.display.mode, {
                      fallback2D: !sessionView.display.fallback2D,
                    })
                  }
                  className={`rounded px-2 py-1 text-[10px] font-bold ${
                    sessionView.display.fallback2D
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  2D Fallback
                </button>
                <button
                  data-testid="admin-toggle-mute"
                  onClick={() =>
                    changeDisplay(sessionView.display.mode, {
                      muted: !sessionView.display.muted,
                    })
                  }
                  className={`rounded px-2 py-1 text-[10px] font-bold ${
                    sessionView.display.muted
                      ? 'bg-rose-500 text-white'
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {sessionView.display.muted ? '🔇 Muted' : '🔊 Sonido'}
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-2 border-t border-slate-800 pt-3">
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Título del anuncio"
                className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="text"
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Mensaje del anuncio"
                className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              />
            </div>
          </section>

          {/* Rule Configuration */}
          <section className="glass-card p-5">
            <h2 className="font-display text-sm font-extrabold uppercase text-cyan-400">
              4. Parámetros de Reglas (v{sessionView.rules.version})
            </h2>
            <form onSubmit={handleSaveRules}>
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="text-slate-400">Máx Rondas</label>
                  <input
                    data-testid="admin-max-rounds-input"
                    type="number"
                    min={Math.max(1, sessionView.currentRoundId)}
                    max={99}
                    value={maxRoundsInput}
                    onChange={(e) => {
                      setMaxRoundsInput(e.target.value);
                      setRulesFeedback(null);
                    }}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400">Máx Servidores</label>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={maxServersInput}
                    onChange={(e) => {
                      setMaxServersInput(e.target.value);
                      setRulesFeedback(null);
                    }}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400">Dados (s)</label>
                  <input
                    type="number"
                    min={10}
                    max={3600}
                    value={rollSecInput}
                    onChange={(e) => {
                      setRollSecInput(e.target.value);
                      setRulesFeedback(null);
                    }}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400">Liquidación (s)</label>
                  <input
                    type="number"
                    min={10}
                    max={3600}
                    value={moveSettleSecInput}
                    onChange={(e) => {
                      setMoveSettleSecInput(e.target.value);
                      setRulesFeedback(null);
                    }}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400">Inversión (s)</label>
                  <input
                    type="number"
                    min={10}
                    max={3600}
                    value={investSecInput}
                    onChange={(e) => {
                      setInvestSecInput(e.target.value);
                      setRulesFeedback(null);
                    }}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400">Cierre Ronda (s)</label>
                  <input
                    type="number"
                    min={10}
                    max={3600}
                    value={roundCloseSecInput}
                    onChange={(e) => {
                      setRoundCloseSecInput(e.target.value);
                      setRulesFeedback(null);
                    }}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                  />
                </div>
              </div>

              <label className="mt-3 flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={allowResaleInput}
                  onChange={(e) => {
                    setAllowResaleInput(e.target.checked);
                    setRulesFeedback(null);
                  }}
                />
                Habilitar reventa secundaria de bloques del 25% entre inversores
              </label>

              <div className="mt-2 flex items-center justify-between text-xs text-slate-300">
                <span>Idioma de Interfaz:</span>
                <select
                  data-testid="admin-language-select"
                  value={languageInput}
                  onChange={(e) => {
                    setLanguageInput(e.target.value as 'es' | 'en');
                    setRulesFeedback(null);
                  }}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                >
                  <option value="es">Español (ES)</option>
                  <option value="en">English (EN)</option>
                </select>
              </div>

              <button
                type="submit"
                data-testid="admin-save-rules-btn"
                disabled={rulesSaving || !connected}
                className="btn-primary mt-3 w-full text-xs font-black"
              >
                {rulesSaving ? 'Guardando...' : '💾 Guardar Parámetros de Reglas'}
              </button>

              {rulesFeedback && (
                <div
                  data-testid="admin-rules-feedback"
                  className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                    rulesFeedback.ok
                      ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
                      : 'border-rose-500/50 bg-rose-950/50 text-rose-300'
                  }`}
                >
                  {rulesFeedback.text}
                </div>
              )}
            </form>

            {sessionView.phase === 'LOBBY' && (
              <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs">
                <div className="font-bold text-slate-300">
                  Editor de Catálogo de Productos (Pre-Partida):
                </div>
                <select
                  value={editProdTile}
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    setEditProdTile(idx);
                    const p = sessionView.products[idx];
                    if (p) {
                      setEditProdName(p.name);
                      setEditProdPriceMc(Math.round(p.priceCents / 100));
                      setEditProdRentMc(Math.round(p.baseRentCents / 100));
                    }
                  }}
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                >
                  {Object.values(sessionView.products).map((p) => (
                    <option key={p.tileIndex} value={p.tileIndex}>
                      #{p.tileIndex} {p.name} ({p.founderCompanyId})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={editProdName}
                    onChange={(e) => setEditProdName(e.target.value)}
                    placeholder="Nombre"
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                  />
                  <input
                    type="number"
                    value={editProdPriceMc}
                    onChange={(e) => setEditProdPriceMc(Number(e.target.value))}
                    placeholder="Precio MC"
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                  />
                  <input
                    type="number"
                    value={editProdRentMc}
                    onChange={(e) => setEditProdRentMc(Number(e.target.value))}
                    placeholder="Renta MC"
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                  />
                </div>
                <button
                  onClick={async () => {
                    const ack = await emitAction('admin.updateProductCatalog', {
                      tileIndex: editProdTile,
                      name: editProdName,
                      priceCents: toCents(editProdPriceMc),
                      baseRentCents: toCents(editProdRentMc),
                    });
                    if (ack.ok) {
                      setStatusMsg(`Producto #${editProdTile} actualizado.`);
                    }
                  }}
                  className="btn-secondary w-full text-xs"
                >
                  Actualizar Producto #{editProdTile}
                </button>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT 4 COLS: Teams, Captains & Audited Compensating Entries */}
        <div className="col-span-12 lg:col-span-4 space-y-6">
          <section className="glass-card p-5">
            <h2 className="font-display text-sm font-extrabold uppercase text-cyan-400">
              5. Equipos, Capitanes y Patrimonio ({COMPANY_IDS.length} Equipos)
            </h2>
            <div className="mt-3 max-h-[430px] overflow-y-auto space-y-2 pr-1">
              {COMPANY_IDS.map((cid) => {
                const c = COMPANIES[cid];
                const t = sessionView.teams[cid];
                const members = sessionView.participants.filter(
                  (p) => p.companyId === cid
                );
                return (
                  <div
                    key={cid}
                    style={{ borderColor: c.color }}
                    className="rounded-lg border-l-4 bg-slate-900/90 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span className="flex items-center gap-2 min-w-0">
                        <CompanyLogo companyId={cid} size="sm" />
                        <span style={{ color: c.color }} className="truncate">
                          {c.badge} — {c.name}
                        </span>
                      </span>
                      <span className="font-mono-num text-white shrink-0">
                        {formatMC(t.cashCents)} • #{t.position}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {members.map((m) => (
                        <div
                          key={m.id}
                          className="inline-flex items-center overflow-hidden rounded bg-slate-800 text-[10px]"
                        >
                          <button
                            onClick={() =>
                              emitAction('admin.assignCaptain', {
                                companyId: cid,
                                participantId: m.id,
                              })
                            }
                            title={
                              m.isCaptain
                                ? 'Operador principal con control activo'
                                : 'Espectador (solo lectura) — Clic para ascender a Operador principal'
                            }
                            className={`px-2 py-0.5 font-semibold ${
                              m.isCaptain
                                ? 'bg-amber-500 text-slate-950 font-black'
                                : 'text-sky-200 hover:bg-slate-700'
                            }`}
                          >
                            {m.isCaptain ? '★ ' : '👁 '}
                            {m.name}
                          </button>
                          <button
                            onClick={() =>
                              emitAction('admin.kickParticipant', {
                                participantId: m.id,
                                reason: 'Removido por operador en /admin',
                              })
                            }
                            title="Expulsar participante (auditado)"
                            className="bg-rose-950/80 px-1.5 py-0.5 text-rose-300 hover:bg-rose-700 hover:text-white"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Audited Compensating Journal Entry & Bank Injection */}
          <section className="glass-card p-5">
            <h2 className="font-display text-sm font-extrabold uppercase text-cyan-400">
              6. Asientos Compensatorios e Inyección Auditada
            </h2>
            <form onSubmit={handleCompensatingEntry} className="mt-3 space-y-2 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={compFrom}
                  onChange={(e) => setCompFrom(e.target.value as CompanyId | 'BANK')}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                >
                  <option value="BANK">Origen: BANCA</option>
                  {COMPANY_IDS.map((cid) => (
                    <option key={cid} value={cid}>
                      Origen: {cid}
                    </option>
                  ))}
                </select>
                <select
                  value={compTo}
                  onChange={(e) => setCompTo(e.target.value as CompanyId | 'BANK')}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                >
                  <option value="BANK">Destino: BANCA</option>
                  {COMPANY_IDS.map((cid) => (
                    <option key={cid} value={cid}>
                      Destino: {cid}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={compAmountMc}
                  onChange={(e) => setCompAmountMc(e.target.value)}
                  placeholder="MC"
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={compReason}
                  onChange={(e) => setCompReason(e.target.value)}
                  placeholder="Motivo obligatorio de auditoría..."
                  required
                  className="flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                />
                <button type="submit" className="btn-secondary text-xs">
                  Registrar Asiento
                </button>
              </div>
            </form>

            <form
              onSubmit={handleBankInjection}
              className="mt-4 flex gap-2 border-t border-slate-800 pt-3 text-xs"
            >
              <input
                type="number"
                value={injectAmountMc}
                onChange={(e) => setInjectAmountMc(e.target.value)}
                className="w-24 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
              />
              <input
                type="text"
                value={injectReason}
                onChange={(e) => setInjectReason(e.target.value)}
                placeholder="Motivo inyección Banca..."
                required
                className="flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
              />
              <button type="submit" className="btn-secondary text-xs">
                Inyectar Banca
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};
