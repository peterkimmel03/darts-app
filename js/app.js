// Main Application Controller
(function () {
  let matchState = null;
  let selectedMult = 1;
  let modalPlayers = ['Spieler 1', 'Spieler 2'];
  let advanceTimer = null;
  let autoDetectInterval = null;
  let lastAutoDetectTime = 0;

  // DOM Elements
  const navBtns = document.querySelectorAll('.nav-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');
  const playersBoard = document.getElementById('playersBoard');
  const activePlayerName = document.getElementById('activePlayerName');
  const turnTotalBadge = document.getElementById('turnTotalBadge');
  const dartSlots = document.getElementById('dartSlots');
  const checkoutBox = document.getElementById('checkoutBox');
  const checkoutPath = document.getElementById('checkoutPath');
  const matchModeBadge = document.getElementById('matchModeBadge');
  const matchRoundBadge = document.getElementById('matchRoundBadge');
  const throwLog = document.getElementById('throwLog');
  const quickKeypad = document.getElementById('quickKeypad');

  // Navigation
  navBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      navBtns.forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      tabPanels.forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      if (btn.dataset.tab === 'stats') renderStats();
    });
  });

  // Sound toggle
  const toggleSoundBtn = document.getElementById('toggleSoundBtn');
  toggleSoundBtn.addEventListener('click', () => {
    const on = window.DartsAudio.toggle();
    toggleSoundBtn.textContent = on ? '🔊 Caller: An' : '🔇 Caller: Aus';
  });

  // Quick Keypad
  function buildKeypad() {
    let html = '';
    for (let i = 1; i <= 20; i++) {
      html += `<button class="key-btn" data-base="${i}">${i}</button>`;
    }
    html += `<button class="key-btn" data-base="25">25</button>`;
    html += `<button class="key-btn" data-base="50">BULL</button>`;
    html += `<button class="key-btn" data-base="0">MISS</button>`;
    quickKeypad.innerHTML = html;

    quickKeypad.addEventListener('click', (e) => {
      const btn = e.target.closest('.key-btn');
      if (!btn) return;
      const base = parseInt(btn.dataset.base, 10);
      const mult = base === 0 ? 0 : base === 25 ? 1 : base === 50 ? 2 : selectedMult;
      handleThrow(window.DartsEngine.makeHit(base, mult));
    });
  }

  document.querySelectorAll('.mult-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.mult-pill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      selectedMult = parseInt(pill.dataset.mult, 10);
    });
  });

  // Throw handling
  function handleThrow(hit) {
    if (!matchState || matchState.winner) return;
    window.DartsAudio.playThud();

    const activePlayer = matchState.players[matchState.activeIndex];
    const prevScore = activePlayer.score;
    const res = window.DartsEngine.throwDart(matchState, hit);

    if (res.event === 'bust') {
      window.DartsAudio.playBust();
      window.DartsAudio.speak('Bust!');
      recordTurnAndAdvance(activePlayer.name, 0, matchState.currentTurnDarts.length, prevScore <= 170, false);
    } else if (res.event === 'win') {
      window.DartsAudio.playWin();
      window.DartsAudio.speak(`Game Shot! ${matchState.winner} gewinnt!`);
      const turnPts = matchState.currentTurnDarts.reduce((s, d) => s + d.score, 0);
      window.DartsStorage.recordTurnStats(activePlayer.name, turnPts, matchState.currentTurnDarts.length, true, true);
      window.DartsStorage.recordMatchResult(
        matchState.mode,
        matchState.players.map((p) => p.name),
        matchState.winner
      );
    } else if (res.autoAdvance) {
      const turnPts = matchState.currentTurnDarts.reduce((s, d) => s + d.score, 0);
      if (turnPts === 180) window.DartsAudio.speak('Hundertachtzig!');
      else if (turnPts >= 100) window.DartsAudio.speak(`${turnPts}`);
      recordTurnAndAdvance(activePlayer.name, turnPts, 3, prevScore <= 170, false);
    }

    renderMatch();
  }

  function recordTurnAndAdvance(name, pts, darts, chkAttempt, chkHit) {
    window.DartsStorage.recordTurnStats(name, pts, darts, chkAttempt, chkHit);
    clearTimeout(advanceTimer);
    advanceTimer = setTimeout(() => {
      if (!matchState.winner) {
        window.DartsEngine.nextTurn(matchState);
        window.DartsBoardUI.clearPins();
        renderMatch();
      }
    }, 650);
  }

  document.getElementById('undoDartBtn').addEventListener('click', () => {
    if (!matchState) return;
    clearTimeout(advanceTimer);
    window.DartsEngine.undoLastDart(matchState);
    renderMatch();
  });

  document.getElementById('nextTurnBtn').addEventListener('click', () => {
    if (!matchState || matchState.winner) return;
    clearTimeout(advanceTimer);
    const activePlayer = matchState.players[matchState.activeIndex];
    const turnPts = matchState.currentTurnDarts.reduce((s, d) => s + d.score, 0);
    if (matchState.currentTurnDarts.length > 0) {
      window.DartsStorage.recordTurnStats(activePlayer.name, turnPts, matchState.currentTurnDarts.length, false, false);
    }
    window.DartsEngine.nextTurn(matchState);
    window.DartsBoardUI.clearPins();
    renderMatch();
  });

  function renderMatch() {
    if (!matchState) return;
    const modeLabel = matchState.isX01
      ? `${matchState.mode} ${matchState.doubleOut ? 'Double-Out' : 'Straight-Out'}`
      : matchState.mode.toUpperCase();
    matchModeBadge.textContent = modeLabel;
    matchRoundBadge.textContent = `Runde ${matchState.round}`;

    playersBoard.innerHTML = matchState.players
      .map((p, idx) => {
        const isActive = idx === matchState.activeIndex && !matchState.winner;
        const isWinner = matchState.winner === p.name;
        const avg = p.dartsThrown > 0 ? ((p.pointsScored / p.dartsThrown) * 3).toFixed(1) : '0.0';
        let subInfo = `Ø ${avg} • ${p.dartsThrown} Darts`;
        if (matchState.mode === 'clock') {
          subInfo = `Ziel: ${p.clockTarget <= 20 ? p.clockTarget : 'BULL'}`;
        } else if (matchState.mode === 'cricket') {
          const marksStr = [20, 19, 18, 17, 16, 15, 25]
            .map((t) => {
              const m = p.cricketMarks[t] || 0;
              const sym = m === 0 ? '·' : m === 1 ? '/' : m === 2 ? 'X' : '⦻';
              return `${t === 25 ? 'B' : t}:${sym}`;
            })
            .join(' ');
          subInfo = `<span style="font-family:monospace;font-size:0.75rem">${marksStr}</span>`;
        }
        return `
          <div class="player-card ${isActive ? 'active' : ''} ${isWinner ? 'winner' : ''}">
            <div class="player-name-row">
              <span class="player-name">${isWinner ? '🏆 ' : ''}${p.name}</span>
            </div>
            <div class="player-score">${p.score}</div>
            <div class="player-meta"><span>${subInfo}</span></div>
          </div>
        `;
      })
      .join('');

    const active = matchState.players[matchState.activeIndex];
    activePlayerName.textContent = matchState.winner ? `🏆 ${matchState.winner} gewinnt!` : active.name;

    const turnPts = matchState.currentTurnDarts.reduce((s, d) => s + d.score, 0);
    turnTotalBadge.textContent = `${turnPts} Pkt`;

    dartSlots.innerHTML = [0, 1, 2]
      .map((i) => {
        const d = matchState.currentTurnDarts[i];
        return d
          ? `<div class="dart-slot">${d.label} <small>(${d.score})</small></div>`
          : `<div class="dart-slot empty">Dart ${i + 1}</div>`;
      })
      .join('');

    // Checkout Assistant
    if (matchState.isX01 && matchState.doubleOut && !matchState.winner) {
      const dartsLeft = 3 - matchState.currentTurnDarts.length;
      const path = window.DartsEngine.getCheckoutSuggestion(active.score, dartsLeft);
      if (path) {
        checkoutBox.classList.remove('hidden');
        checkoutPath.textContent = path.join(' → ');
      } else {
        checkoutBox.classList.add('hidden');
      }
    } else {
      checkoutBox.classList.add('hidden');
    }

    throwLog.innerHTML = matchState.log.map((entry) => `<li>${entry}</li>`).join('');
  }

  // Modal: New Game
  const newGameModal = document.getElementById('newGameModal');
  const playerNameInput = document.getElementById('playerNameInput');
  const selectedPlayersList = document.getElementById('selectedPlayersList');
  const savedPlayersDatalist = document.getElementById('savedPlayersDatalist');

  function renderModalPlayers() {
    selectedPlayersList.innerHTML = modalPlayers
      .map(
        (name, idx) => `
        <span class="player-chip">
          ${name}
          <button data-idx="${idx}" title="Entfernen">✕</button>
        </span>
      `
      )
      .join('');
    savedPlayersDatalist.innerHTML = window.DartsStorage.getSavedPlayerNames()
      .map((n) => `<option value="${n}">`)
      .join('');
  }

  selectedPlayersList.addEventListener('click', (e) => {
    if (e.target.tagName === 'BUTTON') {
      const idx = parseInt(e.target.dataset.idx, 10);
      if (modalPlayers.length > 1) {
        modalPlayers.splice(idx, 1);
        renderModalPlayers();
      }
    }
  });

  document.getElementById('addPlayerBtn').addEventListener('click', () => {
    const val = playerNameInput.value.trim();
    if (val && !modalPlayers.includes(val)) {
      modalPlayers.push(val);
      window.DartsStorage.ensurePlayer(val);
      playerNameInput.value = '';
      renderModalPlayers();
    }
  });

  playerNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('addPlayerBtn').click();
    }
  });

  document.getElementById('newGameModalBtn').addEventListener('click', () => {
    renderModalPlayers();
    newGameModal.classList.remove('hidden');
  });

  document.getElementById('closeModalBtn').addEventListener('click', () => {
    newGameModal.classList.add('hidden');
  });

  document.getElementById('startMatchBtn').addEventListener('click', () => {
    const mode = document.getElementById('gameModeSelect').value;
    const doubleOut = document.getElementById('doubleOutCheck').checked;
    modalPlayers.forEach((n) => window.DartsStorage.ensurePlayer(n));
    matchState = window.DartsEngine.createMatch(mode, modalPlayers, { doubleOut });
    window.DartsBoardUI.clearPins();
    newGameModal.classList.add('hidden');
    renderMatch();
  });

  // Camera Wiring
  const camVideo = document.getElementById('camVideo');
  const camCanvas = document.getElementById('camCanvas');
  const camOverlayHint = document.getElementById('camOverlayHint');
  const camMiniStatus = document.getElementById('camMiniStatus');
  const calibStatusText = document.getElementById('calibStatusText');
  const lastDetectedText = document.getElementById('lastDetectedText');

  const startCamBtn = document.getElementById('startCamBtn');
  const stopCamBtn = document.getElementById('stopCamBtn');
  const demoCamBtn = document.getElementById('demoCamBtn');
  const startCalibBtn = document.getElementById('startCalibBtn');
  const captureBgBtn = document.getElementById('captureBgBtn');
  const detectNowBtn = document.getElementById('detectNowBtn');
  const demoThrowBtn = document.getElementById('demoThrowBtn');

  function setCamUI(active, msg) {
    stopCamBtn.disabled = !active;
    startCalibBtn.disabled = !active;
    captureBgBtn.disabled = !active;
    detectNowBtn.disabled = !active;
    camMiniStatus.textContent = active ? '📷 Kamera: Aktiv' : '📷 Kamera: Aus';
    camMiniStatus.className = `cam-pill ${active ? 'online' : 'offline'}`;
    camOverlayHint.textContent = msg;

    clearInterval(autoDetectInterval);
    if (active) {
      autoDetectInterval = setInterval(() => {
        const autoOn = document.getElementById('autoDetectToggle').checked;
        if (!autoOn || !window.DartsCamera.isCalibrated()) return;
        const now = Date.now();
        if (now - lastAutoDetectTime < 2200) return;
        const sens = parseInt(document.getElementById('sensitivitySlider').value, 10);
        const minArea = parseInt(document.getElementById('minAreaSlider').value, 10);
        const res = window.DartsCamera.detectDart(camCanvas, sens, minArea);
        if (!res.error && res.hit) {
          lastAutoDetectTime = now;
          lastDetectedText.textContent = `🎯 Auto-Erkannt: ${res.hit.label} (${res.hit.score} Pkt)`;
          handleThrow(res.hit);
          window.DartsCamera.captureBackground(camCanvas);
        }
      }, 900);
    }
  }

  startCamBtn.addEventListener('click', () => {
    demoThrowBtn.classList.add('hidden');
    window.DartsCamera.startCamera(camVideo, camCanvas, setCamUI);
  });

  demoCamBtn.addEventListener('click', () => {
    demoThrowBtn.classList.remove('hidden');
    window.DartsCamera.startDemo(camVideo, camCanvas, setCamUI);
  });

  stopCamBtn.addEventListener('click', () => {
    window.DartsCamera.stopCamera();
    demoThrowBtn.classList.add('hidden');
    setCamUI(false, 'Kamera gestoppt.');
  });

  startCalibBtn.addEventListener('click', () => {
    window.DartsCamera.startCalibration();
    calibStatusText.textContent = 'Klicke Punkt 1/4: Oben (20 Double-Ring außen)';
  });

  camCanvas.addEventListener('click', (e) => {
    const rect = camCanvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * camCanvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * camCanvas.height;
    const res = window.DartsCamera.handleCanvasClick(x, y);
    if (res.done) {
      calibStatusText.textContent = '✅ Kalibrierung abgeschlossen! Jetzt „Leere Scheibe merken“ klicken.';
    } else if (res.count > 0) {
      const labels = ['', 'Rechts (6 Double)', 'Unten (3 Double)', 'Links (11 Double)'];
      calibStatusText.textContent = `Punkt ${res.count}/4 gesetzt. Nächster Punkt: ${labels[res.count]}`;
    }
  });

  captureBgBtn.addEventListener('click', () => {
    window.DartsCamera.captureBackground(camCanvas);
    camOverlayHint.textContent = 'Referenzbild gespeichert! Wirf einen Dart und klicke „Dart jetzt erkennen“.';
  });

  demoThrowBtn.addEventListener('click', () => {
    window.DartsCamera.throwDemoDart(camCanvas);
  });

  detectNowBtn.addEventListener('click', () => {
    const sens = parseInt(document.getElementById('sensitivitySlider').value, 10);
    const minArea = parseInt(document.getElementById('minAreaSlider').value, 10);
    const res = window.DartsCamera.detectDart(camCanvas, sens, minArea);
    if (res.error) {
      lastDetectedText.textContent = `⚠️ ${res.error}`;
    } else {
      lastDetectedText.textContent = `🎯 Erkannt: ${res.hit.label} (${res.hit.score} Pkt)`;
      handleThrow(res.hit);
    }
  });

  // Stats Tab
  function renderStats() {
    const leaderboard = window.DartsStorage.getLeaderboard();
    const tbody = document.getElementById('leaderboardBody');
    tbody.innerHTML = leaderboard
      .map((p, idx) => {
        const winRate = p.gamesPlayed > 0 ? Math.round((p.wins / p.gamesPlayed) * 100) : 0;
        const avg = p.totalDarts > 0 ? ((p.totalPoints / p.totalDarts) * 3).toFixed(1) : '0.0';
        const chk = p.checkoutAttempts > 0 ? Math.round((p.checkoutHits / p.checkoutAttempts) * 100) : 0;
        return `
          <tr>
            <td>${idx + 1}</td>
            <td><strong>${p.name}</strong></td>
            <td>${p.gamesPlayed}</td>
            <td>${p.wins}</td>
            <td>${winRate}%</td>
            <td>${avg}</td>
            <td>${p.bestTurn}</td>
            <td>${p.count180}</td>
            <td>${p.count100 + p.count140}</td>
            <td>${chk}%</td>
          </tr>
        `;
      })
      .join('');

    const history = window.DartsStorage.getHistory();
    document.getElementById('matchHistoryList').innerHTML = history
      .map((h) => `<li>🏆 <strong>${h.winner}</strong> gewann <em>${h.mode}</em> gegen ${h.players.join(', ')} (${new Date(h.date).toLocaleDateString('de-DE')})</li>`)
      .join('');
  }

  document.getElementById('exportStatsBtn').addEventListener('click', () => {
    const blob = new Blob([window.DartsStorage.exportJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'darts-statistiken.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('resetStatsBtn').addEventListener('click', () => {
    if (confirm('Wirklich alle gespeicherten Spieler und Statistiken löschen?')) {
      window.DartsStorage.resetAll();
      renderStats();
    }
  });

  // Init
  buildKeypad();
  window.DartsBoardUI.render(document.getElementById('dartboardContainer'), handleThrow);
  modalPlayers.forEach((n) => window.DartsStorage.ensurePlayer(n));
  matchState = window.DartsEngine.createMatch('501', modalPlayers, { doubleOut: true });
  renderMatch();
})();
