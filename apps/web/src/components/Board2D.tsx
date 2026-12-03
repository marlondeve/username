import React from 'react';
import {
  BOARD_SIZE,
  BoardTile,
  COMPANIES,
  COMPANY_IDS,
  PublicSessionView,
  getBoardLayoutMetrics,
} from '@meritum/protocol';
import { withBase } from '../basePath.js';
import { useI18n } from '../i18n.js';
import { CompanyLogo } from './CompanyLogo.js';
import { deriveProductTileVisualState } from './tileTextures.js';

/**
 * Maps tile index (0..tileCount-1) to a square gridSize x gridSize CSS perimeter
 * (14x14 for official 52-tile board, 8x8 for legacy 28-tile board).
 * Counter-clockwise from bottom-left (index 0 = row gridSize, col 1):
 * - Bottom side (0..s): row = gridSize, col = index + 1
 * - Right side (s+1..2s): row = gridSize - (index - s), col = gridSize
 * - Top side (2s+1..3s): row = 1, col = gridSize - (index - 2s)
 * - Left side (3s+1..4s-1): row = 1 + (index - 3s), col = 1
 */
export function getTileGridCoords(
  index: number,
  tileCount: number = BOARD_SIZE
): { row: number; col: number } {
  const { sideSteps: s, gridSize } = getBoardLayoutMetrics(tileCount);
  if (index >= 0 && index <= s) {
    return { row: gridSize, col: index + 1 };
  }
  if (index > s && index <= s * 2) {
    return { row: gridSize - (index - s), col: gridSize };
  }
  if (index > s * 2 && index <= s * 3) {
    return { row: 1, col: gridSize - (index - s * 2) };
  }
  return { row: 1 + (index - s * 3), col: 1 };
}

export interface Board2DProps {
  view: PublicSessionView;
  selectedTileIndex?: number | null;
  onSelectTile?: (tileIndex: number) => void;
  compact?: boolean;
}

