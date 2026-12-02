import {
  BOARD_TILES_V2_52,
  COMPANY_IDS,
  DEFAULT_RULE_CONFIG,
  toCents,
} from '../packages/protocol/dist/index.js';
import {
  closeCurrentRound,
  createGameSession,
  createShareOffer,
  decideBankLoan,
  openInvestPhase,
  purchaseOwnProduct,
  requestBankLoan,
  requestServerUpgrade,
  resolveMoveAndSettle,
  respondToShareOffer,
  settleOpenReceivable,
  startNextRound,
  submitTeamRoll,
  verifySessionInvariants,
} from '../packages/game-engine/dist/index.js';

function createPrng(initialSeed) {
  let seed = initialSeed >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

const STRATEGIES = [
  'SAVER',                 // Conserves cash, only buys own product if cash >= 600 MC
  'PRODUCT_AND_SERVERS',   // Buys every landed own product and upgrades servers aggressively
  'SHARE_TRADER',          // Buys landed own products and bids on 25% blocks of active rival products
  'LEVERAGED_EXPANSION',   // Uses Bank loans (200 MC) to accelerate product + server expansion
];

/**
 * Runs authoritative @meritum/game-engine simulation batches for v1_28 (28 tiles + 2D6)
 * or v2_52 (52 tiles + 2D6) while checking all ledger & conservation invariants every round.
 */
function runEngineSimulationBatch(boardVersion, maxRounds, gamesCount = 80) {
  const rand = createPrng(boardVersion === 'v1_28' ? 20261128 : 20261152);
  const roll2D6 = () => [Math.floor(rand() * 6) + 1, Math.floor(rand() * 6) + 1];

  const statsByStrategy = {};
  for (const st of STRATEGIES) {
    statsByStrategy[st] = {
      wins: 0,
      totalNetWorthMc: 0,
      totalCashMc: 0,
      defaultsCount: 0,
      games: 0,
    };
  }

  let totalLaps = 0;
  let totalActiveProducts = 0;
  let totalServersInstalled = 0;
  let totalRentVolumeMc = 0;
  let totalAuditHits = 0;

  for (let g = 0; g < gamesCount; g++) {
    const session = createGameSession({
      boardVersion,
      rules: { maxRounds },
    });

    const strategyByCompany = {};
    COMPANY_IDS.forEach((cid, idx) => {
      const st = STRATEGIES[(idx + g) % STRATEGIES.length];
      strategyByCompany[cid] = st;
      statsByStrategy[st].games += 1;
    });

    for (let r = 1; r <= maxRounds; r++) {
      startNextRound(session, { role: 'ADMIN', actorId: 'SYSTEM', requestId: `g${g}_r${r}_open` });
      for (const cid of COMPANY_IDS) {
        submitTeamRoll(session, cid, {
          role: 'TEAM',
          actorId: cid,
          requestId: `g${g}_r${r}_roll_${cid}`,
          rng: roll2D6,
        });
      }
      resolveMoveAndSettle(session, {
        role: 'ADMIN',
        actorId: 'SYSTEM',
        requestId: `g${g}_r${r}_settle`,
        rng: roll2D6,
      });

      const roundObj = session.rounds[r];
      for (const cid of COMPANY_IDS) {
        if (roundObj.rolls[cid]?.crossedStart) totalLaps += 1;
      }
      for (const tr of roundObj.settlementTransfers) {
        if (tr.kind === 'PRODUCT_RENT') totalRentVolumeMc += tr.grossAmountCents / 100;
        if (tr.kind === 'FISCAL_AUDIT') totalAuditHits += 1;
      }

      openInvestPhase(session, {
        role: 'ADMIN',
        actorId: 'SYSTEM',
        requestId: `g${g}_r${r}_inv`,
      });

      for (const cid of COMPANY_IDS) {
        const st = strategyByCompany[cid];
        const team = session.teams[cid];
        const landedProd = session.products[team.position];

        for (const rec of session.receivables) {
          if (rec.debtorCompanyId === cid && rec.status === 'OPEN' && team.cashCents > 0) {
            settleOpenReceivable(
              session,
              { companyId: cid, receivableId: rec.id },
              { role: 'TEAM', actorId: cid, requestId: `rec_${g}_${r}_${rec.id}` }
            );
          }
        }

        if (st === 'SAVER') {
          if (
            landedProd &&
            !landedProd.active &&
            landedProd.founderCompanyId === cid &&
            team.cashCents >= toCents(600)
          ) {
            purchaseOwnProduct(
              session,
              { companyId: cid, tileIndex: landedProd.tileIndex },
              { role: 'TEAM', actorId: cid, requestId: `buy_${g}_${r}_${cid}` }
            );
          }
        } else if (st === 'PRODUCT_AND_SERVERS') {
          if (landedProd && !landedProd.active && landedProd.founderCompanyId === cid) {
            purchaseOwnProduct(
              session,
              { companyId: cid, tileIndex: landedProd.tileIndex },
              { role: 'TEAM', actorId: cid, requestId: `buy_${g}_${r}_${cid}` }
            );
          }
          for (const p of Object.values(session.products)) {
            if (p.active && p.founderCompanyId === cid && team.cashCents >= toCents(200)) {
              requestServerUpgrade(
                session,
                { companyId: cid, tileIndex: p.tileIndex },
                { role: 'TEAM', actorId: cid, requestId: `srv_${g}_${r}_${cid}_${p.tileIndex}` }
              );
            }
          }
        } else if (st === 'SHARE_TRADER') {
          if (landedProd && !landedProd.active && landedProd.founderCompanyId === cid) {
            purchaseOwnProduct(
              session,
              { companyId: cid, tileIndex: landedProd.tileIndex },
              { role: 'TEAM', actorId: cid, requestId: `buy_${g}_${r}_${cid}` }
            );
          }
          const rivalActive = Object.values(session.products).filter(
            (p) => p.active && p.founderCompanyId !== cid
          );
          if (rivalActive.length > 0 && team.cashCents >= toCents(250)) {
            const target = rivalActive[Math.floor(rand() * rivalActive.length)];
            const bookBlockVal = Math.round(
              (target.priceCents +
                (target.servers + target.pendingServersNextRound) *
                  session.rules.serverPriceCents) /
                4
            );
            const off = createShareOffer(
              session,
              {
                buyerCompanyId: cid,
                sellerCompanyId: target.founderCompanyId,
                tileIndex: target.tileIndex,
                priceCents: bookBlockVal,
              },
              { role: 'TEAM', actorId: cid, requestId: `off_${g}_${r}_${cid}` }
            );
            if (off.ok && off.data) {
              respondToShareOffer(
                session,
                {
                  offerId: off.data.id,
                  actorCompanyId: target.founderCompanyId,
                  decision: 'ACCEPT',
                },
                {
                  role: 'TEAM',
                  actorId: target.founderCompanyId,
                  requestId: `acc_${g}_${r}_${cid}`,
                }
              );
            }
          }
        } else if (st === 'LEVERAGED_EXPANSION') {
          if (r === 1) {
            const ln = requestBankLoan(
              session,
              { companyId: cid, principalCents: toCents(200) },
              { role: 'TEAM', actorId: cid, requestId: `ln_${g}_${r}_${cid}` }
            );
            if (ln.ok && ln.data) {
              decideBankLoan(
                session,
                { loanId: ln.data.id, decision: 'APPROVE' },
                { role: 'BANK', actorId: 'BANK', requestId: `lna_${g}_${r}_${cid}` }
              );
            }
          }
          if (landedProd && !landedProd.active && landedProd.founderCompanyId === cid) {
            purchaseOwnProduct(
              session,
              { companyId: cid, tileIndex: landedProd.tileIndex },
              { role: 'TEAM', actorId: cid, requestId: `buy_${g}_${r}_${cid}` }
            );
          }
          for (const p of Object.values(session.products)) {
            if (p.active && p.founderCompanyId === cid && team.cashCents >= toCents(250)) {
              requestServerUpgrade(
                session,
                { companyId: cid, tileIndex: p.tileIndex },
                { role: 'TEAM', actorId: cid, requestId: `srv_${g}_${r}_${cid}_${p.tileIndex}` }
              );
            }
          }
        }
      }

      closeCurrentRound(session, {
        role: 'ADMIN',
        actorId: 'SYSTEM',
        requestId: `g${g}_r${r}_close`,
      });
      verifySessionInvariants(session);
    }

    for (const p of Object.values(session.products)) {
      if (p.active) {
        totalActiveProducts += 1;
        totalServersInstalled += p.servers + p.pendingServersNextRound;
      }
    }

    const winnerCid = session.ranking[0].companyId;
    statsByStrategy[strategyByCompany[winnerCid]].wins += 1;

    for (const entry of session.ranking) {
      const st = strategyByCompany[entry.companyId];
      statsByStrategy[st].totalNetWorthMc += Math.round(entry.netWorthCents / 100);
      statsByStrategy[st].totalCashMc += Math.round(entry.cashCents / 100);
      if (entry.inDefault) statsByStrategy[st].defaultsCount += 1;
    }
  }

  return {
    label: `${boardVersion === 'v1_28' ? '28 casillas' : '52 casillas'} + 2D6`,
    maxRounds,
    gamesCount,
    avgLapsPerTeam: Number((totalLaps / (gamesCount * COMPANY_IDS.length)).toFixed(2)),
    avgActiveProductsPerGame: Number((totalActiveProducts / gamesCount).toFixed(1)),
    avgServersPerGame: Number((totalServersInstalled / gamesCount).toFixed(1)),
    avgRentVolumePerGameMc: Math.round(totalRentVolumeMc / gamesCount),
    avgAuditsPerGame: Number((totalAuditHits / gamesCount).toFixed(2)),
    statsByStrategy,
  };
}

/**
 * Analytical Monte Carlo benchmark for hypothetical 52 tiles + 1D6 (single die 1..6)
 * strictly for Section 6 comparative pacing analysis — does NOT alter the production 2D6 engine.
 */
function runAnalytical1D6On52Batch(maxRounds, gamesCount = 80) {
  const rand = createPrng(20261106);
  const roll1D6 = () => Math.floor(rand() * 6) + 1;
  const boardSize = BOARD_TILES_V2_52.length;
  const rules = DEFAULT_RULE_CONFIG;

  const statsByStrategy = {};
  for (const st of STRATEGIES) {
    statsByStrategy[st] = {
      wins: 0,
      totalNetWorthMc: 0,
      totalCashMc: 0,
      defaultsCount: 0,
      games: 0,
    };
  }

  let totalLaps = 0;
  let totalActiveProducts = 0;
  let totalServersInstalled = 0;
  let totalRentVolumeMc = 0;
  let totalAuditHits = 0;

  for (let g = 0; g < gamesCount; g++) {
    const strategyByCompany = {};
    const teams = {};
    COMPANY_IDS.forEach((cid, idx) => {
      const st = STRATEGIES[(idx + g) % STRATEGIES.length];
      strategyByCompany[cid] = st;
      statsByStrategy[st].games += 1;
      teams[cid] = {
        pos: 0,
        cash: rules.initialTeamCapitalCents,
        debt: 0,
        loanDueRound: null,
        loanAmt: 0,
        discount: false,
      };
    });

    const prods = {};
    for (const t of BOARD_TILES_V2_52) {
      if (t.type === 'PRODUCT') {
        prods[t.index] = {
          tileIndex: t.index,
          founder: t.companyId,
          price: t.priceCents,
          baseRent: t.baseRentCents,
          active: false,
          servers: 0,
          pendingServers: 0,
          owners: [],
        };
      }
    }
    let deckCursor = 0;

    for (let r = 1; r <= maxRounds; r++) {
      // Promote pending servers & freeze round snapshot
      for (const p of Object.values(prods)) {
        if (p.pendingServers > 0) {
          p.servers = Math.min(rules.maxServersPerProduct, p.servers + p.pendingServers);
          p.pendingServers = 0;
        }
      }
      const snap = {};
      for (const [k, p] of Object.entries(prods)) {
        snap[k] = {
          active: p.active,
          rent: p.active ? Math.round(p.baseRent * (1 + 0.5 * p.servers)) : 0,
          owners: [...p.owners],
        };
      }

      // Move & Settle (1D6)
      for (const cid of COMPANY_IDS) {
        const tm = teams[cid];
        tm.discount = false;
        const steps = roll1D6();
        const prev = tm.pos;
        const next = (prev + steps) % boardSize;
        if (prev + steps >= boardSize) {
          tm.cash += rules.lapBonusCents;
          totalLaps += 1;
        }
        tm.pos = next;
        const tile = BOARD_TILES_V2_52[next];
        if (tile.type === 'FISCAL_AUDIT') {
          totalAuditHits += 1;
          const paid = Math.min(tm.cash, rules.fiscalAuditPenaltyCents);
          tm.cash -= paid;
          tm.debt += rules.fiscalAuditPenaltyCents - paid;
        } else if (tile.type === 'CAPITAL_MARKET') {
          tm.discount = true;
        } else if (tile.type === 'INNOVATION_RISK') {
          const card = rules.innovationDeck[deckCursor % rules.innovationDeck.length];
          deckCursor += 1;
          if (card.deltaCents >= 0) {
            tm.cash += card.deltaCents;
          } else {
            const need = -card.deltaCents;
            const paid = Math.min(tm.cash, need);
            tm.cash -= paid;
            tm.debt += need - paid;
          }
        } else if (tile.type === 'PRODUCT') {
          const sp = snap[next];
          if (sp && sp.active && sp.rent > 0) {
            const blockRent = Math.round(sp.rent / 4);
            for (const owner of sp.owners) {
              if (owner === cid) continue;
              totalRentVolumeMc += blockRent / 100;
              const paid = Math.min(tm.cash, blockRent);
              tm.cash -= paid;
              teams[owner].cash += paid;
              tm.debt += blockRent - paid;
            }
          }
        }
      }

      // Invest phase
      for (const cid of COMPANY_IDS) {
        const tm = teams[cid];
        const st = strategyByCompany[cid];
        if (tm.debt > 0 && tm.cash > 0) {
          const pay = Math.min(tm.cash, tm.debt);
          tm.cash -= pay;
          tm.debt -= pay;
        }
        if (tm.debt > 0) continue;

        const lp = prods[tm.pos];
        if (st === 'LEVERAGED_EXPANSION' && r === 1) {
          tm.cash += toCents(200);
          tm.loanAmt = toCents(220);
          tm.loanDueRound = r + rules.loanTermRounds;
        }

        const canBuyOwn = lp && !lp.active && lp.founder === cid && tm.cash >= lp.price;
        if (canBuyOwn && (st !== 'SAVER' || tm.cash >= toCents(600))) {
          tm.cash -= lp.price;
          lp.active = true;
          lp.owners = [cid, cid, cid, cid];
        }

        if (st === 'PRODUCT_AND_SERVERS' || st === 'LEVERAGED_EXPANSION') {
          const minCash = st === 'LEVERAGED_EXPANSION' ? toCents(250) : toCents(200);
          for (const p of Object.values(prods)) {
            const cost = rules.serverPriceCents - (tm.discount ? rules.capitalMarketDiscountCents : 0);
            if (
              p.active &&
              p.founder === cid &&
              p.servers + p.pendingServers < rules.maxServersPerProduct &&
              tm.cash >= minCash &&
              tm.cash >= cost
            ) {
              tm.cash -= cost;
              tm.discount = false;
              p.pendingServers += 1;
            }
          }
        }
      }

      // Round close loan maturity
      for (const cid of COMPANY_IDS) {
        const tm = teams[cid];
        if (tm.loanAmt > 0 && tm.loanDueRound === r) {
          const paid = Math.min(tm.cash, tm.loanAmt);
          tm.cash -= paid;
          tm.debt += tm.loanAmt - paid;
          tm.loanAmt = 0;
        }
      }
    }

    for (const p of Object.values(prods)) {
      if (p.active) {
        totalActiveProducts += 1;
        totalServersInstalled += p.servers + p.pendingServers;
      }
    }

    const ranking = COMPANY_IDS.map((cid) => {
      const tm = teams[cid];
      let book = 0;
      for (const p of Object.values(prods)) {
        if (!p.active) continue;
        const val = p.price + (p.servers + p.pendingServers) * rules.serverPriceCents;
        const count = p.owners.filter((o) => o === cid).length;
        book += Math.round((val * count) / 4);
      }
      return {
        cid,
        nw: tm.cash + book - tm.debt - tm.loanAmt,
        cash: tm.cash,
        inDefault: tm.debt > 0,
      };
    }).sort((a, b) => b.nw - a.nw || b.cash - a.cash);

    statsByStrategy[strategyByCompany[ranking[0].cid]].wins += 1;
    for (const e of ranking) {
      const st = strategyByCompany[e.cid];
      statsByStrategy[st].totalNetWorthMc += Math.round(e.nw / 100);
      statsByStrategy[st].totalCashMc += Math.round(e.cash / 100);
      if (e.inDefault) statsByStrategy[st].defaultsCount += 1;
    }
  }

  return {
    label: '52 casillas + 1D6 (simulado analítico)',
    maxRounds,
    gamesCount,
    avgLapsPerTeam: Number((totalLaps / (gamesCount * COMPANY_IDS.length)).toFixed(2)),
    avgActiveProductsPerGame: Number((totalActiveProducts / gamesCount).toFixed(1)),
    avgServersPerGame: Number((totalServersInstalled / gamesCount).toFixed(1)),
    avgRentVolumePerGameMc: Math.round(totalRentVolumeMc / gamesCount),
    avgAuditsPerGame: Number((totalAuditHits / gamesCount).toFixed(2)),
    statsByStrategy,
  };
}

function printBatchResult(res) {
  console.log(
    `\n=== ${res.label} (${res.maxRounds} rondas, ${res.gamesCount} partidas) ===`
  );
  console.log(
    `KPIs Ritmo | Vueltas/Equipo: ${res.avgLapsPerTeam} | Productos Activos/Partida: ${res.avgActiveProductsPerGame} | Servidores/Partida: ${res.avgServersPerGame} | Flujo Rentas/Partida: ${res.avgRentVolumePerGameMc} MC | Auditorías/Partida: ${res.avgAuditsPerGame}`
  );
  for (const st of STRATEGIES) {
    const s = res.statsByStrategy[st];
    const winPct = ((s.wins / res.gamesCount) * 100).toFixed(1);
    const avgNw = Math.round(s.totalNetWorthMc / s.games);
    const avgCash = Math.round(s.totalCashMc / s.games);
    console.log(
      `  ${st.padEnd(22)} | WinRate: ${winPct.padStart(5)}% | Avg NW: ${String(avgNw).padStart(5)} MC | Avg Cash: ${String(avgCash).padStart(5)} MC | Defaults: ${s.defaultsCount}`
    );
  }
}

for (const rounds of [8, 12, 16]) {
  printBatchResult(runEngineSimulationBatch('v1_28', rounds, 80));
  printBatchResult(runEngineSimulationBatch('v2_52', rounds, 80));
  printBatchResult(runAnalytical1D6On52Batch(rounds, 80));
}
