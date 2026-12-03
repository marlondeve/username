import React, { useEffect, useState } from 'react';
import {
  COMPANIES,
  COMPANY_IDS,
  CompanyId,
  PublicSessionView,
  getBoardLayoutMetrics,
} from '@meritum/protocol';
import { withBase } from '../basePath.js';
import { useI18n } from '../i18n.js';
import { deriveProductTileVisualState } from './tileTextures.js';

export interface ZoomedMobileBoardProps {
  view: PublicSessionView;
  myCompanyId: CompanyId;
  onOpenFullBoard: () => void;
  onSelectActiveProduct?: (tileIndex: number) => void;
}

/**
 * Interactive zoomed table strip for mobile (/play) centered on the player's own token.
 * Shows the 3 adjacent zoomed tiles ([pos-1, CURRENT, pos+1]) with enlarged logos,
 * clear circular corporate tokens, and a compact 52-tile perimeter progress rail.
 */
export const ZoomedMobileBoard: React.FC<ZoomedMobileBoardProps> = ({
  view,
  myCompanyId,
  onOpenFullBoard,
  onSelectActiveProduct,
}) => {
  const { isEn, tr, tMc } = useI18n();
  const tileCount = view.tiles.length;
  const myPos = view.teams[myCompanyId]?.position ?? 0;
  const [centerIndex, setCenterIndex] = useState<number>(myPos);
  const { cornerIndices } = getBoardLayoutMetrics(tileCount);

  // Snap camera back to player's token whenever their position changes
  useEffect(() => {
    setCenterIndex(myPos);
  }, [myPos]);

  const wrapIdx = (idx: number) => ((idx % tileCount) + tileCount) % tileCount;
  const visibleIndices = [wrapIdx(centerIndex - 1), centerIndex, wrapIdx(centerIndex + 1)];
  const isCenteredOnMe = centerIndex === myPos;

  const renderZoomTile = (tileIdx: number, isCenter: boolean) => {
    const tile = view.tiles[tileIdx];
    if (!tile) return null;
    const prod = view.products[tileIdx];
    const snapProd = view.currentRound?.snapshot.products[tileIdx];
    const company = tile.companyId ? COMPANIES[tile.companyId] : null;
    const isCorner = tile.type !== 'PRODUCT';
    const isMyTile = tileIdx === myPos;

    const pState = deriveProductTileVisualState(
      tile,
      prod,
      snapProd,
      view.currentRoundId,
      view.rules.maxServersPerProduct,
      view.tiles
    );

    const teamsHere = COMPANY_IDS.filter((cid) => view.teams[cid]?.position === tileIdx);
    // Keep player's own company first in the token row so they always see themselves clearly
    const sortedTeamsHere = [...teamsHere].sort((a, b) =>
      a === myCompanyId ? -1 : b === myCompanyId ? 1 : 0
    );

    if (isCorner) {
      const accent =
        tile.type === 'START'
          ? '#38bdf8'
          : tile.type === 'FISCAL_AUDIT'
            ? '#ef4444'
            : tile.type === 'CAPITAL_MARKET'
              ? '#f59e0b'
              : '#a855f7';
      const tag =
        tile.type === 'START'
          ? `+${tMc(view.rules.lapBonusCents, false)} MC`
          : tile.type === 'FISCAL_AUDIT'
            ? tr('CARTA', 'CARD')
            : tile.type === 'CAPITAL_MARKET'
              ? tr('FACTURA', 'INVOICE')
              : tr('CARTA', 'CARD');

      return (
        <div
          key={`${tileIdx}-${isCenter ? 'c' : 's'}`}
          data-testid={isCenter ? 'mobile-zoom-center-tile' : undefined}
          style={{
            borderColor: isMyTile ? '#facc15' : accent,
            background: 'linear-gradient(160deg, #10213d 0%, #071226 100%)',
          }}
          className={`relative flex flex-col justify-between rounded-xl border-2 p-1.5 transition-all overflow-hidden ${
            isCenter
              ? 'h-[124px] flex-[1.28] shadow-lg shadow-cyan-500/20'
              : 'h-[112px] flex-1 opacity-85'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="font-mono-num text-[9px] font-bold text-slate-400">#{tileIdx}</span>
            {isMyTile && (
              <span className="rounded-full bg-amber-400 px-1.5 py-[1px] text-[7px] font-black text-slate-950">
                {tr('AQUÍ', 'HERE')}
              </span>
            )}
          </div>

          <div className="text-center">
            <div
              className={`font-display font-black text-white leading-none truncate px-0.5 ${
                tile.type === 'FISCAL_AUDIT' && isEn ? 'text-[11px]' : 'text-sm'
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
            <div
              style={{ color: accent }}
              className="mt-1 font-mono-num text-[10px] font-black"
            >
              {tag}
            </div>
          </div>

          {/* Token medallions on this corner */}
          <div className="flex flex-wrap items-center justify-center gap-0.5 min-h-[20px]">
            {sortedTeamsHere.slice(0, isCenter ? 6 : 3).map((cid) => {
              const tc = COMPANIES[cid];
              const isMe = cid === myCompanyId;
              return (
                <span
                  key={cid}
                  style={{
                    borderColor: isMe ? '#facc15' : tc.color,
                    backgroundColor: '#ffffff',
                  }}
                  className={`inline-flex items-center gap-0.5 rounded-full border-2 px-1 py-[1px] shadow ${
                    isMe ? 'ring-1 ring-amber-300' : ''
                  }`}
                  title={tc.name}
                >
                  <img
                    src={withBase(tc.logoUrl)}
                    alt={tc.shortName}
                    className="h-3 w-3 object-contain"
                  />
                  <span className="font-mono-num text-[7px] font-black text-slate-950">
                    {tc.badge}
                  </span>
                </span>
              );
            })}
            {sortedTeamsHere.length > (isCenter ? 6 : 3) && (
              <span className="rounded-full bg-slate-800 px-1 py-0.5 font-mono-num text-[7px] font-bold text-cyan-300">
                +{sortedTeamsHere.length - (isCenter ? 6 : 3)}
              </span>
            )}
          </div>
        </div>
      );
    }

    const isActiveNow = Boolean(pState?.isActiveNow);
    const isPendingAct = Boolean(pState?.isPendingActivation);

    return (
      <button
        key={`${tileIdx}-${isCenter ? 'c' : 's'}`}
        type="button"
        data-testid={isCenter ? 'mobile-zoom-center-tile' : undefined}
        onClick={() => {
          if (pState && (isActiveNow || isPendingAct) && onSelectActiveProduct) {
            onSelectActiveProduct(tileIdx);
          } else {
            setCenterIndex(tileIdx);
          }
        }}
        style={{
          borderColor: isMyTile
            ? '#facc15'
            : isActiveNow && company
              ? company.color
              : isPendingAct
                ? '#0284c7'
                : '#cbd5e1',
          borderStyle: isPendingAct ? 'dashed' : 'solid',
        }}
        className={`relative flex flex-col justify-between rounded-xl border-2 bg-gradient-to-b from-white to-slate-100 p-1.5 text-slate-900 transition-all overflow-hidden text-left ${
          isCenter
            ? 'h-[124px] flex-[1.28] shadow-lg shadow-cyan-500/20'
            : 'h-[112px] flex-1 opacity-85'
        }`}
      >
        {/* Top corporate color bar */}
        {company && (
          <div
            style={{ backgroundColor: company.color }}
            className="h-1.5 w-full rounded-full shrink-0"
          />
        )}

        {/* Enlarged Company Logo + Tile Index + Own Marker */}
        <div className="relative flex flex-1 items-center justify-center w-full min-h-0 overflow-hidden my-0.5">
          {company && (
            <img
              src={withBase(company.logoUrl)}
              alt={company.name}
              draggable={false}
              className={`${
                isCenter ? 'h-9 w-[88%] scale-[1.22]' : 'h-7 w-[86%] scale-[1.18]'
              } object-contain`}
            />
          )}
          <span
            style={{ borderColor: company?.color ?? '#38bdf8' }}
            className="absolute left-0 top-0 inline-flex items-center gap-0.5 rounded border bg-slate-950 px-1 py-[1px] font-mono-num text-[8px] font-black text-white shadow-sm leading-none"
            title={tr(
              `Producto ${pState?.companyProductNumber ?? 1} de ${company?.shortName ?? ''} (Casilla #${tileIdx})`,
              `Product ${pState?.companyProductNumber ?? 1} of ${company?.shortName ?? ''} (Tile #${tileIdx})`
            )}
          >
            <span>P{pState?.companyProductNumber ?? 1}</span>
            <span className="text-[7px] font-bold text-slate-400">#{tileIdx}</span>
          </span>
          {isMyTile && (
            <span className="absolute right-0 top-0 rounded-full bg-amber-400 px-1.5 py-[1px] text-[7px] font-black text-slate-950 shadow">
              {tr('TÚ', 'YOU')}
            </span>
          )}
        </div>

        {/* Product Name & Price/Rent — ALWAYS includes MC */}
        <div className="w-full text-center">
          <div
            className={`font-extrabold leading-tight text-slate-900 truncate ${
              isCenter ? 'text-[10px]' : 'text-[9px]'
            }`}
          >
            {pState?.name ?? tile.name}
          </div>
          {pState && (
            <div className="mt-0.5 font-mono-num leading-none">
              {isActiveNow ? (
                <span className="inline-block rounded bg-emerald-700 px-1.5 py-[2px] text-[9px] font-black text-white">
                  R: {tMc(pState.effectiveRentCents, false)} MC
                </span>
              ) : isPendingAct ? (
                <span className="inline-block rounded bg-slate-900 px-1.5 py-[2px] text-[8px] font-black text-sky-300">
                  R+1: {tMc(pState.nextRoundRentCents, false)} MC
                </span>
              ) : (
                <span className="inline-block rounded bg-slate-200 px-1.5 py-[2px] text-[9px] font-extrabold text-slate-800">
                  {tMc(pState.priceCents)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 4x25% Economic Participation Bar + Live Token Badges */}
        <div className="mt-1 w-full">
          {sortedTeamsHere.length > 0 ? (
            <div className="flex flex-wrap items-center justify-center gap-0.5">
              {sortedTeamsHere.slice(0, isCenter ? 4 : 2).map((cid) => {
                const tc = COMPANIES[cid];
                const isMe = cid === myCompanyId;
                return (
                  <span
                    key={cid}
                    data-testid={`mobile-token-${cid}-at-${tileIdx}`}
                    style={{
                      backgroundColor: tc.color,
                      color: '#020617',
                    }}
                    className={`inline-flex items-center gap-0.5 rounded-full px-1 py-[1px] font-mono-num text-[7px] font-black shadow ${
                      isMe ? 'ring-2 ring-amber-400' : 'ring-1 ring-slate-900'
                    }`}
                  >
                    {tc.badge}
                  </span>
                );
              })}
              {sortedTeamsHere.length > (isCenter ? 4 : 2) && (
                <span className="rounded-full bg-slate-900 px-1 text-[7px] font-bold text-white">
                  +{sortedTeamsHere.length - (isCenter ? 4 : 2)}
                </span>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-0.5">
              {[0, 1, 2, 3].map((slot) => {
                const blk = pState?.blocks[slot];
                return (
                  <div
                    key={slot}
                    style={{
                      backgroundColor:
                        blk && (isActiveNow || isPendingAct)
                          ? COMPANIES[blk.ownerCompanyId].color
                          : '#e2e8f0',
                    }}
                    className="h-1.5 rounded-sm border border-slate-300/80"
                  />
                );
              })}
            </div>
          )}
        </div>
      </button>
    );
  };

  const progressPct = (myPos / tileCount) * 100;

  return (
    <section
      data-testid="play-zoomed-board"
      className="shrink-0 border-b border-slate-800/90 bg-[#071124] px-2.5 py-2"
    >
      {/* Zoomed Track Toolbar */}
      <div className="mb-1.5 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-display text-[10px] font-black uppercase tracking-wider text-cyan-400 truncate">
            🔍 {tr('Zoom Mesa', 'Board Zoom')} (#{centerIndex}/{tileCount - 1})
          </span>
          {!isCenteredOnMe && (
            <button
              type="button"
              onClick={() => setCenterIndex(myPos)}
              className="rounded bg-amber-400/20 border border-amber-400/50 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300"
            >
              🎯 {tr('Mi Ficha', 'My Token')}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={tr('Casilla anterior', 'Previous tile')}
            onClick={() => setCenterIndex((c) => wrapIdx(c - 1))}
            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 active:bg-slate-800"
          >
            ◀
          </button>
          <button
            type="button"
            aria-label={tr('Casilla siguiente', 'Next tile')}
            onClick={() => setCenterIndex((c) => wrapIdx(c + 1))}
            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 active:bg-slate-800"
          >
            ▶
          </button>
          <button
            type="button"
            data-testid="play-open-full-board-btn"
            onClick={onOpenFullBoard}
            className="rounded border border-cyan-500/50 bg-cyan-950/60 px-2 py-0.5 text-[9px] font-extrabold text-cyan-300"
          >
            🗺 {tr('Mesa', 'Board')}
          </button>
        </div>
      </div>

      {/* 3 Zoomed Neighboring Tiles Centered on Focus */}
      <div className="flex items-center gap-1.5">
        {visibleIndices.map((idx, i) => renderZoomTile(idx, i === 1))}
      </div>

      {/* Compact 52-Tile Perimeter Progress Rail */}
      <div className="mt-1.5 flex items-center gap-2">
        <div className="relative h-1.5 flex-1 rounded-full bg-slate-800 overflow-hidden">
          <div
            style={{
              width: `${Math.max(4, progressPct)}%`,
              backgroundColor: COMPANIES[myCompanyId].color,
            }}
            className="h-full rounded-full transition-all duration-300"
          />
          {cornerIndices.slice(1).map((cIdx) => (
            <span
              key={cIdx}
              style={{ left: `${(cIdx / tileCount) * 100}%` }}
              className="absolute top-0 h-full w-[2px] bg-slate-950"
            />
          ))}
        </div>
        <span className="font-mono-num text-[8px] font-bold text-slate-400 shrink-0">
          0·{cornerIndices[1]}·{cornerIndices[2]}·{cornerIndices[3]}
        </span>
      </div>
    </section>
  );
};
