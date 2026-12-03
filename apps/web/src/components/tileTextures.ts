import * as THREE from 'three';
import {
  AppLanguage,
  BoardTile,
  COMPANIES,
  COMPANY_IDS,
  CompanyId,
  Product,
  ProductSnapshot,
  RuleConfig,
  formatMC,
  getCompanyProductNumber,
} from '@meritum/protocol';
import { withBase } from '../basePath.js';

export interface LoadedLogo {
  image: HTMLImageElement;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface ProductTileVisualState {
  tileIndex: number;
  /** 1-based ordinal product number within the founder company (1..4) */
  companyProductNumber: number;
  name: string;
  companyId: CompanyId;
  priceCents: number;
  effectiveRentCents: number;
  nextRoundRentCents: number;
  isActiveNow: boolean;
  isPendingActivation: boolean;
  serversActive: number;
  serversPending: number;
  maxServers: number;
  blocks: {
    blockIndex: number;
    ownerCompanyId: CompanyId;
    pendingNextRound: boolean;
  }[];
}

export const CENTER_EMBLEM_URL = '/logos/meritum-penguin.png';

const logoCache = new Map<CompanyId, LoadedLogo>();
let centerEmblemImage: HTMLImageElement | null = null;
const logoListeners = new Set<() => void>();
let logosPreloadStarted = false;

/**
 * Computes tight non-background crop bounds for a loaded logo image without modifying
 * or recoloring any pixels, so aspect ratio is preserved 1:1 while removing blank padding.
 */
function measureLogoContentBounds(img: HTMLImageElement): LoadedLogo {
  const w = img.naturalWidth || 128;
  const h = img.naturalHeight || 128;
  try {
    const offscreen = document.createElement('canvas');
    offscreen.width = w;
    offscreen.height = h;
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { image: img, sx: 0, sy: 0, sw: w, sh: h };

    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);

    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];
        const isOpaqueInk = a > 20 && !(r > 244 && g > 244 && b > 244);
        if (isOpaqueInk) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX <= minX || maxY <= minY) {
      return { image: img, sx: 0, sy: 0, sw: w, sh: h };
    }

    const pad = 2;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const ex = Math.min(w, maxX + 1 + pad);
    const ey = Math.min(h, maxY + 1 + pad);
    return {
      image: img,
      sx,
      sy,
      sw: Math.max(1, ex - sx),
      sh: Math.max(1, ey - sy),
    };
  } catch {
    return { image: img, sx: 0, sy: 0, sw: w, sh: h };
  }
}

export function ensureLogosPreloaded(): void {
  if (logosPreloadStarted || typeof window === 'undefined') return;
  logosPreloadStarted = true;

  for (const cid of COMPANY_IDS) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      logoCache.set(cid, measureLogoContentBounds(img));
      for (const listener of logoListeners) {
        listener();
      }
    };
    img.src = withBase(COMPANIES[cid].logoUrl);
  }

  const emblemImg = new Image();
  emblemImg.crossOrigin = 'anonymous';
  emblemImg.onload = () => {
    centerEmblemImage = emblemImg;
    for (const listener of logoListeners) {
      listener();
    }
  };
  emblemImg.src = withBase(CENTER_EMBLEM_URL);
}

export function subscribeLogosLoaded(listener: () => void): () => void {
  ensureLogosPreloaded();
  logoListeners.add(listener);
  return () => {
    logoListeners.delete(listener);
  };
}

export function getLoadedLogo(companyId: CompanyId): LoadedLogo | null {
  ensureLogosPreloaded();
  return logoCache.get(companyId) ?? null;
}

export function getLoadedCenterEmblem(): HTMLImageElement | null {
  ensureLogosPreloaded();
  return centerEmblemImage;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  maxWidth: number,
  startSizePx: number,
  minSizePx: number,
  fontWeight: string,
  fontFamily: string
): void {
  let size = startSizePx;
  ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
  while (size > minSizePx && ctx.measureText(text).width > maxWidth) {
    size -= 2;
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, centerX, centerY, maxWidth);
}

/**
 * Renders product names cleanly in 1 large line (for concise titles) or 2 balanced lines
 * (for longer multi-word names such as "Falcon Cloud Security" or "NVIDIA Omniverse")
 * so typography remains sharp and readable on 52-tile boards at 1920x1080.
 */
