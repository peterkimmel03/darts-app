// Core Darts Game Engine & Geometry
window.DartsEngine = (function () {
  // Clockwise order starting from 12 o'clock (top)
  const BOARD_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

  // Normalized radii relative to outer double ring = 1.0
  const R_INNER_BULL = 0.037; // 50
  const R_OUTER_BULL = 0.094; // 25
  const R_TREBLE_IN = 0.582;
  const R_TREBLE_OUT = 0.629;
  const R_DOUBLE_IN = 0.953;
  const R_DOUBLE_OUT = 1.0;

  function coordsToHit(nx, ny) {
    const r = Math.hypot(nx, ny);
    if (r <= R_INNER_BULL) {
      return { base: 50, mult: 2, score: 50, label: 'BULL', isDouble: true };
    }
    if (r <= R_OUTER_BULL) {
      return { base: 25, mult: 1, score: 25, label: '25', isDouble: false };
    }
    if (r > R_DOUBLE_OUT) {
      return { base: 0, mult: 0, score: 0, label: 'MISS', isDouble: false };
    }

    // Angle in degrees, 0 at 12 o'clock, increasing clockwise
    let angle = Math.atan2(nx, -ny) * (180 / Math.PI);
    if (angle < 0) angle += 360;
    const sectorIndex = Math.floor((angle + 9) / 18) % 20;
    const base = BOARD_ORDER[sectorIndex];

    let mult = 1;
    let prefix = '';
    if (r >= R_TREBLE_IN && r <= R_TREBLE_OUT) {
      mult = 3;
      prefix = 'T';
    } else if (r >= R_DOUBLE_IN && r <= R_DOUBLE_OUT) {
      mult = 2;
      prefix = 'D';
    }

    return {
      base,
      mult,
      score: base * mult,
      label: prefix ? `${prefix}${base}` : `${base}`,
      isDouble: mult === 2
    };
  }

  function makeHit(base, mult) {
    if (base === 0 || mult === 0) {
      return { base: 0, mult: 0, score: 0, label: 'MISS', isDouble: false };
    }
    if (base === 50) {
      return { base: 50, mult: 2, score: 50, label: 'BULL', isDouble: true };
    }
    if (base === 25) {
      return { base: 25, mult: 1, score: 25, label: '25', isDouble: false };
    }
    const prefix = mult === 3 ? 'T' : mult === 2 ? 'D' : '';
    return {
      base,
      mult,
      score: base * mult,
      label: `${prefix}${base}`,
      isDouble: mult === 2
    };
  }

  // Checkout Assistant for Double-Out (<= 170)
  function getCheckoutSuggestion(remaining, dartsLeft) {
    if (remaining < 2 || remaining > 170 || dartsLeft < 1) return null;
    const bogeys = [169, 168, 166, 165, 163, 162, 159];
    if (bogeys.includes(remaining)) return null;

    const doubles = [];
    for (let i = 20; i >= 1; i--) doubles.push({ label: `D${i}`, score: i * 2 });
    doubles.push({ label: 'BULL', score: 50 });

    // 1-dart finish
    const d1 = doubles.find((d) => d.score === remaining);
    if (d1) return [d1.label];
    if (dartsLeft === 1) return null;

    const allTargets = [];
    for (let i = 20; i >= 1; i--) allTargets.push({ label: `T${i}`, score: i * 3 });
    allTargets.push({ label: 'BULL', score: 50 });
    allTargets.push({ label: '25', score: 25 });
    for (let i = 20; i >= 1; i--) allTargets.push({ label: `${i}`, score: i });
    for (let i = 20; i >= 1; i--) allTargets.push({ label: `D${i}`, score: i * 2 });

    // 2-dart finish
    for (const t1 of allTargets) {
      const rem = remaining - t1.score;
      if (rem < 2) continue;
      const d2 = doubles.find((d) => d.score === rem);
      if (d2) return [t1.label, d2.label];
    }
    if (dartsLeft === 2) return null;

    // 3-dart finish
    for (const t1 of allTargets) {
      for (const t2 of allTargets) {
        const rem = remaining - t1.score - t2.score;
        if (rem < 2) continue;
        const d3 = doubles.find((d) => d.score === rem);
        if (d3) return [t1.label, t2.label, d3.label];
      }
    }
    return null;
  }

  function createMatch(mode, playerNames, options = {}) {
    const isX01 = ['301', '501', '701'].includes(mode);
    const startScore = isX01 ? parseInt(mode, 10) : 0;
    const doubleOut = options.doubleOut !== undefined ? options.doubleOut : true;

    const players = playerNames.map((name) => ({
      name,
      score: startScore,
      dartsThrown: 0,
      pointsScored: 0,
      clockTarget: 1, // for Around the Clock (1..20, 21=Bull)
      cricketMarks: { 15: 0, 16: 0, 17: 0, 18: 0, 19: 0, 20: 0, 25: 0 }
    }));

    return {
      mode,
      isX01,
      doubleOut,
      players,
      activeIndex: 0,
      round: 1,
      currentTurnDarts: [],
      turnStartSnapshot: null,
      winner: null,
      undoStack: [],
      log: []
    };
  }

  function cloneState(state) {
    return JSON.parse(JSON.stringify(state));
  }

  function throwDart(state, hit) {
    if (state.winner) return { state, event: 'already_won' };

    // Save undo snapshot
    const snapshot = cloneState({
      players: state.players,
      activeIndex: state.activeIndex,
      round: state.round,
      currentTurnDarts: state.currentTurnDarts,
      turnStartSnapshot: state.turnStartSnapshot,
      winner: state.winner
    });
    state.undoStack.push(snapshot);
    if (state.undoStack.length > 60) state.undoStack.shift();

    if (state.currentTurnDarts.length === 0) {
      state.turnStartSnapshot = cloneState(state.players[state.activeIndex]);
    }

    const player = state.players[state.activeIndex];
    state.currentTurnDarts.push(hit);
    player.dartsThrown += 1;

    let event = 'hit';

    if (state.isX01) {
      const newScore = player.score - hit.score;
      const isBust =
        newScore < 0 ||
        (state.doubleOut && newScore === 1) ||
        (state.doubleOut && newScore === 0 && !hit.isDouble);

      if (isBust) {
        // Revert player's score to start of turn
        player.score = state.turnStartSnapshot.score;
        player.pointsScored = state.turnStartSnapshot.pointsScored;
        state.log.unshift(`${player.name}: BUST (${hit.label})`);
        event = 'bust';
        return { state, event, autoAdvance: true };
      }

      player.score = newScore;
      player.pointsScored += hit.score;
      state.log.unshift(`${player.name}: ${hit.label} (${hit.score}) → Rest ${player.score}`);

      if (newScore === 0) {
        state.winner = player.name;
        event = 'win';
        return { state, event };
      }
    } else if (state.mode === 'cricket') {
      const target = hit.base === 50 ? 25 : hit.base;
      const marks = hit.base === 50 ? 2 : hit.mult;
      if ([15, 16, 17, 18, 19, 20, 25].includes(target)) {
        const prev = player.cricketMarks[target];
        const next = prev + marks;
        const overflow = Math.max(0, next - 3) - Math.max(0, prev - 3);
        player.cricketMarks[target] = Math.min(3, next);
        const allClosed = state.players.every((p) => p.cricketMarks[target] >= 3);
        if (overflow > 0 && !allClosed) {
          player.score += overflow * target;
        }
      }
      state.log.unshift(`${player.name}: ${hit.label}`);
      const playerClosedAll = Object.values(player.cricketMarks).every((m) => m >= 3);
      const highestOrTied = state.players.every((p) => player.score >= p.score);
      if (playerClosedAll && highestOrTied) {
        state.winner = player.name;
        event = 'win';
        return { state, event };
      }
    } else if (state.mode === 'clock') {
      const needed = player.clockTarget === 21 ? 25 : player.clockTarget;
      const hitVal = hit.base === 50 ? 25 : hit.base;
      if (hitVal === needed) {
        player.clockTarget += 1;
        player.score = player.clockTarget - 1;
        if (player.clockTarget > 21) {
          state.winner = player.name;
          event = 'win';
          return { state, event };
        }
      }
      state.log.unshift(`${player.name}: ${hit.label} (Ziel: ${player.clockTarget <= 20 ? player.clockTarget : 'BULL'})`);
    } else if (state.mode === 'shanghai') {
      if (hit.base === state.round) {
        player.score += hit.score;
      }
      state.log.unshift(`${player.name}: ${hit.label} (Runde ${state.round})`);
      if (state.currentTurnDarts.length === 3) {
        const mults = new Set(
          state.currentTurnDarts.filter((d) => d.base === state.round).map((d) => d.mult)
        );
        if (mults.has(1) && mults.has(2) && mults.has(3)) {
          state.winner = player.name;
          event = 'win';
          return { state, event };
        }
      }
    }

    if (state.log.length > 40) state.log.length = 40;
    const autoAdvance = state.currentTurnDarts.length >= 3;
    return { state, event, autoAdvance };
  }

  function nextTurn(state) {
    if (state.winner) return state;
    state.currentTurnDarts = [];
    state.turnStartSnapshot = null;
    state.activeIndex = (state.activeIndex + 1) % state.players.length;
    if (state.activeIndex === 0) {
      state.round += 1;
      if (state.mode === 'shanghai' && state.round > 7) {
        // Highest score wins
        const sorted = [...state.players].sort((a, b) => b.score - a.score);
        state.winner = sorted[0].name;
      }
    }
    return state;
  }

  function undoLastDart(state) {
    if (!state.undoStack.length) return state;
    const prev = state.undoStack.pop();
    state.players = prev.players;
    state.activeIndex = prev.activeIndex;
    state.round = prev.round;
    state.currentTurnDarts = prev.currentTurnDarts;
    state.turnStartSnapshot = prev.turnStartSnapshot;
    state.winner = prev.winner;
    return state;
  }

  return {
    BOARD_ORDER,
    coordsToHit,
    makeHit,
    getCheckoutSuggestion,
    createMatch,
    throwDart,
    nextTurn,
    undoLastDart
  };
})();
