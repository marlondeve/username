import { describe, expect, it } from 'vitest';
import {
  BOARD_SIZE,
  BOARD_SIZE_V1,
  BOARD_SIZE_V2,
  BOARD_TILES_V1_28,
  BOARD_TILES_V2_52,
  COMPANIES,
  COMPANY_IDS,
  DEFAULT_BOARD_TILES,
  SERVER_ACCESS_CODES_192,
  getBoardLayoutMetrics,
  getCompanyProductNumber,
  getTileSideIndex,
  toCents,
} from '@meritum/protocol';
import {
  closeCurrentRound,
  createGameSession,
  createShareOffer,
  openInvestPhase,
  purchaseOwnProduct,
  requestServerUpgrade,
  resolveMoveAndSettle,
  respondToShareOffer,
  startNextRound,
  submitTeamRoll,
} from '@meritum/game-engine';
import { getDynamicTokenPlacement, getTileWorldPos } from './Board3DScene.js';
import { getTileGridCoords } from './Board2D.js';
import { deriveProductTileVisualState } from './tileTextures.js';

const EXPECTED_CATALOG_48: Record<string, string[]> = {
  OPENAI: ['ChatGPT', 'OpenAI API', 'Sora', 'Codex'],
  NVIDIA: ['CUDA', 'DGX AI', 'GeForce RTX', 'NVIDIA Omniverse'],
  TESLA: ['Model Y', 'Megapack', 'Cybertruck', 'Powerwall'],
  SPACEX: ['Falcon 9', 'Starlink', 'Starship', 'Dragon'],
  AWS: ['EC2 Cloud', 'Bedrock AI', 'Amazon S3', 'AWS Lambda'],
  ANDURIL: ['Lattice OS', 'Fury Drone', 'Ghost', 'Altius'],
  MODERNA: ['mRNA Platform', 'Oncology Lab', 'Vaccine Research', 'Therapeutics Lab'],
  BYD: ['Blade Battery', 'Seal EV', 'Dolphin EV', 'Yangwang U8'],
  CROWDSTRIKE: ['Falcon XDR', 'Charlotte AI', 'Falcon Cloud Security', 'Falcon Identity'],
  STRIPE: ['Stripe Payments', 'Stripe Billing', 'Stripe Connect', 'Stripe Radar'],
  SIEMENS: ['Smart Grid', 'Xcelerator', 'SIMATIC', 'SINAMICS'],
  IBM: ['IBM Quantum', 'watsonx', 'IBM Cloud', 'IBM zSystems'],
};

