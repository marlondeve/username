import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  COMPANIES,
  COMPANY_IDS,
  QrConfig,
  formatGameCountdown,
  formatMC,
  normalizeQrConfig,
} from '@meritum/protocol';
import { useGameSocket } from '../useGameSocket.js';
import { Board3DScene } from '../components/Board3DScene.js';
import { Board2D } from '../components/Board2D.js';
import { CompanyLogo } from '../components/CompanyLogo.js';
import { soundFX } from '../sound.js';
import { APP_BASE_PATH, withBase } from '../basePath.js';

interface QrPayload {
  ok: boolean;
  joinCode: string;
  joinUrl: string;
  baseUrl?: string;
  autoBaseUrl?: string;
  lanIp: string;
  qrConfig?: QrConfig;
  qrDataUrl: string;
}

export const DisplayPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialSession = searchParams.get('session') || undefined;

  const { sessionView, connected, remainingSeconds, gameRemainingSeconds, switchSession } =
    useGameSocket({
    role: 'DISPLAY',
    tokenKey: 'meritum_display_token',
    defaultSessionId: initialSession,
  });

  const [qrInfo, setQrInfo] = useState<QrPayload | null>(null);
  const [localFallback2D, setLocalFallback2D] = useState(false);
  const [localMuted, setLocalMuted] = useState(false);

  const isMuted = localMuted || Boolean(sessionView?.display.muted);

  useEffect(() => {
    if (!sessionView) return;
    if (sessionView.phase === 'ROLL') {
      soundFX.playRoundStart(isMuted);
    } else if (sessionView.phase === 'MOVE_SETTLE') {
      soundFX.playDiceReveal(isMuted);
    } else if (sessionView.phase === 'FINISHED') {
      soundFX.playPodiumFanfare(isMuted);
    }
  }, [sessionView?.phase, sessionView?.currentRoundId, isMuted]);

  useEffect(() => {
    if (initialSession) {
      switchSession(initialSession);
    }
  }, [initialSession, switchSession]);

  const qrConfig = normalizeQrConfig(sessionView?.display.qr);
  const qrFetchKey = `${sessionView?.id || ''}|${sessionView?.joinCode || 'MERITUM'}|${qrConfig.customBaseUrl}|${qrConfig.customFullUrl}|${qrConfig.darkColor}|${qrConfig.lightColor}|${qrConfig.errorCorrectionLevel}|${qrConfig.margin}`;

  useEffect(() => {
    let cancelled = false;
    const code = sessionView?.joinCode || 'MERITUM';
    const sessionParam = sessionView?.id ? `&sessionId=${encodeURIComponent(sessionView.id)}` : '';
    fetch(
      withBase(
        `/api/qr?joinCode=${encodeURIComponent(code)}${sessionParam}&basePath=${encodeURIComponent(APP_BASE_PATH)}`
      )
    )
      .then((r) => r.json())
      .then((data: QrPayload) => {
        if (!cancelled && data.ok) setQrInfo(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [qrFetchKey]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => { });
    } else {
      document.exitFullscreen?.().catch(() => { });
    }
  };

  if (!sessionView) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-950 text-white">
        <div className="text-center">
          <div className="font-display text-2xl font-black text-cyan-400">
            MERITUM MARKET CONQUERORS
          </div>
          <div className="mt-2 text-sm text-slate-400">
            Sincronizando pantalla de evento...
          </div>
        </div>
      </div>
    );
  }

  const mode = sessionView.display.mode;
  const maxNetWorth = Math.max(
    100000,
    ...sessionView.ranking.map((r) => Math.max(0, r.netWorthCents))
  );

  const topThree = sessionView.ranking.slice(0, 3);
  const restRanking = sessionView.ranking.slice(3);

  return (
    <div
      data-testid="display-screen"
      className="flex h-screen w-screen flex-col overflow-hidden bg-[#040814] text-slate-100 select-none"
    >
      {/* Top Broadcast HUD Bar */}
      <header className="flex items-center justify-between border-b border-slate-800/80 bg-slate-950/90 px-5 py-2.5 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="font-display text-base font-black tracking-wider text-cyan-400">
            MERITUM MARKET CONQUERORS
          </div>
          {sessionView.isDemo && (
            <span
              data-testid="demo-mode-badge"
              className="rounded-full bg-amber-500/20 border border-amber-400/60 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-300"
            >
              MODO DEMO AISLADO
            </span>
          )}
          <span className="rounded bg-slate-800/90 px-2 py-1 font-mono-num text-xs font-bold text-slate-300">
            SALA: <strong className="text-white">{sessionView.joinCode}</strong>
          </span>
        </div>

        {/* Center Phase & Synchronized Authoritative Timer */}
        <div className="flex items-center gap-4">
          <div className="text-center">
            <span className="text-[10px] uppercase tracking-wider text-slate-400">
              Ronda Actual
            </span>
            <div
              data-testid="display-round"
              className="font-mono-num text-lg font-black text-white"
            >
              {sessionView.currentRoundId} / {sessionView.rules.maxRounds}
            </div>
          </div>

          <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/40 px-3.5 py-1 text-center">
            <div className="text-[9px] font-bold uppercase tracking-widest text-cyan-300">
              Fase del Motor
            </div>
            <div
              data-testid="display-phase"
              className="font-display text-sm font-extrabold text-white"
            >
              {sessionView.paused ? `⏸ PAUSA (${sessionView.phase})` : sessionView.phase}
            </div>
          </div>

          <div className="min-w-[82px] rounded-lg border border-amber-500/40 bg-slate-900/90 px-3 py-1 text-center">
            <div className="text-[9px] font-bold uppercase text-amber-300">
              Reloj
            </div>
            <div
              data-testid="display-timer"
              className="font-mono-num text-xl font-black text-amber-400"
            >
              {remainingSeconds !== null
                ? `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')}`
                : '—'}
            </div>
          </div>

          <div
            className="min-w-[108px] rounded-lg border border-emerald-500/55 bg-emerald-950/35 px-3 py-1 text-center shadow-sm shadow-emerald-950/50"
            title="Contador regresivo global de 1 hora y 30 minutos (se activa al iniciar la partida)"
          >
            <div className="text-[9px] font-bold uppercase text-emerald-300">
              Tiempo Total
            </div>
            <div
              data-testid="display-game-timer"
              className="font-mono-num text-xl font-black text-emerald-400"
            >
              {formatGameCountdown(gameRemainingSeconds)}
            </div>
          </div>
        </div>

        {/* Right Status & 12-Company Roll Readiness Grid */}
        <div className="flex items-center gap-2.5">
          <div className="grid grid-cols-6 gap-1">
            {COMPANY_IDS.map((cid) => {
              const rolled =
                sessionView.currentRound?.rolledCompanies.includes(cid) ?? false;
              const comp = COMPANIES[cid];
              return (
                <div
                  key={cid}
                  style={{
                    borderColor: rolled ? comp.color : 'rgba(148,163,184,0.22)',
                    backgroundColor: rolled ? `${comp.color}28` : 'rgba(15,23,42,0.85)',
                  }}
                  className="flex items-center gap-1 rounded border px-1 py-0.5 text-[9px] font-extrabold"
                  title={`${comp.name}: ${rolled ? 'Dados lanzados' : 'Pendiente de tirar'}`}
                >
                  <CompanyLogo companyId={cid} size="xs" />
                  <span>{rolled ? '✓' : '⏳'}</span>
                </div>
              );
            })}
          </div>

          <button
            data-testid="display-mute-toggle"
            onClick={() => setLocalMuted((m) => !m)}
            className="btn-secondary text-xs py-1 px-2"
            title="Activar / Silenciar efectos de sonido"
          >
            {isMuted ? '🔇' : '🔊'}
          </button>

          <button
            data-testid="display-fallback-2d-toggle"
            onClick={() => setLocalFallback2D((v) => !v)}
            className="btn-secondary text-xs py-1 px-2"
            title="Alternar vista 3D / 2D de contingencia"
          >
            {localFallback2D || sessionView.display.fallback2D ? '2D' : '3D'}
          </button>

          <button
            onClick={toggleFullscreen}
            className="btn-secondary text-xs py-1 px-2"
            title="Pantalla completa"
          >
            ⛶
          </button>

          <span
            className={`h-2.5 w-2.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-red-500'
              }`}
            title={connected ? 'Conectado en tiempo real' : 'Reconectando...'}
          />
        </div>
      </header>

      {/* Main Dynamic Scene Body */}
      <main className="relative flex-1 overflow-hidden">
        {/* SCENE 1: INTRO (12 Corporate Logos Showcase) */}
        {mode === 'INTRO' && (
          <div
            data-testid="scene-intro"
            className="flex h-full w-full flex-col items-center justify-center p-8 text-center"
          >
            <div className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-5 py-1 text-xs font-bold uppercase tracking-widest text-cyan-300">
              Estrategia Financiera Corporativa en Tiempo Real
            </div>
            <h1 className="font-display mt-3 text-4xl font-black tracking-wider text-white drop-shadow-lg">
              MERITUM MARKET CONQUERORS
            </h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-300">
              Doce corporaciones tecnológicas líderes compiten simultáneamente activando productos,
              desplegando infraestructura de servidores y negociando derechos económicos del 25%
              en Meritum Coins (MC).
            </p>

            <div className="mt-6 grid grid-cols-4 gap-4 w-full max-w-6xl">
              {COMPANY_IDS.map((cid) => {
                const c = COMPANIES[cid];
                return (
                  <div
                    key={cid}
                    style={{ borderColor: c.color }}
                    className="glass-card flex items-center gap-3.5 border-l-4 p-4 text-left"
                  >
                    <CompanyLogo companyId={cid} size="lg" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          style={{ backgroundColor: c.color, color: '#020617' }}
                          className="rounded px-1.5 py-0.5 font-display text-[10px] font-black"
                        >
                          {c.badge}
                        </span>
                        <span className="text-[10px] text-slate-400">{c.shapeLabel}</span>
                      </div>
                      <div className="mt-1 text-lg font-extrabold text-white truncate">
                        {c.name}
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-400">
                        Capital: {formatMC(sessionView.rules.initialTeamCapitalCents)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SCENE 2: LOBBY & QR (12 Corporate Team Rosters) */}
        {mode === 'LOBBY_QR' && (
          <div
            data-testid="scene-lobby-qr"
            className="grid h-full w-full grid-cols-12 gap-6 p-6 items-center"
          >
            {/* Left 4 cols: High-Contrast Configurable QR Code */}
            <div className="col-span-4 flex flex-col items-center justify-center rounded-2xl border border-cyan-500/30 bg-slate-900/80 p-6 text-center shadow-2xl">
              <div
                data-testid="display-qr-title"
                className="font-display text-base font-extrabold text-cyan-400"
              >
                {qrConfig.title}
              </div>
              {qrConfig.subtitle && (
                <p
                  data-testid="display-qr-subtitle"
                  className="mt-1 text-xs text-slate-300"
                >
                  {qrConfig.subtitle}
                </p>
              )}

              <div
                style={{ backgroundColor: qrConfig.lightColor }}
                className="mt-4 rounded-2xl p-3.5 shadow-xl"
              >
                {qrInfo?.qrDataUrl ? (
                  <img
                    data-testid="display-qr-image"
                    src={qrInfo.qrDataUrl}
                    alt={`QR Join ${sessionView.joinCode}`}
                    className={
                      qrConfig.displaySize === 'LG'
                        ? 'h-72 w-72'
                        : qrConfig.displaySize === 'SM'
                          ? 'h-44 w-44'
                          : 'h-56 w-56'
                    }
                  />
                ) : (
                  <div className="flex h-56 w-56 items-center justify-center text-slate-900 font-bold">
                    Generando QR...
                  </div>
                )}
              </div>

              {qrConfig.showJoinCode && (
                <div className="mt-4 font-mono-num text-2xl font-black tracking-widest text-amber-400">
                  CÓDIGO: {sessionView.joinCode}
                </div>
              )}
              {qrConfig.showUrlText && qrInfo?.joinUrl && (
                <div
                  data-testid="display-qr-url"
                  className="mt-1 break-all font-mono-num text-xs text-cyan-300"
                >
                  {qrInfo.joinUrl}
                </div>
              )}
              <div className="mt-3 text-[11px] text-slate-400 font-mono-num">
                {sessionView.participants.length} participantes conectados en {COMPANY_IDS.length} corporaciones
              </div>
            </div>

            {/* Right 8 cols: 12 Corporate Team Rosters (3x4 Grid) */}
            <div className="col-span-8 grid grid-cols-3 gap-3 h-full content-center">
              {COMPANY_IDS.map((cid) => {
                const c = COMPANIES[cid];
                const members = sessionView.participants.filter(
                  (p) => p.companyId === cid
                );
                return (
                  <div
                    key={cid}
                    data-testid={`lobby-roster-${cid}`}
                    style={{ borderColor: c.color }}
                    className="glass-card border-l-4 p-3 flex flex-col justify-between min-h-[126px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <CompanyLogo companyId={cid} size="md" />
                        <div className="min-w-0">
                          <h3 className="text-sm font-black text-white truncate">
                            {c.name}
                          </h3>
                          <span
                            style={{ color: c.color }}
                            className="text-[9px] font-extrabold uppercase"
                          >
                            {c.badge} • {c.shapeLabel}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 font-mono-num text-[10px] font-bold text-slate-200">
                        {members.length === 0
                          ? 'Libre'
                          : members.length === 1
                            ? '★ 1'
                            : `★ 1 · +${members.length - 1} 👁`}
                      </span>
                    </div>

                    <div className="mt-2 space-y-1">
                      {members.length === 0 ? (
                        <div className="text-[10px] italic text-slate-500">
                          Esperando operador (1.º en entrar)...
                        </div>
                      ) : (
                        <>
                          {[...members]
                            .sort((a, b) => Number(b.isCaptain) - Number(a.isCaptain))
                            .slice(0, 2)
                            .map((m) => (
                              <div
                                key={m.id}
                                className="flex items-center justify-between rounded bg-slate-900/90 px-2 py-0.5 text-[10px]"
                              >
                                <span className="font-semibold text-slate-100 truncate">
                                  {m.name}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  {m.isCaptain ? (
                                    <span className="rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                                      ★ OPER
                                    </span>
                                  ) : (
                                    <span className="rounded bg-sky-500/20 px-1 text-[9px] font-bold text-sky-300">
                                      👁 ESP
                                    </span>
                                  )}
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${m.connected ? 'bg-emerald-400' : 'bg-slate-500'
                                      }`}
                                  />
                                </div>
                              </div>
                            ))}
                          {members.length > 2 && (
                            <div className="text-right font-mono-num text-[9px] font-bold text-sky-300">
                              +{members.length - 2} espectador(es) más
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SCENE 3: 3D BOARD (PRIMARY PROTAGONIST) + COMPACT RIGHT SIDEBAR (16:9 Panoramic Layout) */}
        {(mode === 'BOARD_3D' || mode === 'PAUSE') && (
          <div
            data-testid="scene-board-3d"
            className="flex h-full w-full overflow-hidden"
          >
            {/* Primary Board Stage: Maximized 1:1 Square Board Space */}
            <div className="relative flex-1 min-w-0 h-full flex flex-col border-r border-slate-800/80">
              <div className="relative flex-1 min-h-0 w-full">
                {localFallback2D || sessionView.display.fallback2D ? (
                  <div className="h-full overflow-y-auto p-3">
                    <Board2D view={sessionView} />
                  </div>
                ) : (
                  <Board3DScene view={sessionView} />
                )}

                {/* Director Camera Live Zoom Overlay HUD */}
                {sessionView.display.cameraMode === 'FOLLOW_COMPANY' &&
                  sessionView.display.cameraFocusCompanyId &&
                  !(localFallback2D || sessionView.display.fallback2D) && (() => {
                    const focusCid = sessionView.display.cameraFocusCompanyId;
                    const fc = COMPANIES[focusCid];
                    const fTeam = sessionView.teams[focusCid];
                    const fTile = sessionView.tiles[fTeam.position];
                    const fPeers = COMPANY_IDS.filter(
                      (other) => other !== focusCid && sessionView.teams[other]?.position === fTeam.position
                    );
                    return (
                      <div
                        data-testid="display-camera-focus-hud"
                        style={{ borderColor: fc.color }}
                        className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-3 rounded-2xl border-2 bg-slate-950/92 px-4 py-2 shadow-2xl backdrop-blur-md"
                      >
                        <CompanyLogo companyId={focusCid} size="md" />
                        <div className="leading-tight">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                              🔍 ZOOM EN VIVO
                            </span>
                            <span className="font-display text-sm font-black text-white">
                              {fc.name}
                            </span>
                            <span
                              style={{ backgroundColor: fc.color, color: '#020617' }}
                              className="rounded px-1.5 py-0.5 font-mono-num text-[10px] font-black"
                            >
                              {fc.badge}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-300">
                            Casilla <strong className="text-cyan-300">#{fTeam.position}</strong> —{' '}
                            <strong className="text-white">{fTile?.name}</strong> • Efectivo:{' '}
                            <span className="font-mono-num font-bold text-emerald-400">
                              {formatMC(fTeam.cashCents)}
                            </span>
                            {fPeers.length > 0 && (
                              <span className="ml-2 text-amber-300">
                                (+{fPeers.length} en esta casilla)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
              </div>

              {/* Bottom 12-Company 2D6 Strip (Only in 3D mode until Phase V3 central grouped cards; reserved flex space so it never overlaps tiles) */}
              {sessionView.currentRound?.revealedRolls &&
                !(localFallback2D || sessionView.display.fallback2D) && (
                  <div className="shrink-0 mx-3 mb-2 grid grid-cols-6 gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/92 px-3 py-1.5 backdrop-blur-md">
                    {COMPANY_IDS.map((cid) => {
                      const r = sessionView.currentRound?.revealedRolls?.[cid];
                      const c = COMPANIES[cid];
                      if (!r) return null;
                      const destName = sessionView.tiles[r.toPosition]?.name ?? `#${r.toPosition}`;
                      return (
                        <div key={cid} className="flex items-center gap-1.5 text-[10px] min-w-0">
                          <CompanyLogo companyId={cid} size="xs" />
                          <div className="min-w-0 leading-tight">
                            <div className="flex items-center gap-1">
                              <span style={{ color: c.color }} className="font-black">
                                {c.badge}
                              </span>
                              <span className="font-mono-num font-bold text-white">
                                2D6:{r.die1}+{r.die2}={r.total}
                              </span>
                            </div>
                            <div className="text-[9px] text-slate-400 truncate">
                              → #{r.toPosition} {destName}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

              {/* Pause Overlay Banner if mode === PAUSE or sessionView.paused */}
              {(mode === 'PAUSE' || sessionView.paused) && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm">
                  <div className="glass-panel max-w-lg rounded-2xl p-8 text-center">
                    <div className="font-display text-2xl font-black text-amber-400">
                      ⏸ PARTIDA EN PAUSA
                    </div>
                    <p className="mt-2 text-sm text-slate-300">
                      El reloj y las posiciones están congelados de forma segura en la Ronda{' '}
                      {sessionView.currentRoundId} ({sessionView.phase}).
                    </p>
                    {qrInfo?.qrDataUrl && (
                      <div className="mt-4 flex flex-col items-center">
                        <img
                          src={qrInfo.qrDataUrl}
                          alt="QR Reconnect"
                          style={{ backgroundColor: qrConfig.lightColor }}
                          className="h-36 w-36 rounded-lg p-2"
                        />
                        {qrConfig.showUrlText && (
                          <span className="mt-2 font-mono-num text-xs text-cyan-300">
                            Reconectar: {qrInfo.joinUrl}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Right Sidebar (Outside Perimeter): Live 12-Company Net Worth Ranking & Financial Feed */}
            <div className="w-[430px] shrink-0 flex h-full flex-col justify-between bg-slate-950/92 p-3 overflow-hidden">
              <div className="flex flex-col min-h-0">
                <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-cyan-400">
                    Ranking de Patrimonio (12 Equipos)
                  </h2>
                  <span className="font-mono-num text-[11px] text-amber-300 font-bold">
                    Banca: {formatMC(sessionView.bankCashCents)}
                  </span>
                </div>

                <div className="mt-2 space-y-1.5 overflow-y-auto pr-1">
                  {sessionView.ranking.map((entry) => {
                    const c = COMPANIES[entry.companyId];
                    const widthPct = Math.min(
                      100,
                      Math.max(10, Math.round((entry.netWorthCents / maxNetWorth) * 100))
                    );
                    return (
                      <div
                        key={entry.companyId}
                        data-testid={`display-ranking-${entry.companyId}`}
                        style={{ borderColor: c.color }}
                        className="rounded-lg border-l-4 bg-slate-900/90 px-2.5 py-1.5 shadow"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono-num text-xs font-black text-amber-400 w-5">
                              #{entry.rank}
                            </span>
                            <CompanyLogo companyId={entry.companyId} size="xs" />
                            <span className="font-bold text-white text-xs truncate">
                              {c.shortName}
                            </span>
                            {entry.inDefault && (
                              <span className="rounded bg-red-500/20 px-1 text-[8px] font-extrabold text-red-400">
                                MORA
                              </span>
                            )}
                          </div>
                          <div
                            data-testid={`display-networth-${entry.companyId}`}
                            className="font-mono-num text-xs font-black text-white shrink-0"
                          >
                            {formatMC(entry.netWorthCents)}
                          </div>
                        </div>

                        {/* Smooth Bar */}
                        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            style={{
                              width: `${widthPct}%`,
                              backgroundColor: c.color,
                            }}
                            className="h-full transition-all duration-500"
                          />
                        </div>

                        {/* Compact Financial KPI breakdown */}
                        <div className="mt-1 flex items-center justify-between text-[9px] text-slate-400 font-mono-num">
                          <span>
                            Ef:<strong className="text-slate-200">{formatMC(entry.cashCents, false)}</strong>
                          </span>
                          <span>
                            Blq:<strong className="text-cyan-300">{entry.shareBlocksCount}</strong>
                          </span>
                          <span>
                            Srv:<strong className="text-emerald-300">{entry.ownServersCount}</strong>
                          </span>
                          <span>
                            Deuda:<strong className="text-rose-300">{formatMC(entry.pendingDebtsAndLoansCents, false)}</strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Live Feed of events & settlements */}
              <div className="mt-2.5 h-36 shrink-0 flex flex-col border-t border-slate-800 pt-2">
                <div className="font-display text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Registro Financiero en Vivo
                </div>
                <div className="mt-1.5 flex-1 space-y-1 overflow-y-auto pr-1 text-[11px]">
                  {sessionView.recentEvents
                    .slice()
                    .reverse()
                    .slice(0, 8)
                    .map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded border border-slate-800/80 bg-slate-900/75 px-2 py-1"
                      >
                        <div className="font-bold text-slate-200 truncate">{ev.title}</div>
                        <div className="text-[10px] text-slate-400 truncate">{ev.detail}</div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SCENE 4: FULL RANKING (All 12 Corporations) */}
        {mode === 'RANKING' && (
          <div
            data-testid="scene-ranking"
            className="flex h-full w-full flex-col justify-center p-6"
          >
            <h2 className="font-display text-center text-2xl font-black text-cyan-400">
              VALORACIÓN PATRIMONIAL — RONDA {sessionView.currentRoundId}
            </h2>
            <p className="mt-0.5 text-center text-xs text-slate-400">
              Patrimonio = Efectivo + Valor Contable Derechos 25% e Infraestructura + Cuentas por
              Cobrar − Deudas y Préstamos
            </p>

            <div className="mx-auto mt-4 w-full max-w-6xl overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-900/90 shadow-2xl">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/90 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Puesto</th>
                    <th className="px-4 py-2.5">Corporación</th>
                    <th className="px-4 py-2.5 text-right">Efectivo</th>
                    <th className="px-4 py-2.5 text-right">Derechos 25% + Serv.</th>
                    <th className="px-4 py-2.5 text-right">Por Cobrar</th>
                    <th className="px-4 py-2.5 text-right">Deuda / Mora</th>
                    <th className="px-4 py-2.5 text-right">Renta Neta Acum.</th>
                    <th className="px-4 py-2.5 text-right">Patrimonio Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono-num">
                  {sessionView.ranking.map((r) => {
                    const c = COMPANIES[r.companyId];
                    return (
                      <tr key={r.companyId} className="hover:bg-slate-800/40">
                        <td className="px-4 py-2 text-sm font-black text-amber-400">
                          #{r.rank} {r.tied ? '(Empate)' : ''}
                        </td>
                        <td className="px-4 py-2 font-sans font-bold text-white">
                          <div className="flex items-center gap-2">
                            <CompanyLogo companyId={r.companyId} size="sm" />
                            <span>{c.name}</span>
                            <span
                              style={{ backgroundColor: c.color, color: '#020617' }}
                              className="rounded px-1.5 py-0.5 text-[10px] font-black"
                            >
                              {c.badge}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-2 text-right text-slate-200">
                          {formatMC(r.cashCents)}
                        </td>
                        <td className="px-4 py-2 text-right text-cyan-300">
                          {formatMC(r.productRightsBookValueCents)} ({r.shareBlocksCount} blq /{' '}
                          {r.ownServersCount} srv)
                        </td>
                        <td className="px-4 py-2 text-right text-emerald-300">
                          {formatMC(r.recoverableReceivablesCents)}
                        </td>
                        <td className="px-4 py-2 text-right text-rose-400">
                          {formatMC(r.pendingDebtsAndLoansCents)}
                        </td>
                        <td className="px-4 py-2 text-right text-slate-300">
                          {formatMC(r.cumulativeNetRentCents)}
                        </td>
                        <td className="px-4 py-2 text-right text-sm font-black text-white">
                          {formatMC(r.netWorthCents)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SCENE 5: ANNOUNCEMENT */}
        {mode === 'ANNOUNCEMENT' && (
          <div
            data-testid="scene-announcement"
            className="flex h-full w-full flex-col items-center justify-center p-12 text-center"
          >
            <div className="glass-panel max-w-3xl rounded-3xl border-2 border-amber-400/50 p-12">
              <div className="text-xs font-extrabold uppercase tracking-widest text-amber-400">
                COMUNICADO OFICIAL DEL MERCADO
              </div>
              <h2 className="font-display mt-4 text-4xl font-black text-white">
                {sessionView.display.announcementTitle}
              </h2>
              <p className="mt-4 text-xl text-slate-200">
                {sessionView.display.announcementBody}
              </p>
            </div>
          </div>
        )}

        {/* SCENE 6: PODIUM (Top 3 Championship Podium + Complete 4th-12th Official Classification) */}
        {mode === 'PODIUM' && (
          <div
            data-testid="scene-podium"
            className="flex h-full w-full flex-col items-center justify-between px-8 py-5"
          >
            <div className="text-center">
              <div className="text-xs font-extrabold uppercase tracking-widest text-amber-400">
                RESULTADO OFICIAL CONGELADO • RONDA {sessionView.currentRoundId}
              </div>
              <h1 className="font-display mt-1 text-3xl font-black text-white">
                PODIO FINAL — MERITUM MARKET CONQUERORS
              </h1>
            </div>

            {/* Top 3 Grand Podium Pillars */}
            <div className="grid w-full max-w-5xl grid-cols-3 gap-6 items-end my-2">
              {topThree.map((entry, idx) => {
                const c = COMPANIES[entry.companyId];
                const heights = ['min-h-[268px]', 'min-h-[244px]', 'min-h-[228px]'];
                const medals = ['🏆 1° CAMPEÓN', '🥈 2° PUESTO', '🥉 3° PUESTO'];
                return (
                  <div
                    key={entry.companyId}
                    data-testid={`podium-place-${idx + 1}`}
                    style={{ borderColor: c.color }}
                    className={`glass-card flex flex-col justify-between border-t-4 p-5 ${heights[idx]}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="font-display text-sm font-black text-amber-400">
                          {medals[idx]}
                        </span>
                        <div className="mt-1 text-2xl font-black text-white">
                          {c.name}
                        </div>
                        <span
                          style={{ backgroundColor: c.color, color: '#020617' }}
                          className="mt-1 inline-block rounded px-2 py-0.5 text-[10px] font-black"
                        >
                          {c.badge}
                        </span>
                      </div>
                      <CompanyLogo companyId={entry.companyId} size="xl" />
                    </div>

                    <div>
                      <div className="text-xs text-slate-400">Patrimonio Final</div>
                      <div className="font-mono-num text-2xl font-black text-emerald-400">
                        {formatMC(entry.netWorthCents)}
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1 border-t border-slate-800 pt-2 font-mono-num text-[11px] text-slate-300">
                        <div>Efec: {formatMC(entry.cashCents, false)}</div>
                        <div>Bloques: {entry.shareBlocksCount}</div>
                        <div>Servidores: {entry.ownServersCount}</div>
                        <div>Renta Neta: {formatMC(entry.cumulativeNetRentCents, false)}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 4th to 12th Complete Official Classification Grid */}
            <div className="grid w-full max-w-6xl grid-cols-3 gap-2.5">
              {restRanking.map((entry, i) => {
                const place = i + 4;
                const c = COMPANIES[entry.companyId];
                return (
                  <div
                    key={entry.companyId}
                    data-testid={`podium-place-${place}`}
                    style={{ borderColor: c.color }}
                    className="glass-card flex items-center justify-between border-l-4 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono-num text-sm font-black text-amber-400 w-7">
                        #{entry.rank}
                      </span>
                      <CompanyLogo companyId={entry.companyId} size="sm" />
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-white truncate">
                          {c.name}
                        </div>
                        <div className="font-mono-num text-[10px] text-slate-400">
                          Efec {formatMC(entry.cashCents, false)} • Blq {entry.shareBlocksCount} • Srv{' '}
                          {entry.ownServersCount}
                        </div>
                      </div>
                    </div>
                    <div className="font-mono-num text-sm font-black text-emerald-300 shrink-0">
                      {formatMC(entry.netWorthCents)}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="text-[11px] text-slate-400">
              Simulación educativa Meritum Market Conquerors • Los importes en Meritum Coins (MC)
              no constituyen instrumentos financieros reales.
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
