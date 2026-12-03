import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  COMPANIES,
  COMPANY_IDS,
  CompanyId,
  DEFAULT_QR_CONFIG,
  DisplayCameraMode,
  DisplayMode,
  GraphicsQuality,
  QrConfig,
  QrDisplaySize,
  QrErrorCorrectionLevel,
  formatGameCountdown,
  formatMC,
  normalizeQrConfig,
  toCents,
} from '@meritum/protocol';
import { useGameSocket } from '../useGameSocket.js';
import { CompanyLogo } from '../components/CompanyLogo.js';
import { APP_BASE_PATH, withBase } from '../basePath.js';

interface AdminQrPreview {
  joinCode: string;
  joinUrl: string;
  baseUrl: string;
  autoBaseUrl: string;
  lanIp: string;
  qrDataUrl: string;
}

const QR_COLOR_PRESETS = [
  { label: 'Clásico', darkColor: '#0A0F1D', lightColor: '#FFFFFF' },
  { label: 'Meritum Azul', darkColor: '#0F3D91', lightColor: '#FFFFFF' },
  { label: 'Nocturno', darkColor: '#22D3EE', lightColor: '#090F1E' },
] as const;

export const AdminPage: React.FC = () => {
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
    role: 'ADMIN',
    tokenKey: 'meritum_admin_token',
    defaultSessionId: initialSession,
  });

  useEffect(() => {
    if (initialSession && token) {
      switchSession(initialSession);
    }
  }, [initialSession, token, switchSession]);

  const [pinInput, setPinInput] = useState('MERITUM-ADMIN-2026');
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmLiveReset, setConfirmLiveReset] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // QR configuration form state (synced from sessionView.display.qr)
  const [qrDraft, setQrDraft] = useState<QrConfig>(() => ({ ...DEFAULT_QR_CONFIG }));
  const [qrPreview, setQrPreview] = useState<AdminQrPreview | null>(null);
  const [qrPreviewLoading, setQrPreviewLoading] = useState(false);
  const [qrSaving, setQrSaving] = useState(false);
  const [qrFeedback, setQrFeedback] = useState<{ ok: boolean; text: string } | null>(null);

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
  const [allowServerHackingInput, setAllowServerHackingInput] = useState(true);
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
      setAllowServerHackingInput(sessionView.rules.allowServerHacking !== false);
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

  const savedQrSignature = sessionView
    ? JSON.stringify(normalizeQrConfig(sessionView.display.qr))
    : '';

  useEffect(() => {
    if (sessionView) {
      setQrDraft(normalizeQrConfig(sessionView.display.qr));
      setQrFeedback(null);
    }
  }, [sessionView?.id, savedQrSignature]);

  useEffect(() => {
    if (!token || !sessionView || sessionView.myRole !== 'ADMIN') return;
    let cancelled = false;
    setQrPreviewLoading(true);
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        preview: '1',
        sessionId: sessionView.id,
        joinCode: sessionView.joinCode,
        basePath: APP_BASE_PATH,
        customBaseUrl: qrDraft.customBaseUrl,
        customFullUrl: qrDraft.customFullUrl,
        darkColor: qrDraft.darkColor,
        lightColor: qrDraft.lightColor,
        errorCorrectionLevel: qrDraft.errorCorrectionLevel,
        margin: String(qrDraft.margin),
      });
      fetch(withBase(`/api/qr?${params.toString()}`))
        .then((r) => r.json())
        .then((data) => {
          if (!cancelled && data?.ok) {
            setQrPreview({
              joinCode: data.joinCode,
              joinUrl: data.joinUrl,
              baseUrl: data.baseUrl,
              autoBaseUrl: data.autoBaseUrl,
              lanIp: data.lanIp,
              qrDataUrl: data.qrDataUrl,
            });
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setQrPreviewLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    token,
    sessionView?.id,
    sessionView?.joinCode,
    sessionView?.myRole,
    qrDraft.customBaseUrl,
    qrDraft.customFullUrl,
    qrDraft.darkColor,
    qrDraft.lightColor,
    qrDraft.errorCorrectionLevel,
    qrDraft.margin,
  ]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await fetch(withBase('/api/auth/role'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'ADMIN', pin: pinInput, sessionId: initialSession }),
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
          allowServerHacking: allowServerHackingInput,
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

  const copyToClipboard = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setStatusMsg(`📋 URL copiada (${label}): ${text}`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      setStatusMsg(`Copia manualmente: ${text}`);
    }
  };

  const handleSaveQr = async (e?: React.FormEvent, alsoShowOnDisplay = false) => {
    e?.preventDefault();
    if (qrSaving) return;

    const cleanBase = qrDraft.customBaseUrl.trim().replace(/\/+$/, '');
    const cleanFull = qrDraft.customFullUrl.trim();
    if (cleanBase && !/^https?:\/\/.+/i.test(cleanBase)) {
      const msg = 'El Dominio Base debe comenzar con http:// o https://';
      setQrFeedback({ ok: false, text: msg });
      setStatusMsg(msg);
      return;
    }
    if (cleanFull && !/^https?:\/\/.+/i.test(cleanFull)) {
      const msg = 'La URL Completa personalizada debe comenzar con http:// o https://';
      setQrFeedback({ ok: false, text: msg });
      setStatusMsg(msg);
      return;
    }

    setQrSaving(true);
    setQrFeedback(null);
    try {
      const ack = await emitAction<QrConfig>('admin.updateQrConfig', {
        patch: {
          ...qrDraft,
          customBaseUrl: cleanBase,
          customFullUrl: cleanFull,
        },
        resetToDefaults: false,
      });
      if (!ack.ok) {
        const msg = ack.error || 'No se pudo guardar la configuración del QR.';
        setQrFeedback({ ok: false, text: msg });
        setStatusMsg(msg);
        return;
      }
      if (alsoShowOnDisplay) {
        await emitAction('display.modeChanged', {
          mode: 'LOBBY_QR',
          announcementTitle: annTitle,
          announcementBody: annBody,
        });
      }
      const msg = alsoShowOnDisplay
        ? '✓ QR guardado y proyectado ahora mismo en /display (LOBBY_QR).'
        : '✓ Configuración del QR guardada y sincronizada en vivo con /display.';
      setQrFeedback({ ok: true, text: msg });
      setStatusMsg(msg);
    } finally {
      setQrSaving(false);
    }
  };

  const handleResetQr = async () => {
    if (qrSaving) return;
    setQrSaving(true);
    setQrFeedback(null);
    try {
      const ack = await emitAction<QrConfig>('admin.updateQrConfig', {
        patch: {},
        resetToDefaults: true,
      });
      if (ack.ok) {
        setQrDraft({ ...DEFAULT_QR_CONFIG });
        const msg = '↺ Configuración del QR restaurada a los valores por defecto.';
        setQrFeedback({ ok: true, text: msg });
        setStatusMsg(msg);
      } else {
        const msg = ack.error || 'No se pudo restaurar el QR.';
        setQrFeedback({ ok: false, text: msg });
        setStatusMsg(msg);
      }
    } finally {
      setQrSaving(false);
    }
  };

  const handleDownloadQrPng = async () => {
    try {
      const params = new URLSearchParams({
        preview: '1',
        hiRes: '1',
        sessionId: sessionView.id,
        joinCode: sessionView.joinCode,
        basePath: APP_BASE_PATH,
        customBaseUrl: qrDraft.customBaseUrl,
        customFullUrl: qrDraft.customFullUrl,
        darkColor: qrDraft.darkColor,
        lightColor: qrDraft.lightColor,
        errorCorrectionLevel: qrDraft.errorCorrectionLevel,
        margin: String(qrDraft.margin),
      });
      const res = await fetch(withBase(`/api/qr?${params.toString()}`)).then((r) => r.json());
      if (!res?.ok || !res.qrDataUrl) {
        setStatusMsg('No se pudo generar el PNG en alta resolución.');
        return;
      }
      const a = document.createElement('a');
      a.href = res.qrDataUrl;
      a.download = `meritum-qr-${sessionView.joinCode.toLowerCase()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setStatusMsg(`⬇ QR descargado en HD (1024×1024) para ${sessionView.joinCode}.`);
    } catch (err) {
      setStatusMsg(`Error descargando QR: ${String(err)}`);
    }
  };

  const currentOriginBase =
    typeof window !== 'undefined' ? `${window.location.origin}${APP_BASE_PATH}` : '';
  const publicBaseForDisplay = (
    qrPreview?.baseUrl ||
    qrDraft.customBaseUrl ||
    currentOriginBase
  ).replace(/\/+$/, '');
  const activeCode = sessionView.joinCode;
  const quickLaunchUrls = [
    {
      key: 'display',
      icon: '🖥️',
      label: 'Pantalla Gigante',
      routeTag: '/display',
      href: withBase(`/display?session=${encodeURIComponent(activeCode)}`),
      publicUrl: `${publicBaseForDisplay}/display?session=${encodeURIComponent(activeCode)}`,
      accent: 'border-cyan-500/40 hover:border-cyan-400',
    },
    {
      key: 'bank',
      icon: '🏦',
      label: 'Terminal Banca',
      routeTag: '/bank',
      href: withBase(`/bank?session=${encodeURIComponent(activeCode)}`),
      publicUrl: `${publicBaseForDisplay}/bank?session=${encodeURIComponent(activeCode)}`,
      accent: 'border-amber-500/40 hover:border-amber-400',
    },
    {
      key: 'police',
      icon: '🚔',
      label: 'Policía Móvil',
      routeTag: '/police',
      href: withBase(`/police?session=${encodeURIComponent(activeCode)}`),
      publicUrl: `${publicBaseForDisplay}/police?session=${encodeURIComponent(activeCode)}`,
      accent: 'border-blue-500/50 hover:border-blue-400',
    },
    {
      key: 'play',
      icon: '📱',
      label: 'Jugadores',
      routeTag: `/play?join=${activeCode}`,
      href: withBase(`/play?join=${encodeURIComponent(activeCode)}`),
      publicUrl:
        qrPreview?.joinUrl || `${publicBaseForDisplay}/play?join=${encodeURIComponent(activeCode)}`,
      accent: 'border-emerald-500/40 hover:border-emerald-400',
    },
    {
      key: 'admin',
      icon: '🎛️',
      label: 'Consola Admin',
      routeTag: '/admin',
      href: withBase(`/admin?session=${encodeURIComponent(activeCode)}`),
      publicUrl: `${publicBaseForDisplay}/admin?session=${encodeURIComponent(activeCode)}`,
      accent: 'border-violet-500/40 hover:border-violet-400',
    },
    {
      key: 'health',
      icon: '🩺',
      label: 'Estado API',
      routeTag: '/api/health',
      href: withBase('/api/health'),
      publicUrl: `${publicBaseForDisplay}/api/health`,
      accent: 'border-slate-600/60 hover:border-slate-400',
    },
  ];

  const isQrDirty = JSON.stringify(normalizeQrConfig(qrDraft)) !== savedQrSignature;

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
        <div className="flex flex-wrap items-center gap-2">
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

      {/* Quick Launch URLs Bar (Open Each Screen in a New Tab + Copy Link) */}
      <section
        data-testid="admin-urls-bar"
        className="glass-panel mt-4 rounded-2xl px-5 py-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-display text-xs font-extrabold uppercase tracking-wider text-cyan-300">
              🔗 Accesos Directos — Abrir en Nueva Pestaña
            </span>
            <span className="rounded bg-slate-800/90 px-2 py-0.5 font-mono-num text-[10px] font-bold text-slate-300">
              Sala: {activeCode}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              document
                .getElementById('admin-qr-config')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-900/60"
          >
            ⚙️ Configurar Código QR ↓
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
          {quickLaunchUrls.map((u) => (
            <div
              key={u.key}
              className={`flex items-center justify-between gap-2 rounded-xl border bg-slate-950/80 px-3 py-2 transition-colors ${u.accent}`}
            >
              <a
                href={u.href}
                target="_blank"
                rel="noopener noreferrer"
                data-testid={`admin-open-url-${u.key}`}
                className="flex min-w-0 flex-1 items-center gap-2 no-underline group"
                title={`Abrir ${u.label} en nueva pestaña (${u.publicUrl})`}
              >
                <span className="text-base shrink-0">{u.icon}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-extrabold text-white group-hover:text-cyan-300">
                    <span className="truncate">{u.label}</span>
                    <span className="text-[10px] text-cyan-400 shrink-0">↗</span>
                  </div>
                  <div className="truncate font-mono-num text-[10px] text-slate-400">
                    {u.routeTag}
                  </div>
                </div>
              </a>
              <button
                type="button"
                data-testid={`admin-copy-url-${u.key}`}
                onClick={() => copyToClipboard(u.key, u.publicUrl, u.label)}
                title={`Copiar enlace público: ${u.publicUrl}`}
                className="shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-200 hover:border-cyan-400 hover:text-cyan-200"
              >
                {copiedKey === u.key ? '✓' : '📋'}
              </button>
            </div>
          ))}
        </div>
      </section>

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

          {/* Live QR Code Configurator */}
          <section
            id="admin-qr-config"
            data-testid="admin-qr-config-section"
            className="glass-card border border-cyan-500/35 p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-extrabold uppercase text-cyan-400">
                2. Configuración del Código QR
              </h2>
              {isQrDirty ? (
                <span className="rounded-full bg-amber-500/20 border border-amber-400/50 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  Cambios sin guardar
                </span>
              ) : (
                <span className="rounded-full bg-emerald-500/15 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  Sincronizado
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Personaliza la URL, textos, tamaño y colores del QR proyectado en{' '}
              <code className="text-cyan-300">/display</code>.
            </p>

            {/* Live QR Preview Box */}
            <div className="mt-3 flex flex-col items-center rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 text-center">
              <div className="text-[11px] font-extrabold text-cyan-300">
                {qrDraft.title || DEFAULT_QR_CONFIG.title}
              </div>
              {qrDraft.subtitle && (
                <div className="mt-0.5 text-[10px] text-slate-400 max-w-xs">
                  {qrDraft.subtitle}
                </div>
              )}
              <div
                style={{ backgroundColor: qrDraft.lightColor }}
                className="mt-2.5 rounded-xl p-2 shadow-lg"
              >
                {qrPreview?.qrDataUrl ? (
                  <img
                    data-testid="admin-qr-preview-image"
                    src={qrPreview.qrDataUrl}
                    alt={`Vista previa QR ${activeCode}`}
                    className={`transition-opacity ${qrPreviewLoading ? 'opacity-60' : 'opacity-100'} ${
                      qrDraft.displaySize === 'LG'
                        ? 'h-44 w-44'
                        : qrDraft.displaySize === 'SM'
                          ? 'h-28 w-28'
                          : 'h-36 w-36'
                    }`}
                  />
                ) : (
                  <div className="flex h-36 w-36 items-center justify-center text-xs font-bold text-slate-800">
                    Generando QR...
                  </div>
                )}
              </div>
              {qrDraft.showJoinCode && (
                <div className="mt-2 font-mono-num text-xs font-black tracking-widest text-amber-400">
                  CÓDIGO: {activeCode}
                </div>
              )}
              {qrPreview?.joinUrl && (
                <div
                  data-testid="admin-qr-resolved-url"
                  className="mt-1 max-w-full break-all font-mono-num text-[10px] text-cyan-300"
                >
                  {qrPreview.joinUrl}
                </div>
              )}

              <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
                {qrPreview?.joinUrl && (
                  <a
                    href={qrPreview.joinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="admin-qr-open-target"
                    className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-2.5 py-1 text-[10px] font-bold text-emerald-200 no-underline hover:bg-emerald-900/60"
                  >
                    ↗ Probar Enlace QR
                  </a>
                )}
                {qrPreview?.joinUrl && (
                  <button
                    type="button"
                    data-testid="admin-qr-copy-url"
                    onClick={() => copyToClipboard('qr_url', qrPreview.joinUrl, 'Destino QR')}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-slate-200 hover:border-cyan-400"
                  >
                    {copiedKey === 'qr_url' ? '✓ Copiado' : '📋 Copiar Enlace'}
                  </button>
                )}
                <button
                  type="button"
                  data-testid="admin-qr-download-png"
                  onClick={handleDownloadQrPng}
                  className="rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-2.5 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-900/60"
                >
                  ⬇ Descargar PNG HD
                </button>
              </div>
            </div>

            <form onSubmit={(e) => handleSaveQr(e, false)} className="mt-3 space-y-2.5 text-xs">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-slate-300 font-semibold">
                    Dominio Base (opcional)
                  </label>
                  <div className="flex gap-1">
                    {currentOriginBase && (
                      <button
                        type="button"
                        onClick={() => {
                          setQrDraft((d) => ({ ...d, customBaseUrl: currentOriginBase }));
                          setQrFeedback(null);
                        }}
                        className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300 hover:bg-slate-700"
                      >
                        Usar este dominio
                      </button>
                    )}
                    {qrDraft.customBaseUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setQrDraft((d) => ({ ...d, customBaseUrl: '' }));
                          setQrFeedback(null);
                        }}
                        className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-300 hover:bg-slate-700"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                </div>
                <input
                  data-testid="admin-qr-base-url-input"
                  type="text"
                  value={qrDraft.customBaseUrl}
                  onChange={(e) => {
                    setQrDraft((d) => ({ ...d, customBaseUrl: e.target.value }));
                    setQrFeedback(null);
                  }}
                  placeholder={`Auto (${qrPreview?.autoBaseUrl || currentOriginBase || 'https://meritum.meritumtalks.com'})`}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono-num text-[11px] text-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-slate-300 font-semibold">
                    URL Completa Personalizada (opcional)
                  </label>
                  {qrDraft.customFullUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setQrDraft((d) => ({ ...d, customFullUrl: '' }));
                        setQrFeedback(null);
                      }}
                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-300 hover:bg-slate-700"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
                <input
                  data-testid="admin-qr-full-url-input"
                  type="text"
                  value={qrDraft.customFullUrl}
                  onChange={(e) => {
                    setQrDraft((d) => ({ ...d, customFullUrl: e.target.value }));
                    setQrFeedback(null);
                  }}
                  placeholder="Vacío = usa {Dominio Base}/play?join=SALA"
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono-num text-[11px] text-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-2">
                <div>
                  <label className="text-slate-400">Título sobre el QR (/display)</label>
                  <input
                    data-testid="admin-qr-title-input"
                    type="text"
                    value={qrDraft.title}
                    onChange={(e) => {
                      setQrDraft((d) => ({ ...d, title: e.target.value }));
                      setQrFeedback(null);
                    }}
                    maxLength={120}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400">Subtítulo / Instrucciones</label>
                  <input
                    data-testid="admin-qr-subtitle-input"
                    type="text"
                    value={qrDraft.subtitle}
                    onChange={(e) => {
                      setQrDraft((d) => ({ ...d, subtitle: e.target.value }));
                      setQrFeedback(null);
                    }}
                    maxLength={240}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-slate-400">Tamaño Pantalla</label>
                  <select
                    data-testid="admin-qr-size-select"
                    value={qrDraft.displaySize}
                    onChange={(e) => {
                      setQrDraft((d) => ({
                        ...d,
                        displaySize: e.target.value as QrDisplaySize,
                      }));
                      setQrFeedback(null);
                    }}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                  >
                    <option value="SM">Pequeño</option>
                    <option value="MD">Normal</option>
                    <option value="LG">Grande (Auditorio)</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400">Corrección</label>
                  <select
                    data-testid="admin-qr-ec-select"
                    value={qrDraft.errorCorrectionLevel}
                    onChange={(e) => {
                      setQrDraft((d) => ({
                        ...d,
                        errorCorrectionLevel: e.target.value as QrErrorCorrectionLevel,
                      }));
                      setQrFeedback(null);
                    }}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                  >
                    <option value="L">L (7%)</option>
                    <option value="M">M (15%)</option>
                    <option value="Q">Q (25%)</option>
                    <option value="H">H (30%)</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400">Margen (1–6)</label>
                  <input
                    data-testid="admin-qr-margin-input"
                    type="number"
                    min={1}
                    max={6}
                    value={qrDraft.margin}
                    onChange={(e) => {
                      const val = Math.min(6, Math.max(1, Math.round(Number(e.target.value) || 2)));
                      setQrDraft((d) => ({ ...d, margin: val }));
                      setQrFeedback(null);
                    }}
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                  />
                </div>
              </div>

              {/* Colors & High-Contrast Presets */}
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span>Color QR</span>
                    <span className="flex items-center gap-1.5">
                      <input
                        data-testid="admin-qr-dark-color"
                        type="color"
                        value={qrDraft.darkColor}
                        onChange={(e) => {
                          setQrDraft((d) => ({ ...d, darkColor: e.target.value.toUpperCase() }));
                          setQrFeedback(null);
                        }}
                        className="h-6 w-8 cursor-pointer rounded border border-slate-700 bg-transparent"
                      />
                      <span className="font-mono-num text-[10px] text-slate-400">
                        {qrDraft.darkColor}
                      </span>
                    </span>
                  </label>
                  <label className="flex items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span>Fondo QR</span>
                    <span className="flex items-center gap-1.5">
                      <input
                        data-testid="admin-qr-light-color"
                        type="color"
                        value={qrDraft.lightColor}
                        onChange={(e) => {
                          setQrDraft((d) => ({ ...d, lightColor: e.target.value.toUpperCase() }));
                          setQrFeedback(null);
                        }}
                        className="h-6 w-8 cursor-pointer rounded border border-slate-700 bg-transparent"
                      />
                      <span className="font-mono-num text-[10px] text-slate-400">
                        {qrDraft.lightColor}
                      </span>
                    </span>
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-slate-400">Estilos:</span>
                  {QR_COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setQrDraft((d) => ({
                          ...d,
                          darkColor: preset.darkColor,
                          lightColor: preset.lightColor,
                        }));
                        setQrFeedback(null);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:border-cyan-400"
                    >
                      <span
                        style={{
                          backgroundColor: preset.darkColor,
                          borderColor: preset.lightColor,
                        }}
                        className="h-2.5 w-2.5 rounded-full border-2"
                      />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Visibility Toggles */}
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-slate-300">
                <label className="flex items-center gap-1.5">
                  <input
                    data-testid="admin-qr-show-code-checkbox"
                    type="checkbox"
                    checked={qrDraft.showJoinCode}
                    onChange={(e) => {
                      setQrDraft((d) => ({ ...d, showJoinCode: e.target.checked }));
                      setQrFeedback(null);
                    }}
                  />
                  Mostrar código de sala
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    data-testid="admin-qr-show-url-checkbox"
                    type="checkbox"
                    checked={qrDraft.showUrlText}
                    onChange={(e) => {
                      setQrDraft((d) => ({ ...d, showUrlText: e.target.checked }));
                      setQrFeedback(null);
                    }}
                  />
                  Mostrar URL debajo del QR
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="submit"
                  data-testid="admin-save-qr-btn"
                  disabled={qrSaving || !connected}
                  className="btn-primary text-xs font-black"
                >
                  {qrSaving ? 'Guardando...' : '💾 Guardar QR'}
                </button>
                <button
                  type="button"
                  data-testid="admin-save-and-project-qr-btn"
                  disabled={qrSaving || !connected}
                  onClick={() => handleSaveQr(undefined, true)}
                  className="btn-success text-xs font-black"
                >
                  📱 Proyectar QR
                </button>
              </div>

              <button
                type="button"
                data-testid="admin-reset-qr-btn"
                disabled={qrSaving || !connected}
                onClick={handleResetQr}
                className="btn-secondary w-full text-[11px]"
              >
                ↺ Restaurar QR por Defecto
              </button>

              {qrFeedback && (
                <div
                  data-testid="admin-qr-feedback"
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold ${
                    qrFeedback.ok
                      ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
                      : 'border-rose-500/50 bg-rose-950/50 text-rose-300'
                  }`}
                >
                  {qrFeedback.text}
                </div>
              )}
            </form>
          </section>

          {/* Guided Demo Rehearsal Controls */}
          <section className="glass-card border border-amber-500/30 p-5">
            <h2 className="font-display text-sm font-extrabold uppercase text-amber-400">
              3. Ensayo Guiado (Modo Demo Aislado)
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
              4. Control de Pantalla Gigante (/display)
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
              5. Parámetros de Reglas (v{sessionView.rules.version})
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

              <label className="mt-2 flex items-center gap-2 text-xs text-fuchsia-200">
                <input
                  data-testid="admin-allow-hack-checkbox"
                  type="checkbox"
                  checked={allowServerHackingInput}
                  onChange={(e) => {
                    setAllowServerHackingInput(e.target.checked);
                    setRulesFeedback(null);
                  }}
                />
                👾 Habilitar hackeo de servidores rivales con código de 4 caracteres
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
              6. Equipos, Capitanes y Patrimonio ({COMPANY_IDS.length} Equipos)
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
              7. Asientos Compensatorios e Inyección Auditada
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
