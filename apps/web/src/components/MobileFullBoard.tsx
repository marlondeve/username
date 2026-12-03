import React, { useEffect, useRef, useState } from 'react';
import {
  BoardTile,
  COMPANIES,
  COMPANY_IDS,
  CompanyId,
  PublicSessionView,
  getBoardLayoutMetrics,
} from '@meritum/protocol';
import { withBase } from '../basePath.js';
import { useI18n } from '../i18n.js';
import { getTileGridCoords } from './Board2D.js';
import { CompanyLogo } from './CompanyLogo.js';
import { deriveProductTileVisualState } from './tileTextures.js';

export interface MobileFullBoardProps {
  view: PublicSessionView;
  myCompanyId: CompanyId;
  initialTileIndex?: number;
  onClose: () => void;
  onSelectActiveProduct?: (tileIndex: number) => void;
}

/**
 * Zero-scroll 1:1 full-table view engineered specifically for mobile viewports (/play).
 * Fits all 52 tiles (or 28 in legacy mode) cleanly inside 100dvh with zero horizontal
 * or vertical scroll, an interactive live center tile inspector, and a 12-company radar.
 */
export const MobileFullBoard: React.FC<MobileFullBoardProps> = ({
  view,
  myCompanyId,
  initialTileIndex,
  onClose,
  onSelectActiveProduct,
}) => {
  const { tr, tPhaseShort, tTileName, tMc } = useI18n();
  const tileCount = view.tiles.length;
  const { gridSize } = getBoardLayoutMetrics(tileCount);
  const myPos = view.teams[myCompanyId]?.position ?? 0;

  const [selectedTileIdx, setSelectedTileIdx] = useState<number>(
    initialTileIndex !== undefined && initialTileIndex >= 0 && initialTileIndex < tileCount
      ? initialTileIndex
      : myPos
  );

  // Measure available stage box so the 1:1 square board ALWAYS fits with 0px overflow
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [boardSidePx, setBoardSidePx] = useState<number>(340);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const side = Math.floor(Math.min(rect.width, rect.height));
      if (side > 180) {
        setBoardSidePx(side);
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  // Precompute tokens grouped by tile index
  const tokensByTile = new Map<number, CompanyId[]>();
  for (const cid of COMPANY_IDS) {
    const pos = view.teams[cid]?.position ?? 0;
    const list = tokensByTile.get(pos) ?? [];
    list.push(cid);
    tokensByTile.set(pos, list);
  }

  const selectedTile = view.tiles[selectedTileIdx] ?? view.tiles[0];
  const selectedProd = view.products[selectedTile.index];
  const selectedSnapProd = view.currentRound?.snapshot.products[selectedTile.index];
  const selectedCompany = selectedTile.companyId ? COMPANIES[selectedTile.companyId] : null;
  const selectedPState = deriveProductTileVisualState(
    selectedTile,
    selectedProd,
    selectedSnapProd,
    view.currentRoundId,
    view.rules.maxServersPerProduct,
    view.tiles
  );
  const selectedTeamsHere = [...(tokensByTile.get(selectedTile.index) ?? [])].sort((a, b) =>
    a === myCompanyId ? -1 : b === myCompanyId ? 1 : 0
  );

  const renderPerimeterTile = (tile: BoardTile) => {
    const { row, col } = getTileGridCoords(tile.index, tileCount);
    const prod = view.products[tile.index];
    const snapProd = view.currentRound?.snapshot.products[tile.index];
    const company = tile.companyId ? COMPANIES[tile.companyId] : null;
    const isCorner = tile.type !== 'PRODUCT';
    const isSelected = selectedTileIdx === tile.index;
    const teamsHere = tokensByTile.get(tile.index) ?? [];
    const hasMyToken = teamsHere.includes(myCompanyId);

    const pState = deriveProductTileVisualState(
      tile,
      prod,
      snapProd,
      view.currentRoundId,
      view.rules.maxServersPerProduct
    );
    const isActiveNow = Boolean(pState?.isActiveNow);
    const isPendingAct = Boolean(pState?.isPendingActivation);

    if (isCorner) {
      const accent =
        tile.type === 'START'
          ? '#38bdf8'
          : tile.type === 'FISCAL_AUDIT'
            ? '#ef4444'
            : tile.type === 'CAPITAL_MARKET'
              ? '#f59e0b'
              : '#a855f7';
      const shortLabel =
        tile.type === 'START'
          ? tr('INI', 'GO')
          : tile.type === 'FISCAL_AUDIT'
            ? tr('GOB', 'GOV')
            : tile.type === 'CAPITAL_MARKET'
              ? tr('BNC', 'BANK')
              : 'MKT';

      return (
        <button
          key={tile.index}
          type="button"
          data-testid={`mobile-full-tile-${tile.index}`}
          onClick={() => setSelectedTileIdx(tile.index)}
          style={{
            gridRow: row,
            gridColumn: col,
            borderColor: hasMyToken ? '#facc15' : accent,
            background: 'linear-gradient(155deg, #102446 0%, #071226 100%)',
          }}
          className={`relative flex h-full w-full flex-col items-center justify-center rounded-[4px] border p-0 overflow-hidden transition-transform ${
            isSelected ? 'z-30 scale-[1.15] ring-2 ring-cyan-300' : hasMyToken ? 'z-20 ring-2 ring-amber-400' : ''
          }`}
          title={`#${tile.index} ${tTileName(tile)}`}
        >
          <span
            style={{ color: accent }}
            className="font-display text-[7px] font-black leading-none tracking-tight"
          >
            {shortLabel}
          </span>
          {teamsHere.length > 0 && (
            <div className="mt-[2px] flex flex-wrap items-center justify-center gap-[1px] px-[1px]">
              {teamsHere.slice(0, 4).map((cid) => (
                <span
                  key={cid}
                  style={{ backgroundColor: COMPANIES[cid].color }}
                  className={`block rounded-full ${
                    cid === myCompanyId
                      ? 'h-[6px] w-[6px] ring-1 ring-amber-300'
                      : 'h-[4px] w-[4px] ring-[0.5px] ring-slate-950'
                  }`}
                />
              ))}
              {teamsHere.length > 4 && (
                <span className="font-mono-num text-[5px] font-black text-amber-300 leading-none">
                  +{teamsHere.length - 4}
                </span>
              )}
            </div>
          )}
        </button>
      );
    }

    return (
      <button
        key={tile.index}
        type="button"
        data-testid={`mobile-full-tile-${tile.index}`}
        onClick={() => setSelectedTileIdx(tile.index)}
        style={{
          gridRow: row,
          gridColumn: col,
          borderColor: hasMyToken
            ? '#facc15'
            : isActiveNow && company
              ? company.color
              : isPendingAct
                ? '#38bdf8'
                : '#cbd5e1',
          borderStyle: isPendingAct ? 'dashed' : 'solid',
        }}
        className={`relative flex h-full w-full flex-col items-center justify-between rounded-[4px] border bg-gradient-to-b from-white to-slate-100 p-[1px] overflow-hidden transition-transform ${
          isSelected
            ? 'z-30 scale-[1.18] ring-2 ring-cyan-300 shadow-lg'
            : hasMyToken
              ? 'z-20 ring-2 ring-amber-400 shadow-md shadow-amber-400/40'
              : ''
        }`}
        title={`#${tile.index} ${pState?.name ?? tile.name}`}
      >
        {/* Top corporate color bar */}
        {company && (
          <div
            style={{ backgroundColor: company.color }}
            className="h-[3px] w-full rounded-[1px] shrink-0"
          />
        )}

        {/* Crisp mini company logo */}
        <div className="flex flex-1 min-h-0 w-full items-center justify-center overflow-hidden">
          {company && (
            <img
              src={withBase(company.logoUrl)}
              alt={company.shortName}
              draggable={false}
              className="h-[88%] w-[90%] scale-[1.16] object-contain"
            />
          )}
        </div>

        {/* Active / Server / Ownership tiny bottom strip */}
        {isActiveNow || isPendingAct ? (
          <div className="grid w-full grid-cols-4 gap-[0.5px] shrink-0">
            {[0, 1, 2, 3].map((slot) => {
              const blk = pState?.blocks[slot];
              return (
                <span
                  key={slot}
                  style={{
                    backgroundColor: blk ? COMPANIES[blk.ownerCompanyId].color : '#cbd5e1',
                  }}
                  className="block h-[2px] rounded-[0.5px]"
                />
              );
            })}
          </div>
        ) : (
          <div className="h-[1px] w-full shrink-0" />
        )}

        {/* Live Corporate Tokens standing on this tile */}
        {teamsHere.length > 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/35">
            <div className="flex flex-wrap items-center justify-center gap-[1.5px] px-[1px]">
              {teamsHere.slice(0, 4).map((cid) => (
                <span
                  key={cid}
                  style={{ backgroundColor: COMPANIES[cid].color }}
                  className={`block rounded-full shadow ${
                    cid === myCompanyId
                      ? 'h-[8px] w-[8px] ring-2 ring-amber-300 animate-pulse'
                      : 'h-[6px] w-[6px] ring-1 ring-slate-950'
                  }`}
                />
              ))}
              {teamsHere.length > 4 && (
                <span className="rounded bg-slate-950/90 px-[2px] font-mono-num text-[6px] font-black text-amber-300">
                  +{teamsHere.length - 4}
                </span>
              )}
            </div>
          </div>
        )}
      </button>
    );
  };

  const isSelectedCorner = selectedTile.type !== 'PRODUCT';
  const selectedIsActive = Boolean(selectedPState?.isActiveNow);
  const selectedIsPending = Boolean(selectedPState?.isPendingActivation);

  return (
    <div
      data-testid="play-full-board-modal"
      className="fixed inset-0 z-40 flex h-[100dvh] max-h-[100dvh] w-full flex-col overflow-hidden bg-[#040814]/98 p-2 backdrop-blur-md"
    >
      {/* Compact Header (Zero Scroll) */}
      <div className="shrink-0 flex items-center justify-between gap-2 pb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-display text-xs font-black tracking-wide text-cyan-400 truncate">
            🗺 {tr('MESA COMPLETA', 'FULL BOARD')} ({tileCount})
          </span>
          <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono-num text-[9px] font-black text-amber-300 shrink-0">
            {tr('TÚ', 'YOU')} #{myPos}
          </span>
        </div>
        <button
          type="button"
          data-testid="play-close-full-board-btn"
          onClick={onClose}
          className="btn-secondary text-[11px] py-1 px-2.5 shrink-0"
        >
          ✕ {tr('Cerrar', 'Close')}
        </button>
      </div>

      {/* Main 1:1 Square Board Stage — Auto-sized to fit 100% with ZERO scroll */}
      <div
        ref={stageRef}
        className="flex flex-1 min-h-0 w-full items-center justify-center overflow-hidden"
      >
        <div
          data-testid="mobile-full-board-grid"
          style={{
            width: `${boardSidePx}px`,
            height: `${boardSidePx}px`,
            gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${gridSize}, minmax(0, 1fr))`,
          }}
          className="grid gap-[1.5px] rounded-xl border-2 border-blue-500/80 bg-[#071123] p-[3px] shadow-2xl shadow-blue-950/60 overflow-hidden"
        >
          {view.tiles.map(renderPerimeterTile)}

          {/* Center Tactical Inspector (Rows 2..gridSize-1, Cols 2..gridSize-1) */}
          <div
            style={{
              gridRow: `2 / ${gridSize}`,
              gridColumn: `2 / ${gridSize}`,
            }}
            className="flex flex-col justify-between rounded-lg border border-sky-400/25 bg-[#08142a]/95 p-2 text-center overflow-hidden"
          >
            {/* Center Header */}
            <div className="flex items-center justify-between gap-1 shrink-0">
              <div className="flex items-center gap-1.5 text-left leading-none">
                <img
                  src={withBase('/logos/meritum-penguin.png')}
                  alt="Meritum"
                  draggable={false}
                  className="h-6 w-6 shrink-0 object-contain drop-shadow-[0_0_6px_rgba(56,189,248,0.45)]"
                />
                <div>
                  <div className="font-display text-[9px] font-black tracking-wider text-white">
                    MERITUM
                  </div>
                  <div className="font-mono-num text-[8px] font-bold text-sky-400">
                    R{view.currentRoundId} • {tPhaseShort(view.phase)}
                  </div>
                </div>
              </div>

              {selectedTileIdx !== myPos ? (
                <button
                  type="button"
                  onClick={() => setSelectedTileIdx(myPos)}
                  className="rounded-md border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[8px] font-black text-amber-300"
                >
                  🎯 {tr('Mi Ficha', 'My Token')} (#{myPos})
                </button>
              ) : (
                <span className="rounded-md bg-amber-400/20 border border-amber-400/50 px-1.5 py-0.5 text-[8px] font-black text-amber-300">
                  📍 {tr('Tu Casilla', 'Your Tile')}
                </span>
              )}
            </div>

            {/* Selected Tile Live Card */}
            <div
              data-testid="mobile-full-board-inspector"
              className="my-1 flex flex-1 min-h-0 flex-col items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/90 px-2 py-1.5 overflow-hidden"
            >
              {isSelectedCorner ? (
                <>
                  <div className="font-mono-num text-[9px] font-bold text-slate-400">
                    {tr('ESQUINA', 'CORNER')} #{selectedTile.index}
                  </div>
                  <div className="font-display mt-0.5 text-sm font-black text-cyan-300">
                    {tTileName(selectedTile)}
                  </div>
                  <div className="mt-1 rounded-md bg-slate-950/80 px-2 py-0.5 font-mono-num text-[10px] font-black text-white">
                    {selectedTile.type === 'START'
                      ? `${tr('Bono de vuelta', 'Lap bonus')}: +${tMc(view.rules.lapBonusCents)}`
                      : selectedTile.type === 'FISCAL_AUDIT'
                        ? tr(
                            'Gobierno: carta de decisión ética o no ética (ganar o perder MC)',
                            'Government: ethical or unethical decision card (gain or lose MC)'
                          )
                        : selectedTile.type === 'CAPITAL_MARKET'
                          ? tr(
                              'Banca: decisión ante pago de factura corporativa',
                              'Bank: corporate invoice payment decision'
                            )
                          : tr(
                              'Market: carta de decisión ética o no ética (ganar o perder MC)',
                              'Market: ethical or unethical decision card (gain or lose MC)'
                            )}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex w-full items-center justify-between gap-1">
                    <div className="flex items-center gap-1">
                      <span
                        style={{ borderColor: selectedCompany?.color ?? '#38bdf8' }}
                        className="rounded border bg-slate-950 px-1.5 py-[1px] font-mono-num text-[8px] font-black text-white"
                      >
                        P{selectedPState?.companyProductNumber ?? 1}/4
                      </span>
                      <span className="font-mono-num text-[9px] font-bold text-slate-400">
                        #{selectedTile.index}
                      </span>
                    </div>
                    <span
                      className={`rounded px-1.5 py-[1px] text-[8px] font-black ${
                        selectedIsActive
                          ? 'bg-emerald-500/25 text-emerald-300'
                          : selectedIsPending
                            ? 'bg-sky-500/25 text-sky-300'
                            : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {selectedIsActive
                        ? tr('ACTIVO', 'ACTIVE')
                        : selectedIsPending
                          ? tr('ACTIVA EN R+1', 'ACTIVE IN R+1')
                          : tr('SIN ACTIVAR', 'INACTIVE')}
                    </span>
                  </div>

                  <div className="mt-1 flex items-center justify-center gap-2 w-full">
                    {selectedCompany && (
                      <div className="flex h-9 w-12 shrink-0 items-center justify-center rounded-lg bg-white p-1 shadow">
                        <img
                          src={withBase(selectedCompany.logoUrl)}
                          alt={selectedCompany.name}
                          className="h-full w-full object-contain"
                        />
                      </div>
                    )}
                    <div className="min-w-0 text-left leading-tight">
                      <div className="text-xs font-black text-white truncate">
                        {selectedPState?.name ?? selectedTile.name}
                      </div>
                      <div
                        style={{ color: selectedCompany?.color ?? '#94a3b8' }}
                        className="text-[10px] font-extrabold truncate"
                      >
                        {selectedCompany?.name}
                      </div>
                    </div>
                  </div>

                  {selectedPState && (
                    <div className="mt-1.5 grid w-full grid-cols-3 gap-1 font-mono-num text-[9px]">
                      <div className="rounded bg-slate-950/90 px-1 py-0.5">
                        <div className="text-[7px] font-sans text-slate-400">
                          {tr('Precio', 'Price')}
                        </div>
                        <div className="font-extrabold text-white">
                          {tMc(selectedPState.priceCents)}
                        </div>
                      </div>
                      <div className="rounded bg-slate-950/90 px-1 py-0.5">
                        <div className="text-[7px] font-sans text-slate-400">
                          {tr('Renta', 'Rent')}
                        </div>
                        <div className="font-extrabold text-emerald-300">
                          {tMc(
                            selectedIsActive
                              ? selectedPState.effectiveRentCents
                              : selectedPState.nextRoundRentCents
                          )}
                        </div>
                      </div>
                      <div className="rounded bg-slate-950/90 px-1 py-0.5">
                        <div className="text-[7px] font-sans text-slate-400">
                          {tr('Servidores', 'Servers')}
                        </div>
                        <div className="font-extrabold text-cyan-300">
                          {selectedPState.serversActive + selectedPState.serversPending}/
                          {view.rules.maxServersPerProduct}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 4 x 25% Share Blocks */}
                  {selectedPState && (selectedIsActive || selectedIsPending) && (
                    <div className="mt-1.5 grid w-full grid-cols-4 gap-1">
                      {[0, 1, 2, 3].map((slot) => {
                        const blk = selectedPState.blocks[slot];
                        const owner = blk ? COMPANIES[blk.ownerCompanyId] : null;
                        return (
                          <div
                            key={slot}
                            style={{
                              backgroundColor: owner ? `${owner.color}33` : '#1e293b',
                              borderColor: owner ? owner.color : '#334155',
                            }}
                            className="rounded border py-[2px] text-center font-mono-num text-[7px] font-black text-white truncate"
                          >
                            {owner ? owner.badge : '25%'}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {selectedProd?.active && onSelectActiveProduct && (
                    <button
                      type="button"
                      onClick={() => onSelectActiveProduct(selectedTile.index)}
                      className="btn-primary mt-1.5 w-full py-1 text-[10px] font-black"
                    >
                      🤝 {tr('Ofertar 25% en Bolsa', 'Offer 25% on Market')}
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Tokens standing on the selected tile */}
            <div className="shrink-0">
              {selectedTeamsHere.length > 0 ? (
                <div className="flex flex-wrap items-center justify-center gap-1">
                  {selectedTeamsHere.slice(0, 6).map((cid) => {
                    const c = COMPANIES[cid];
                    const isMe = cid === myCompanyId;
                    return (
                      <span
                        key={cid}
                        style={{
                          borderColor: isMe ? '#facc15' : c.color,
                        }}
                        className={`inline-flex items-center gap-0.5 rounded-full border bg-slate-950 px-1.5 py-[1px] text-[8px] font-black text-white ${
                          isMe ? 'ring-1 ring-amber-300' : ''
                        }`}
                      >
                        <CompanyLogo companyId={cid} size="xs" />
                        <span>{c.badge}</span>
                      </span>
                    );
                  })}
                  {selectedTeamsHere.length > 6 && (
                    <span className="rounded-full bg-slate-800 px-1.5 py-[1px] font-mono-num text-[8px] font-bold text-cyan-300">
                      +{selectedTeamsHere.length - 6}
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-[8px] text-slate-400">
                  {tr(
                    'Toca cualquier casilla del perímetro para inspeccionar',
                    'Tap any perimeter tile to inspect'
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Compact 12-Company Live Position Tracker (4 cols x 3 rows, fits with zero scroll) */}
      <div className="shrink-0 pt-1.5 [@media(max-height:540px)]:hidden">
        <div className="mb-1 flex items-center justify-between text-[9px] text-slate-400">
          <span className="font-bold uppercase tracking-wider text-cyan-300">
            {tr(
              'Posición de las 12 Empresas (toca para ubicar)',
              'Positions of all 12 Companies (tap to locate)'
            )}
          </span>
          <span className="font-mono-num">🟡 = {tr('Tu ficha', 'Your token')}</span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {COMPANY_IDS.map((cid) => {
            const c = COMPANIES[cid];
            const pos = view.teams[cid]?.position ?? 0;
            const isMe = cid === myCompanyId;
            const isInspecting = selectedTileIdx === pos;
            return (
              <button
                key={cid}
                type="button"
                data-testid={`mobile-full-company-${cid}`}
                onClick={() => setSelectedTileIdx(pos)}
                style={{
                  borderColor: isMe
                    ? '#facc15'
                    : isInspecting
                      ? '#38bdf8'
                      : `${c.color}66`,
                  backgroundColor: isMe
                    ? 'rgba(250, 204, 21, 0.14)'
                    : isInspecting
                      ? 'rgba(14, 165, 233, 0.18)'
                      : 'rgba(15, 23, 42, 0.9)',
                }}
                className="flex items-center justify-between gap-1 rounded-lg border px-1.5 py-1 text-left transition-colors"
              >
                <span className="flex items-center gap-1 min-w-0">
                  <img
                    src={withBase(c.logoUrl)}
                    alt={c.shortName}
                    className="h-3.5 w-3.5 shrink-0 rounded-sm bg-white p-[1px] object-contain"
                  />
                  <span className="font-mono-num text-[9px] font-black text-white truncate">
                    {c.badge}
                  </span>
                </span>
                <span
                  className={`font-mono-num text-[9px] font-extrabold shrink-0 ${
                    isMe ? 'text-amber-300' : 'text-cyan-300'
                  }`}
                >
                  #{pos}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