export const Board2D: React.FC<Board2DProps> = ({
  view,
  selectedTileIndex,
  onSelectTile,
  compact = false,
}) => {
  const { isEn, tr, tPhase, tTileName, tMc } = useI18n();
  const tileCount = view.tiles.length;
  const { gridSize } = getBoardLayoutMetrics(tileCount);
  const isDense = gridSize > 8;
  const tileHeightPx = isDense ? (compact ? 64 : 66) : compact ? 74 : 104;

  const renderTile = (tile: BoardTile) => {
    const { row, col } = getTileGridCoords(tile.index, tileCount);
    const prod = view.products[tile.index];
    const snapProd = view.currentRound?.snapshot.products[tile.index];
    const company = tile.companyId ? COMPANIES[tile.companyId] : null;
    const isCorner = tile.type !== 'PRODUCT';
    const isSelected = selectedTileIndex === tile.index;

    const pState = deriveProductTileVisualState(
      tile,
      prod,
      snapProd,
      view.currentRoundId,
      view.rules.maxServersPerProduct,
      view.tiles
    );

    const teamsHere = COMPANY_IDS.filter(
      (cid) => view.teams[cid]?.position === tile.index
    );

    // Dynamic corner readout strictly from live server RuleConfig (never hardcoded)
    const cornerTag =
      tile.type === 'START'
        ? `+${tMc(view.rules.lapBonusCents)}`
        : tile.type === 'FISCAL_AUDIT'
          ? tr('CARTA', 'CARD')
          : tile.type === 'CAPITAL_MARKET'
            ? tr('FACT', 'INV')
            : tr('CARTA', 'CARD');

    if (isCorner) {
      const cornerAccent =
        tile.type === 'START'
          ? '#38bdf8'
          : tile.type === 'FISCAL_AUDIT'
            ? '#ef4444'
            : tile.type === 'CAPITAL_MARKET'
              ? '#f59e0b'
              : '#a855f7';

      return (
        <div
          key={tile.index}
          onClick={() => onSelectTile?.(tile.index)}
          data-testid={`board-tile-${tile.index}`}
          style={{
            gridRow: row,
            gridColumn: col,
            height: `${tileHeightPx}px`,
            borderColor: isSelected ? '#38bdf8' : cornerAccent,
            background: 'linear-gradient(160deg, #10213d 0%, #071226 100%)',
          }}
          className={`relative flex flex-col justify-between rounded-md border-2 transition-all overflow-hidden ${onSelectTile ? 'cursor-pointer hover:brightness-110' : ''
            } ${isDense ? 'p-0.5 text-[7px]' : compact ? 'p-1 text-[8px]' : 'p-1.5 text-[10px]'}`}
        >
          <div className="flex items-center justify-between gap-0.5">
            <span className="font-mono-num text-[7px] font-bold text-slate-400">
              #{tile.index}
            </span>
            <span
              style={{ color: cornerAccent }}
              className="rounded bg-slate-950/80 px-0.5 font-mono-num text-[7px] font-extrabold"
            >
              {cornerTag}
            </span>
          </div>

          <div
            className={`font-display font-black leading-none text-white text-center truncate px-0.5 ${isDense ? (tile.type === 'FISCAL_AUDIT' && isEn ? 'text-[7px]' : 'text-[9px]') : ''
              }`}
          >
            {tile.type === 'START'
              ? tr('INICIO', 'START')
              : tile.type === 'FISCAL_AUDIT'
                ? tr('GOBIERNO', 'GOVERNMENT')
                : tile.type === 'CAPITAL_MARKET'
                  ? tr('BANCA', 'BANK')
                  : 'MARKET'}
          </div>

          {teamsHere.length > 0 ? (
            <div className="flex flex-wrap gap-0.5 justify-center">
              {teamsHere.map((cid) => (
                <span
                  key={cid}
                  data-testid={`token-${cid}-at-${tile.index}`}
                  style={{ backgroundColor: COMPANIES[cid].color, color: '#020617' }}
                  title={COMPANIES[cid].name}
                  className="inline-flex items-center rounded-full px-0.5 text-[6px] font-black shadow-sm ring-1 ring-white/80 leading-tight"
                >
                  {COMPANIES[cid].badge}
                </span>
              ))}
            </div>
          ) : (
            <div className="text-center text-[6px] font-semibold text-slate-400 truncate">
              {tTileName(tile)}
            </div>
          )}
        </div>
      );
    }

    // Coherent White-Surface Product Tile with prominently enlarged company logo
    const isActiveNow = Boolean(pState?.isActiveNow);
    const isPendingAct = Boolean(pState?.isPendingActivation);

    return (
      <div
        key={tile.index}
        onClick={() => onSelectTile?.(tile.index)}
        data-testid={`board-tile-${tile.index}`}
        style={{
          gridRow: row,
          gridColumn: col,
          height: `${tileHeightPx}px`,
          borderColor: isSelected
            ? '#0284c7'
            : isActiveNow && company
              ? company.color
              : isPendingAct
                ? '#0284c7'
                : '#cbd5e1',
          borderStyle: isPendingAct ? 'dashed' : 'solid',
          boxShadow: isActiveNow && company ? `0 0 8px ${company.color}55` : undefined,
        }}
        className={`relative flex flex-col justify-between rounded-md border-2 bg-gradient-to-b from-white to-slate-100 text-slate-900 transition-all overflow-hidden ${onSelectTile ? 'cursor-pointer hover:brightness-95' : ''
          } ${isDense ? 'p-0.5 text-[7px]' : compact ? 'p-1 text-[8px]' : 'p-1.5 text-[10px]'}`}
      >
        {/* Top corporate color bar */}
        {company && (
          <div
            style={{ backgroundColor: company.color }}
            className={`${isDense ? 'h-1' : 'h-1.5'} w-full rounded-full shrink-0`}
          />
        )}

        {/* Prominent Centered Company Logo (maximized & visually cropped to remove blank PNG padding) */}
        <div className="relative flex flex-1 items-center justify-center min-h-0 w-full overflow-hidden">
          {company && (
            <img
              src={withBase(company.logoUrl)}
              alt={company.name}
              draggable={false}
              className={`${isDense
                ? 'h-[30px] w-[92%] scale-[1.28]'
                : compact
                  ? 'h-[30px] w-[90%] scale-[1.2]'
                  : 'h-[44px] w-[92%] scale-[1.22]'
                } object-contain`}
            />
          )}
          <span className="pointer-events-none absolute left-0 top-0 rounded bg-white/85 px-[1px] font-mono-num text-[6px] font-bold text-slate-500 leading-none">
            #{tile.index}
          </span>
          {pState && (pState.serversActive > 0 || pState.serversPending > 0) && (
            <span
              title={tr(
                `Servidores activos: ${pState.serversActive}, pendientes próxima ronda: ${pState.serversPending}`,
                `Active servers: ${pState.serversActive}, pending next round: ${pState.serversPending}`
              )}
              className={`absolute right-0 top-0 font-mono-num rounded px-0.5 text-[6px] font-extrabold leading-tight ${pState.serversPending > 0
                ? 'bg-sky-900 text-sky-200'
                : 'bg-slate-900 text-white'
                }`}
            >
              S{pState.serversActive}
              {pState.serversPending > 0 ? `+${pState.serversPending}` : ''}
            </span>
          )}
        </div>

        {/* Product Name */}
        <div
          className={`font-extrabold leading-none text-slate-900 text-center truncate px-0.5 ${isDense ? 'text-[7px]' : ''
            }`}
          title={pState?.name ?? tile.name}
        >
          {pState?.name ?? tile.name}
        </div>

        {/* Price / Effective Rent / Pending R+1 Badge — ALWAYS includes MC */}
        {pState && (
          <div className="text-center font-mono-num leading-none">
            {isActiveNow ? (
              <span className="inline-block rounded bg-emerald-700 px-1 py-[1px] text-[7px] font-extrabold text-white">
                R:{tMc(pState.effectiveRentCents, false)} MC
                {pState.serversPending > 0 ? '*' : ''}
              </span>
            ) : isPendingAct ? (
              <span className="inline-block rounded bg-slate-900 px-1 py-[1px] text-[6.5px] font-extrabold text-sky-300">
                R+1:{tMc(pState.nextRoundRentCents, false)} MC
              </span>
            ) : (
              <span className="inline-block rounded bg-slate-200 px-1 py-[1px] text-[7px] font-bold text-slate-800">
                {tMc(pState.priceCents)}
              </span>
            )}
          </div>
        )}

        {/* 4 Independent 25% Share Blocks */}
        <div
          className="grid grid-cols-4 gap-[1px]"
          title={tr(
            'Titulares de los 4 bloques económicos del 25%',
            'Owners of the four 25% equity blocks'
          )}
        >
          {[0, 1, 2, 3].map((slot) => {
            const blk = pState?.blocks[slot];
            if (blk && (isActiveNow || isPendingAct)) {
              const ownerColor = COMPANIES[blk.ownerCompanyId].color;
              return (
                <div
                  key={slot}
                  style={{
                    backgroundColor: ownerColor,
                    opacity: blk.pendingNextRound ? 0.6 : 1,
                    borderColor: blk.pendingNextRound ? '#0284c7' : '#0f172a',
                  }}
                  className={`${isDense ? 'h-1' : 'h-1.5'} rounded-[2px] border`}
                  title={tr(
                    `Bloque #${blk.blockIndex + 1} (25%): ${COMPANIES[blk.ownerCompanyId].name}${blk.pendingNextRound ? ' (efectivo próxima ronda)' : ''
                    }`,
                    `Block #${blk.blockIndex + 1} (25%): ${COMPANIES[blk.ownerCompanyId].name}${blk.pendingNextRound ? ' (effective next round)' : ''
                    }`
                  )}
                />
              );
            }
            return (
              <div
                key={slot}
                className={`${isDense ? 'h-1' : 'h-1.5'} rounded-[2px] bg-slate-200 border border-slate-300`}
              />
            );
          })}
        </div>

        {/* Tokens on this tile */}
        {teamsHere.length > 0 && (
          <div className="pointer-events-none absolute inset-x-0.5 bottom-0.5 flex flex-wrap justify-center gap-0.5">
            {teamsHere.map((cid) => (
              <span
                key={cid}
                data-testid={`token-${cid}-at-${tile.index}`}
                style={{ backgroundColor: COMPANIES[cid].color, color: '#020617' }}
                title={COMPANIES[cid].name}
                className="inline-flex items-center rounded-full px-0.5 text-[6px] font-black shadow ring-1 ring-slate-900 leading-tight"
              >
                {COMPANIES[cid].badge}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={compact ? 'overflow-x-auto pb-1' : 'flex items-center justify-center h-full'}>
      <div
        data-testid="board-2d-grid"
        style={{
          gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
          gridAutoRows: `${tileHeightPx}px`,
        }}
        className={`grid ${isDense ? 'gap-[3px]' : 'gap-1.5'} rounded-2xl border-2 border-blue-500/80 bg-[#071123] p-2 shadow-2xl mx-auto ${compact
          ? isDense
            ? 'min-w-[820px]'
            : 'min-w-[560px]'
          : isDense
            ? 'w-full max-w-[950px]'
            : 'w-full max-w-[920px]'
          }`}
      >
        {view.tiles.map(renderTile)}

        {/* Center Hub (Rows 2..gridSize-1, Cols 2..gridSize-1) */}
        <div
          style={{
            gridRow: `2 / ${gridSize}`,
            gridColumn: `2 / ${gridSize}`,
          }}
          className="relative flex flex-col items-center justify-center rounded-xl border border-blue-500/35 bg-[radial-gradient(circle_at_center,#0f254a_0%,#08142b_58%,#040b19_100%)] p-8 text-center overflow-hidden"
        >
          {/* 4 Side Zone Labels along inner borders: Productos 1 (Bottom), 2 (Right), 3 (Top), 4 (Left) */}
          <span
            data-testid="board-2d-zone-3"
            className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-full border border-blue-500/75 bg-slate-950/90 px-3 py-0.5 font-display text-[9px] font-extrabold tracking-widest text-sky-100 shadow"
          >
            ▲ {tr('PRODUCTOS', 'PRODUCTS')} 3 ▲
          </span>
          <span
            data-testid="board-2d-zone-1"
            className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-blue-500/75 bg-slate-950/90 px-3 py-0.5 font-display text-[9px] font-extrabold tracking-widest text-sky-100 shadow"
          >
            ▼ {tr('PRODUCTOS', 'PRODUCTS')} 1 ▼
          </span>
          <span
            data-testid="board-2d-zone-4"
            className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 -rotate-90 origin-center whitespace-nowrap rounded-full border border-blue-500/75 bg-slate-950/90 px-3 py-0.5 font-display text-[9px] font-extrabold tracking-widest text-sky-100 shadow"
          >
            ▲ {tr('PRODUCTOS', 'PRODUCTS')} 4 ▲
          </span>
          <span
            data-testid="board-2d-zone-2"
            className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rotate-90 origin-center whitespace-nowrap rounded-full border border-blue-500/75 bg-slate-950/90 px-3 py-0.5 font-display text-[9px] font-extrabold tracking-widest text-sky-100 shadow"
          >
            ▲ {tr('PRODUCTOS', 'PRODUCTS')} 2 ▲
          </span>

          <img
            src={withBase('/logos/meritum-penguin.png')}
            alt="Meritum Market Conquerors"
            draggable={false}
            data-testid="board-2d-center-logo"
            className={`${
              view.currentRound?.revealedRolls
                ? 'h-24 sm:h-32 w-auto'
                : 'h-44 sm:h-64 w-auto'
            } object-contain drop-shadow-[0_0_22px_rgba(56,189,248,0.45)]`}
          />
          <div className="mt-1.5 text-xs text-slate-300">
            {tr('Ronda', 'Round')} <strong className="text-white">{view.currentRoundId}</strong> /{' '}
            {view.rules.maxRounds} • {tr('Fase', 'Phase')}{' '}
            <strong className="text-amber-300">{tPhase(view.phase)}</strong> •{' '}
            <span className="text-sky-300">
              {COMPANY_IDS.length} {tr('Corporaciones', 'Corporations')} • {tileCount}{' '}
              {tr('Casillas', 'Tiles')}
            </span>
          </div>

          {view.currentRound?.revealedRolls && (
            <div className="mt-3 grid grid-cols-3 gap-1.5 w-full max-w-lg">
              {COMPANY_IDS.map((cid) => {
                const r = view.currentRound?.revealedRolls?.[cid];
                if (!r) return null;
                return (
                  <div
                    key={cid}
                    className="flex items-center justify-between gap-1 rounded border border-slate-700/70 bg-slate-900/90 px-2 py-1 text-[10px]"
                  >
                    <span className="flex items-center gap-1 min-w-0">
                      <CompanyLogo companyId={cid} size="xs" />
                      <span
                        style={{ color: COMPANIES[cid].color }}
                        className="font-extrabold truncate"
                      >
                        {COMPANIES[cid].badge}
                      </span>
                    </span>
                    <span className="font-mono-num text-slate-200 shrink-0">
                      🎲{r.total}→#{r.toPosition}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {view.currentRound?.settlementTransfers &&
            view.currentRound.settlementTransfers.length > 0 && (
              <div className="mt-2.5 max-h-28 w-full max-w-lg overflow-y-auto rounded bg-slate-900/70 p-2 text-left text-[10px] text-slate-300">
                {view.currentRound.settlementTransfers.map((transfer, i) => (
                  <div
                    key={i}
                    className="truncate py-0.5 border-b border-slate-800/70 last:border-none"
                  >
                    • {transfer.description}
                  </div>
                ))}
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
