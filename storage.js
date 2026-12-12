// Persistent Player & Match Storage (localStorage)
window.DartsStorage = (function () {
  const STORAGE_KEY = 'darts_pro_arena_v1';

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { players: {}, history: [] };
      const parsed = JSON.parse(raw);
      return {
        players: parsed.players || {},
        history: parsed.history || []
      };
    } catch (e) {
      console.error('Storage load error:', e);
      return { players: {}, history: [] };
    }
  }

  function saveData(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.error('Storage save error:', e);
    }
  }

  function ensurePlayer(name) {
    const clean = name.trim();
    if (!clean) return null;
    const data = loadData();
    if (!data.players[clean]) {
      data.players[clean] = {
        name: clean,
        gamesPlayed: 0,
        wins: 0,
        totalPoints: 0,
        totalDarts: 0,
        bestTurn: 0,
        count180: 0,
        count140: 0,
        count100: 0,
        checkoutAttempts: 0,
        checkoutHits: 0
      };
      saveData(data);
    }
    return data.players[clean];
  }

  function getSavedPlayerNames() {
    const data = loadData();
    return Object.keys(data.players).sort((a, b) => a.localeCompare(b));
  }

  function recordTurnStats(playerName, turnPoints, dartsCount, checkoutAttempt, checkoutHit) {
    const data = loadData();
    if (!data.players[playerName]) {
      ensurePlayer(playerName);
    }
    const p = data.players[playerName] || ensurePlayer(playerName);
    p.totalPoints += turnPoints;
    p.totalDarts += dartsCount;
    if (turnPoints > p.bestTurn) p.bestTurn = turnPoints;
    if (turnPoints === 180) p.count180 += 1;
    else if (turnPoints >= 140) p.count140 += 1;
    else if (turnPoints >= 100) p.count100 += 1;

    if (checkoutAttempt) p.checkoutAttempts += 1;
    if (checkoutHit) p.checkoutHits += 1;

    saveData(data);
  }

  function recordMatchResult(mode, playerNames, winnerName) {
    const data = loadData();
    playerNames.forEach((name) => {
      if (!data.players[name]) ensurePlayer(name);
      const p = data.players[name];
      p.gamesPlayed += 1;
      if (name === winnerName) p.wins += 1;
    });
    data.history.unshift({
      date: new Date().toISOString(),
      mode,
      players: playerNames,
      winner: winnerName
    });
    if (data.history.length > 50) data.history.length = 50;
    saveData(data);
  }

  function getLeaderboard() {
    const data = loadData();
    return Object.values(data.players).sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      const avgA = a.totalDarts > 0 ? (a.totalPoints / a.totalDarts) * 3 : 0;
      const avgB = b.totalDarts > 0 ? (b.totalPoints / b.totalDarts) * 3 : 0;
      return avgB - avgA;
    });
  }

  function getHistory() {
    return loadData().history;
  }

  function resetAll() {
    localStorage.removeItem(STORAGE_KEY);
  }

  function exportJSON() {
    return JSON.stringify(loadData(), null, 2);
  }

  return {
    ensurePlayer,
    getSavedPlayerNames,
    recordTurnStats,
    recordMatchResult,
    getLeaderboard,
    getHistory,
    resetAll,
    exportJSON
  };
})();