function drawProductNameText(
  ctx: CanvasRenderingContext2D,
  name: string,
  centerX: number,
  centerY: number,
  maxWidth: number
): void {
  const fontFamily = '"Inter", system-ui, sans-serif';
  ctx.font = `900 44px ${fontFamily}`;
  const fitsSingleLineReadable = ctx.measureText(name).width <= maxWidth;

  if (fitsSingleLineReadable || !name.includes(' ')) {
    drawFittedText(ctx, name, centerX, centerY, maxWidth, 58, 36, '900', fontFamily);
    return;
  }

  // Split into 2 visually balanced lines at the word boundary closest to the center
  const words = name.split(' ');
  let bestSplit = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const l1 = words.slice(0, i).join(' ');
    const l2 = words.slice(i).join(' ');
    const diff = Math.abs(l1.length - l2.length);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSplit = i;
    }
  }
  const line1 = words.slice(0, bestSplit).join(' ');
  const line2 = words.slice(bestSplit).join(' ');

  let size = 46;
  ctx.font = `900 ${size}px ${fontFamily}`;
  while (
    size > 32 &&
    (ctx.measureText(line1).width > maxWidth || ctx.measureText(line2).width > maxWidth)
  ) {
    size -= 2;
    ctx.font = `900 ${size}px ${fontFamily}`;
  }
  const halfGap = Math.round(size * 0.52);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(line1, centerX, centerY - halfGap, maxWidth);
  ctx.fillText(line2, centerX, centerY + halfGap, maxWidth);
}

/**
 * Derives authoritative visual state for a product tile, strictly distinguishing:
 * - Unactivated
 * - Active in current round snapshot
 * - Newly activated / pending next round (effectiveFromRound > currentRoundId)
 * - Active vs pending server upgrades
 * - Active vs pending 25% share block transfers
 */
export function deriveProductTileVisualState(
  tile: BoardTile,
  product: Product | undefined,
  snapshotProduct: ProductSnapshot | undefined,
  currentRoundId: number,
  maxServers: number,
  tiles?: readonly BoardTile[]
): ProductTileVisualState | null {
  if (!tile.companyId || tile.type !== 'PRODUCT' || !product) {
    return null;
  }

  const companyProductNumber =
    getCompanyProductNumber(tile.companyId, tile.index, tiles) ?? 1;

  const isActiveInSnapshot =
    currentRoundId > 0 ? Boolean(snapshotProduct?.active) : Boolean(product.active);
  const isPendingActivation = Boolean(product.active) && !isActiveInSnapshot;
  const isActiveNow = isActiveInSnapshot;

  const currentRentCents =
    isActiveNow && snapshotProduct
      ? snapshotProduct.effectiveRentCents
      : Math.round(product.baseRentCents * (1 + 0.5 * product.servers));

  const nextRoundServers = Math.min(
    maxServers,
    product.servers + product.pendingServersNextRound
  );
  const nextRoundRentCents = Math.round(
    product.baseRentCents * (1 + 0.5 * nextRoundServers)
  );

  const sortedBlocks =
    product.active && product.blocks.length === 4
      ? [...product.blocks]
        .sort((a, b) => a.blockIndex - b.blockIndex)
        .map((blk) => ({
          blockIndex: blk.blockIndex,
          ownerCompanyId: blk.ownerCompanyId,
          pendingNextRound: currentRoundId > 0 && blk.effectiveFromRound > currentRoundId,
        }))
      : [];

  return {
    tileIndex: tile.index,
    companyProductNumber,
    name: product.name,
    companyId: tile.companyId,
    priceCents: product.priceCents,
    effectiveRentCents: currentRentCents,
    nextRoundRentCents,
    isActiveNow,
    isPendingActivation,
    serversActive: product.servers,
    serversPending: product.pendingServersNextRound,
    maxServers,
    blocks: sortedBlocks,
  };
}

/**
 * Generates an ultra-crisp 1024x1024 HiDPI surface texture integrated directly onto each 3D product tile
 * (2x internal supersampling over the 512x512 logical coordinate space for razor-sharp readability at 1920x1080).
 */