describe('52-Tile Board Architecture, Anti-Clustering, 2D/3D Coherence & Visual States', () => {
  it('Validates all mandatory 52-tile distribution, catalog, corner, per-side uniqueness, and anti-clustering rules', () => {
    expect(BOARD_SIZE).toBe(52);
    expect(BOARD_SIZE_V2).toBe(52);
    expect(DEFAULT_BOARD_TILES.length).toBe(52);
    expect(BOARD_TILES_V2_52.length).toBe(52);

    const layout = getBoardLayoutMetrics(52);
    expect(layout.sideSteps).toBe(13);
    expect(layout.propertiesPerSide).toBe(12);
    expect(layout.gridSize).toBe(14);
    expect(layout.cornerIndices).toEqual([0, 13, 26, 39]);

    // Exact 4 special corners at 0, 13, 26, 39
    expect(BOARD_TILES_V2_52[0].type).toBe('START');
    expect(BOARD_TILES_V2_52[13].type).toBe('INNOVATION_RISK');
    expect(BOARD_TILES_V2_52[13].name).toBe('Market');
    expect(BOARD_TILES_V2_52[26].type).toBe('CAPITAL_MARKET');
    expect(BOARD_TILES_V2_52[26].name).toBe('Bank');
    expect(BOARD_TILES_V2_52[39].type).toBe('FISCAL_AUDIT');
    expect(BOARD_TILES_V2_52[39].name).toBe('Gobierno');

    const corners = BOARD_TILES_V2_52.filter((t) => t.type !== 'PRODUCT');
    const products = BOARD_TILES_V2_52.filter((t) => t.type === 'PRODUCT');
    expect(corners.length).toBe(4);
    expect(products.length).toBe(48);

    // Zero duplicate product names
    const uniqueNames = new Set(products.map((p) => p.name));
    expect(uniqueNames.size).toBe(48);

    // Exact 4 products per company matching official catalog & COMPANIES[cid].tileIndices, numbered P1..P4
    for (const cid of COMPANY_IDS) {
      const owned = products.filter((p) => p.companyId === cid);
      expect(owned.length).toBe(4);
      expect(owned.map((p) => p.name).sort()).toEqual([...EXPECTED_CATALOG_48[cid]].sort());
      expect(owned.map((p) => p.index)).toEqual(COMPANIES[cid].tileIndices);
      expect(owned.map((p) => getCompanyProductNumber(cid, p.index, BOARD_TILES_V2_52))).toEqual([
        1, 2, 3, 4,
      ]);
    }


    // Exact 12 properties per side, exact 1 appearance of every company per side, 4 distinct non-repetitive orders
    const sideSequences: string[] = [];
    for (let side = 0; side < 4; side++) {
      const sideProps = products.filter((p) => getTileSideIndex(p.index, 52) === side);
      expect(sideProps.length).toBe(12);
      const companiesOnSide = new Set(sideProps.map((p) => p.companyId));
      expect(companiesOnSide.size).toBe(12);
      sideSequences.push(sideProps.map((p) => p.companyId).join(','));
    }
    expect(new Set(sideSequences).size).toBe(4);

    // Zero consecutive products of the same company around the entire closed 48-product perimeter (incl. across corners)
    for (let i = 0; i < products.length; i++) {
      const curr = products[i];
      const next = products[(i + 1) % products.length];
      expect(curr.companyId).not.toBe(next.companyId);
    }

    // Original 24 products retain exact original prices & base rents
    const legacyProducts = BOARD_TILES_V1_28.filter((t) => t.type === 'PRODUCT');
    expect(legacyProducts.length).toBe(24);
    for (const oldProd of legacyProducts) {
      const match = products.find((p) => p.name === oldProd.name);
      expect(match).toBeDefined();
      expect(match!.companyId).toBe(oldProd.companyId);
      expect(match!.priceCents).toBe(oldProd.priceCents);
      expect(match!.baseRentCents).toBe(oldProd.baseRentCents);
    }
  });

  it('Places all 52 tiles around a symmetric 1:1 closed square perimeter with uniform spacing in 3D and 2D (and preserves v1_28 geometry)', () => {
    // 1. Official 52-tile board (14x14 perimeter)
    const coords3D = BOARD_TILES_V2_52.map((t) => getTileWorldPos(t.index, BOARD_SIZE_V2));
    const coords2D = BOARD_TILES_V2_52.map((t) => getTileGridCoords(t.index, BOARD_SIZE_V2));

    expect(new Set(coords3D.map(([x, , z]) => `${x.toFixed(2)},${z.toFixed(2)}`)).size).toBe(52);
    expect(new Set(coords2D.map(({ row, col }) => `${row},${col}`)).size).toBe(52);

    const xs = coords3D.map(([x]) => x);
    const zs = coords3D.map(([, , z]) => z);
    expect(Math.abs((Math.max(...xs) - Math.min(...xs)) - (Math.max(...zs) - Math.min(...zs)))).toBeLessThan(0.001);

    const step0 = Math.hypot(coords3D[1][0] - coords3D[0][0], coords3D[1][2] - coords3D[0][2]);
    for (let i = 0; i < BOARD_SIZE_V2; i++) {
      const a = coords3D[i];
      const b = coords3D[(i + 1) % BOARD_SIZE_V2];
      const dist = Math.hypot(b[0] - a[0], b[2] - a[2]);
      expect(Math.abs(dist - step0)).toBeLessThan(0.001);
    }

    expect(coords2D[0]).toEqual({ row: 14, col: 1 });
    expect(coords2D[13]).toEqual({ row: 14, col: 14 });
    expect(coords2D[26]).toEqual({ row: 1, col: 14 });
    expect(coords2D[39]).toEqual({ row: 1, col: 1 });

    // 2. Legacy 28-tile board (8x8 perimeter) backward compatibility
    const coords3DLegacy = BOARD_TILES_V1_28.map((t) => getTileWorldPos(t.index, BOARD_SIZE_V1));
    const coords2DLegacy = BOARD_TILES_V1_28.map((t) => getTileGridCoords(t.index, BOARD_SIZE_V1));
    expect(new Set(coords3DLegacy.map(([x, , z]) => `${x.toFixed(2)},${z.toFixed(2)}`)).size).toBe(28);
    expect(coords2DLegacy[0]).toEqual({ row: 8, col: 1 });
    expect(coords2DLegacy[7]).toEqual({ row: 8, col: 8 });
    expect(coords2DLegacy[14]).toEqual({ row: 1, col: 8 });
    expect(coords2DLegacy[21]).toEqual({ row: 1, col: 1 });
  });

  it('Distinguishes unactivated, pending-next-round activation, active, multi-owner 4x25%, and pending server states strictly from engine state', () => {
    const session = createGameSession();
    const tile2 = session.tiles[2]; // OpenAI API (300 MC, base rent 80 MC)

    // 1. Unactivated in Lobby
    const inactiveState = deriveProductTileVisualState(
      tile2,
      session.products[2],
      undefined,
      0,
      session.rules.maxServersPerProduct
    )!;
    expect(inactiveState.companyProductNumber).toBe(1);
    expect(inactiveState.isActiveNow).toBe(false);
    expect(inactiveState.isPendingActivation).toBe(false);
    expect(inactiveState.priceCents).toBe(toCents(300));
    expect(inactiveState.blocks.length).toBe(0);

    // 2. Round 1 INVEST: OpenAI activates tile #2, buys 1 server, sells 25% to Stripe
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r1' });
    submitTeamRoll(session, 'OPENAI', {
      role: 'TEAM',
      actorId: 'OPENAI',
      requestId: 'roll_oai',
      rng: () => [1, 1],
    });
    resolveMoveAndSettle(session, {
      role: 'ADMIN',
      actorId: 'SYSTEM',
      requestId: 'settle_r1',
      rng: () => [1, 1],
    });
    openInvestPhase(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'inv_r1' });
    purchaseOwnProduct(
      session,
      { companyId: 'OPENAI', tileIndex: 2 },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'buy_2' }
    );
    requestServerUpgrade(
      session,
      { companyId: 'OPENAI', tileIndex: 2, code: SERVER_ACCESS_CODES_192[0] },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'srv_1' }
    );
    const off = createShareOffer(
      session,
      {
        buyerCompanyId: 'STRIPE',
        sellerCompanyId: 'OPENAI',
        tileIndex: 2,
        priceCents: toCents(90),
      },
      { role: 'TEAM', actorId: 'STRIPE', requestId: 'off_1' }
    );
    respondToShareOffer(
      session,
      { offerId: off.data!.id, actorCompanyId: 'OPENAI', decision: 'ACCEPT' },
      { role: 'TEAM', actorId: 'OPENAI', requestId: 'acc_1' }
    );

    // During Round 1 INVEST, tile #2 MUST be flagged as pending next round (not active in R1 snapshot!)
    const pendingState = deriveProductTileVisualState(
      tile2,
      session.products[2],
      session.rounds[1].snapshot.products[2],
      1,
      session.rules.maxServersPerProduct
    )!;
    expect(pendingState.isActiveNow).toBe(false);
    expect(pendingState.isPendingActivation).toBe(true);
    expect(pendingState.serversActive).toBe(0);
    expect(pendingState.serversPending).toBe(1);
    expect(pendingState.nextRoundRentCents).toBe(toCents(120));
    expect(pendingState.blocks.every((b) => b.pendingNextRound)).toBe(true);
    expect(pendingState.blocks.filter((b) => b.ownerCompanyId === 'STRIPE').length).toBe(1);
    expect(pendingState.blocks.filter((b) => b.ownerCompanyId === 'OPENAI').length).toBe(3);

    // 3. Round 2 Snapshot: tile #2 becomes ACTIVE with 1 active server (rent 120 MC) and active 75/25 ownership
    closeCurrentRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: 'close_r1' });
    startNextRound(session, { role: 'ADMIN', actorId: 'ADMIN', requestId: 'r2' });

    const activeState = deriveProductTileVisualState(
      tile2,
      session.products[2],
      session.rounds[2].snapshot.products[2],
      2,
      session.rules.maxServersPerProduct
    )!;
    expect(activeState.isActiveNow).toBe(true);
    expect(activeState.isPendingActivation).toBe(false);
    expect(activeState.serversActive).toBe(1);
    expect(activeState.serversPending).toBe(0);
    expect(activeState.effectiveRentCents).toBe(toCents(120));
    expect(activeState.blocks.every((b) => !b.pendingNextRound)).toBe(true);
    expect(activeState.blocks.filter((b) => b.ownerCompanyId === 'STRIPE').length).toBe(1);
    expect(activeState.blocks.filter((b) => b.ownerCompanyId === 'OPENAI').length).toBe(3);
  });

  it('Computes non-overlapping dynamic token formations and amphitheater stepping from 1 solo up to 12 grouped tokens', () => {
    // 1 solo token stands centered and prominent
    const solo = getDynamicTokenPlacement('OPENAI', ['OPENAI'], BOARD_SIZE_V2);
    expect(solo.dx).toBe(0);
    expect(solo.scale).toBeGreaterThan(1);

    // 2, 4, 6, 9, and 12 grouped tokens must all occupy unique non-overlapping coordinates
    for (const count of [2, 4, 6, 9, 12]) {
      const group = COMPANY_IDS.slice(0, count);
      const placements = group.map((cid) => getDynamicTokenPlacement(cid, group, BOARD_SIZE_V2));
      const uniqueCoords = new Set(placements.map((p) => `${p.dx.toFixed(3)},${p.dz.toFixed(3)}`));
      expect(uniqueCoords.size).toBe(count);

      // Verify amphitheater stepping when multi-row (>= 4 tokens): back row stands taller than front row
      if (count >= 4) {
        expect(placements[0].dy).toBeGreaterThan(placements[placements.length - 1].dy);
      }
    }
  });
});