export function renderProductTileCanvas(
  canvas: HTMLCanvasElement,
  state: ProductTileVisualState,
  logo: LoadedLogo | null,
  lang: AppLanguage = 'es'
): void {
  const S = 512;
  const TEX = 1024;
  if (canvas.width !== TEX) canvas.width = TEX;
  if (canvas.height !== TEX) canvas.height = TEX;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const company = COMPANIES[state.companyId];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, TEX, TEX);
  ctx.setTransform(TEX / S, 0, 0, TEX / S, 0, 0);

  // 1. Pure high-contrast crisp white tile surface
  const bgGrad = ctx.createLinearGradient(0, 0, 0, S);
  if (state.isActiveNow) {
    bgGrad.addColorStop(0, '#ffffff');
    bgGrad.addColorStop(1, '#f1f7fe');
  } else if (state.isPendingActivation) {
    bgGrad.addColorStop(0, '#ffffff');
    bgGrad.addColorStop(1, '#e8f4ff');
  } else {
    bgGrad.addColorStop(0, '#ffffff');
    bgGrad.addColorStop(1, '#eef3f9');
  }

  drawRoundedRect(ctx, 4, 4, S - 8, S - 8, 28);
  ctx.fillStyle = bgGrad;
  ctx.fill();

  // Subtle top corporate tint wash when active
  if (state.isActiveNow) {
    ctx.save();
    drawRoundedRect(ctx, 4, 4, S - 8, S - 8, 28);
    ctx.clip();
    const tint = ctx.createLinearGradient(0, 0, 0, 130);
    tint.addColorStop(0, `${company.color}22`);
    tint.addColorStop(1, `${company.color}00`);
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, S, 130);
    ctx.restore();
  }

  // 2. Card border by visual state (tight margins for maximum usable interior area)
  drawRoundedRect(ctx, 8, 8, S - 16, S - 16, 26);
  if (state.isActiveNow) {
    ctx.strokeStyle = company.color;
    ctx.lineWidth = 16;
    ctx.setLineDash([]);
    ctx.stroke();
  } else if (state.isPendingActivation) {
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 12;
    ctx.setLineDash([22, 12]);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 8;
    ctx.setLineDash([]);
    ctx.stroke();
  }

  // 3. Corporate top color bar (sleek full-width bar right at top edge to maximize logo height)
  drawRoundedRect(ctx, 28, 18, S - 56, 24, 12);
  ctx.fillStyle = company.color;
  ctx.globalAlpha = state.isActiveNow ? 1 : 0.94;
  ctx.fill();
  ctx.globalAlpha = 1;

  // 4. Enlarged Centered Company Logo (fills 448 x 198 px, strictly preserving 1:1 original aspect ratio!)
  const logoBoxY = 54;
  const logoBoxW = 448;
  const logoBoxH = 198;
  if (logo && logo.image.complete && logo.image.naturalWidth > 0) {
    const scale = Math.min(logoBoxW / logo.sw, logoBoxH / logo.sh);
    const drawW = logo.sw * scale;
    const drawH = logo.sh * scale;
    const drawX = (S - drawW) / 2;
    const drawY = logoBoxY + (logoBoxH - drawH) / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(logo.image, logo.sx, logo.sy, logo.sw, logo.sh, drawX, drawY, drawW, drawH);
  } else {
    ctx.fillStyle = '#020617';
    drawFittedText(
      ctx,
      company.shortName,
      S / 2,
      logoBoxY + logoBoxH / 2,
      440,
      68,
      38,
      '900',
      '"Inter", system-ui, sans-serif'
    );
  }

  // Subtle tile index micro-tag tucked cleanly in top-left corner with soft white halo for zero overlap
  ctx.font = '900 21px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.strokeText(`#${state.tileIndex}`, 18, 56);
  ctx.fillStyle = '#475569';
  ctx.fillText(`#${state.tileIndex}`, 18, 56);

  // Server indicator pill (top-right, rendered only when active or pending servers exist)
  if (state.serversActive > 0 || state.serversPending > 0) {
    const label =
      state.serversPending > 0
        ? `S${state.serversActive}+${state.serversPending}`
        : `S${state.serversActive}`;
    const pillW = state.serversPending > 0 ? 114 : 78;
    const pillX = S - 20 - pillW;
    drawRoundedRect(ctx, pillX, 48, pillW, 40, 12);
    ctx.fillStyle = state.serversPending > 0 ? '#0c4a6e' : '#0f172a';
    ctx.fill();
    ctx.strokeStyle = state.serversPending > 0 ? '#38bdf8' : company.color;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.font = '900 24px "JetBrains Mono", monospace';
    ctx.fillStyle = state.serversPending > 0 ? '#7dd3fc' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, pillX + pillW / 2, 69);
  }

  // 5. Product Name (pure jet-black 900 weight, 1-line or balanced 2-line layout for razor clarity)
  ctx.fillStyle = '#020617';
  drawProductNameText(ctx, state.name, S / 2, 296, 468);

  // 6. Price (inactive) vs Effective Rent (active) vs Pending Activation (R+1) — ALWAYS displays MC
  if (state.isActiveNow) {
    const hasPendingSrv = state.serversPending > 0;
    const pillH = hasPendingSrv ? 52 : 76;
    const pillY = hasPendingSrv ? 338 : 344;

    drawRoundedRect(ctx, 26, pillY, S - 52, pillH, 16);
    ctx.fillStyle = '#047857';
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    drawFittedText(
      ctx,
      `R: ${formatMC(state.effectiveRentCents, false, lang)} MC`,
      S / 2,
      pillY + pillH / 2 + 1,
      S - 72,
      hasPendingSrv ? 42 : 54,
      32,
      '900',
      '"JetBrains Mono", monospace'
    );

    if (hasPendingSrv) {
      drawRoundedRect(ctx, 48, 393, S - 96, 32, 10);
      ctx.fillStyle = '#0c4a6e';
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#bae6fd';
      drawFittedText(
        ctx,
        `R+1: ${formatMC(state.nextRoundRentCents, false, lang)} MC`,
        S / 2,
        410,
        S - 112,
        26,
        18,
        '900',
        '"JetBrains Mono", monospace'
      );
    }
  } else if (state.isPendingActivation) {
    drawRoundedRect(ctx, 26, 344, S - 52, 76, 16);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.setLineDash([12, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#fde047';
    drawFittedText(
      ctx,
      `R+1: ${formatMC(state.nextRoundRentCents, false, lang)} MC`,
      S / 2,
      383,
      S - 76,
      46,
      28,
      '900',
      '"JetBrains Mono", monospace'
    );
  } else {
    drawRoundedRect(ctx, 30, 344, S - 60, 76, 16);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#020617';
    drawFittedText(
      ctx,
      formatMC(state.priceCents, true, lang),
      S / 2,
      384,
      S - 84,
      58,
      38,
      '900',
      '"JetBrains Mono", monospace'
    );
  }

  // 7. Four independent 25% economic participation segments along the bottom (bold & compact)
  const segY = 432;
  const segH = 54;
  const segGap = 10;
  const segStartX = 24;
  const segW = (S - segStartX * 2 - segGap * 3) / 4; // 108.5px each

  for (let i = 0; i < 4; i++) {
    const sx = segStartX + i * (segW + segGap);
    const blk = state.blocks[i];

    drawRoundedRect(ctx, sx, segY, segW, segH, 10);

    if (blk && (state.isActiveNow || state.isPendingActivation)) {
      const ownerMeta = COMPANIES[blk.ownerCompanyId];
      ctx.fillStyle = ownerMeta.color;
      ctx.globalAlpha = blk.pendingNextRound ? 0.72 : 1;
      ctx.fill();
      ctx.globalAlpha = 1;

      if (blk.pendingNextRound) {
        ctx.save();
        drawRoundedRect(ctx, sx, segY, segW, segH, 10);
        ctx.clip();
        ctx.strokeStyle = 'rgba(255,255,255,0.68)';
        ctx.lineWidth = 6;
        for (let dx = -segH; dx < segW + segH; dx += 18) {
          ctx.beginPath();
          ctx.moveTo(sx + dx, segY + segH);
          ctx.lineTo(sx + dx + segH, segY);
          ctx.stroke();
        }
        ctx.restore();
      }

      drawRoundedRect(ctx, sx, segY, segW, segH, 10);
      ctx.strokeStyle = blk.pendingNextRound ? '#0284c7' : '#0f172a';
      ctx.lineWidth = blk.pendingNextRound ? 5 : 3;
      ctx.stroke();

      ctx.fillStyle = '#020617';
      drawFittedText(
        ctx,
        blk.pendingNextRound ? `${ownerMeta.badge}*` : ownerMeta.badge,
        sx + segW / 2,
        segY + segH / 2 + 1,
        segW - 8,
        28,
        18,
        '900',
        '"JetBrains Mono", monospace'
      );
    } else {
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }
}

/**
 * Generates a crisp 512x512 dark technological texture for each of the 4 special corner tiles.
 * All economic amounts and corner indices are derived dynamically from live server state (never hardcoded).
 */
export function renderCornerTileCanvas(
  canvas: HTMLCanvasElement,
  tileType: Exclude<BoardTile['type'], 'PRODUCT'>,
  rules: RuleConfig,
  tileIndex?: number,
  lang: AppLanguage = 'es'
): void {
  const S = 512;
  const TEX = 1024;
  if (canvas.width !== TEX) canvas.width = TEX;
  if (canvas.height !== TEX) canvas.height = TEX;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, TEX, TEX);
  ctx.setTransform(TEX / S, 0, 0, TEX / S, 0, 0);

  const isEn = lang === 'en';
  let accent = '#38bdf8';
  let amountColor = '#7dd3fc';
  let title = isEn ? 'START' : 'INICIO';
  let subtitle = isEn ? 'ANNUAL RESULTS' : 'RESULTADOS ANUALES';
  let valueText = `+${formatMC(rules.lapBonusCents, true, lang)}`;
  let indexLabel = tileIndex !== undefined ? `#${tileIndex}` : '#0';

  if (tileType === 'START') {
    accent = '#38bdf8';
    amountColor = '#34d399';
    title = isEn ? 'START' : 'INICIO';
    subtitle = isEn ? 'ANNUAL RESULTS' : 'RESULTADOS ANUALES';
    valueText = `+${formatMC(rules.lapBonusCents, true, lang)}`;
    indexLabel = tileIndex !== undefined ? `#${tileIndex}` : '#0';
  } else if (tileType === 'INNOVATION_RISK') {
    accent = '#a855f7';
    amountColor = '#c084fc';
    title = 'MARKET';
    subtitle = isEn ? 'DILEMMA CARD' : 'CARTA DILEMA';
    valueText = isEn ? 'DECISION' : 'DECISIÓN';
    indexLabel = tileIndex !== undefined ? `#${tileIndex}` : '#13';
  } else if (tileType === 'CAPITAL_MARKET') {
    accent = '#f59e0b';
    amountColor = '#fcd34d';
    title = isEn ? 'BANK' : 'BANCA';
    subtitle = isEn ? 'INVOICE' : 'FACTURA';
    valueText = isEn ? 'DECISION' : 'DECISIÓN';
    indexLabel = tileIndex !== undefined ? `#${tileIndex}` : '#26';
  } else if (tileType === 'FISCAL_AUDIT') {
    accent = '#ef4444';
    amountColor = '#fca5a5';
    title = isEn ? 'GOVERNMENT' : 'GOBIERNO';
    subtitle = isEn ? 'DILEMMA CARD' : 'CARTA DILEMA';
    valueText = isEn ? 'DECISION' : 'DECISIÓN';
    indexLabel = tileIndex !== undefined ? `#${tileIndex}` : '#39';
  }

  // Deep tech navy card surface
  const bg = ctx.createLinearGradient(0, 0, 0, S);
  bg.addColorStop(0, '#10213d');
  bg.addColorStop(1, '#071226');

  drawRoundedRect(ctx, 4, 4, S - 8, S - 8, 32);
  ctx.fillStyle = bg;
  ctx.fill();

  // Illuminated tech border
  drawRoundedRect(ctx, 10, 10, S - 20, S - 20, 28);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 12;
  ctx.stroke();

  // Inner subtle highlight line
  drawRoundedRect(ctx, 24, 24, S - 48, S - 48, 20);
  ctx.strokeStyle = `${accent}44`;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Corner index tag (top-left)
  ctx.font = '800 28px "JetBrains Mono", monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(indexLabel, 34, 54);

  // Subtle glowing halo pad in upper half underneath the physical 3D corner monument
  const halo = ctx.createRadialGradient(S / 2, 148, 12, S / 2, 148, 92);
  halo.addColorStop(0, `${accent}55`);
  halo.addColorStop(1, `${accent}00`);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(S / 2, 148, 92, 0, Math.PI * 2);
  ctx.fill();

  // Main corner title (lower half, clear of 3D monument)
  ctx.fillStyle = '#ffffff';
  drawFittedText(
    ctx,
    title,
    S / 2,
    286,
    450,
    86,
    42,
    '900',
    '"Orbitron", "Inter", sans-serif'
  );

  // Subtitle
  ctx.fillStyle = '#94a3b8';
  drawFittedText(
    ctx,
    subtitle,
    S / 2,
    348,
    440,
    32,
    22,
    '700',
    '"Inter", system-ui, sans-serif'
  );

  // Dynamic amount pill from server rules
  drawRoundedRect(ctx, 36, 384, S - 72, 84, 18);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
  ctx.fill();
  ctx.strokeStyle = `${accent}99`;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = amountColor;
  drawFittedText(
    ctx,
    valueText,
    S / 2,
    427,
    S - 96,
    58,
    36,
    '900',
    '"JetBrains Mono", monospace'
  );
}

/**
 * Renders the 1024x1024 center tabletop surface featuring the Meritum Conqueror Penguin emblem
 * framed cleanly in a deep technological navy arena with subtle cyan illumination.
 */
export function renderCenterStageCanvas(
  canvas: HTMLCanvasElement,
  emblem: HTMLImageElement | null,
  lang: AppLanguage = 'es'
): void {
  const S = 1024;
  const TEX = 2048;
  if (canvas.width !== TEX) canvas.width = TEX;
  if (canvas.height !== TEX) canvas.height = TEX;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, TEX, TEX);
  ctx.setTransform(TEX / S, 0, 0, TEX / S, 0, 0);

  // Rich dark navy tabletop radial backdrop
  const bg = ctx.createRadialGradient(S / 2, S / 2, 70, S / 2, S / 2, S * 0.68);
  bg.addColorStop(0, '#0f254a');
  bg.addColorStop(0.55, '#08142b');
  bg.addColorStop(1, '#040b19');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Subtle crisp inner frame border
  drawRoundedRect(ctx, 28, 28, S - 56, S - 56, 36);
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.36)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Ambient electric-blue halo glow right behind the centerpiece emblem
  const aura = ctx.createRadialGradient(S / 2, S / 2, 60, S / 2, S / 2, 390);
  aura.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
  aura.addColorStop(0.55, 'rgba(14, 165, 233, 0.08)');
  aura.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, 390, 0, Math.PI * 2);
  ctx.fill();

  // Subtle concentric tactical framing rings
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, 368, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.16)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(S / 2, S / 2, 336, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Four Side Zone Labels along the 4 inner edges of the tabletop arena:
  // Bottom = PRODUCTOS 1, Right = PRODUCTOS 2, Top = PRODUCTOS 3, Left = PRODUCTOS 4
  const drawSideZoneBadge = (
    x: number,
    y: number,
    rotationRad: number,
    label: string,
    arrowChar: '▲' | '▼'
  ) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotationRad);

    const pillW = 316;
    const pillH = 48;
    drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 24);
    ctx.fillStyle = 'rgba(8, 22, 46, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 22px "Orbitron", "Inter", sans-serif';
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(label, 0, 1);

    ctx.font = '900 18px "Inter", sans-serif';
    ctx.fillStyle = '#60a5fa';
    ctx.fillText(arrowChar, -pillW / 2 + 28, 1);
    ctx.fillText(arrowChar, pillW / 2 - 28, 1);

    ctx.restore();
  };

  const zonePrefix = lang === 'en' ? 'PRODUCTS' : 'PRODUCTOS';
  // Bottom side (#1..#12 -> P1)
  drawSideZoneBadge(S / 2, S - 72, 0, `${zonePrefix} 1`, '▼');
  // Right side (#14..#25 -> P2; rotated +90° so local ▲ points outward right)
  drawSideZoneBadge(S - 72, S / 2, Math.PI / 2, `${zonePrefix} 2`, '▲');
  // Top side (#27..#38 -> P3)
  drawSideZoneBadge(S / 2, 72, 0, `${zonePrefix} 3`, '▲');
  // Left side (#40..#51 -> P4; rotated -90° so local ▲ points outward left)
  drawSideZoneBadge(72, S / 2, -Math.PI / 2, `${zonePrefix} 4`, '▲');

  if (emblem && emblem.complete && emblem.naturalWidth > 0) {
    const maxDim = 640;
    const scale = Math.min(maxDim / emblem.naturalWidth, maxDim / emblem.naturalHeight);
    const drawW = emblem.naturalWidth * scale;
    const drawH = emblem.naturalHeight * scale;
    const drawX = (S - drawW) / 2;
    const drawY = (S - drawH) / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(14, 165, 233, 0.45)';
    ctx.shadowBlur = 28;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(emblem, drawX, drawY, drawW, drawH);
    ctx.restore();
  } else {
    // Fallback title watermark while the PNG finishes preloading
    ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
    ctx.font = '900 58px "Orbitron", "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MERITUM', S / 2, S / 2 - 26);

    ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
    ctx.font = '700 26px "Orbitron", "Inter", sans-serif';
    ctx.fillText('MARKET CONQUERORS', S / 2, S / 2 + 30);
  }
}

export function createCenterStageTexture(lang: AppLanguage = 'es'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  renderCenterStageCanvas(canvas, getLoadedCenterEmblem(), lang);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a crisp 256x256 circular 3D corporate token medallion texture featuring:
 * - Bold corporate-colored outer rim (+ gold spotlight double halo when focused by Admin zoom)
 * - Pure white inner badge preserving authentic logo contrast & 1:1 aspect ratio
 * - High-contrast ticker strip along the bottom arc for instant identification from 65° overview or zoom
 */
export function renderTokenMedallionCanvas(
  canvas: HTMLCanvasElement,
  companyId: CompanyId,
  logo: LoadedLogo | null,
  isFocused = false
): void {
  const S = 256;
  const TEX = 512;
  if (canvas.width !== TEX) canvas.width = TEX;
  if (canvas.height !== TEX) canvas.height = TEX;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const company = COMPANIES[companyId];
  const cx = S / 2;
  const cy = S / 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, TEX, TEX);
  ctx.setTransform(TEX / S, 0, 0, TEX / S, 0, 0);

  // Outer drop ring / spotlight halo
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fillStyle = isFocused ? '#facc15' : '#020617';
  ctx.fill();

  // Corporate color primary rim
  ctx.beginPath();
  ctx.arc(cx, cy, isFocused ? 115 : 119, 0, Math.PI * 2);
  ctx.fillStyle = company.color;
  ctx.fill();

  // Crisp dark separator hairline for light corporate colors (Anduril, BYD)
  ctx.beginPath();
  ctx.arc(cx, cy, 97, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  // Pure white inner emblem disc
  ctx.beginPath();
  ctx.arc(cx, cy, 93, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Enlarged tightly-cropped corporate logo in upper-center of disc
  const logoBoxW = 148;
  const logoBoxH = 96;
  const logoBoxY = 50;
  if (logo && logo.image.complete && logo.image.naturalWidth > 0) {
    const scale = Math.min(logoBoxW / logo.sw, logoBoxH / logo.sh);
    const drawW = logo.sw * scale;
    const drawH = logo.sh * scale;
    const drawX = cx - drawW / 2;
    const drawY = logoBoxY + (logoBoxH - drawH) / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(logo.image, logo.sx, logo.sy, logo.sw, logo.sh, drawX, drawY, drawW, drawH);
  } else {
    ctx.fillStyle = '#0f172a';
    drawFittedText(
      ctx,
      company.shortName,
      cx,
      logoBoxY + logoBoxH / 2,
      146,
      36,
      20,
      '900',
      '"Inter", system-ui, sans-serif'
    );
  }

  // Bottom corporate ticker pill inside the circular badge
  const pillW = 114;
  const pillH = 38;
  const pillX = cx - pillW / 2;
  const pillY = 160;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 16);
  ctx.fillStyle = '#020617';
  ctx.fill();
  ctx.strokeStyle = company.color;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  drawFittedText(
    ctx,
    company.badge,
    cx,
    pillY + pillH / 2 + 1,
    pillW - 14,
    24,
    16,
    '900',
    '"JetBrains Mono", monospace'
  );
}
