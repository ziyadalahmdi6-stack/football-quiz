(function () {
  "use strict";

  let room = window.ARCADE_INIT;
  if (!room) return;

  const DEFAULT_SPECS = [
    { idx: 0, len: 3, dir: "v", label: "⬇️ طولية 1 (3)" },
    { idx: 1, len: 2, dir: "v", label: "⬇️ طولية 2 (2)" },
    { idx: 2, len: 2, dir: "v", label: "⬇️ طولية 3 (2)" },
    { idx: 3, len: 3, dir: "h", label: "➡️ عرضية 1 (3)" },
    { idx: 4, len: 2, dir: "h", label: "➡️ عرضية 2 (2)" },
    { idx: 5, len: 2, dir: "h", label: "➡️ عرضية 3 (2)" },
  ];

  const playersEl = document.getElementById("bs-players");
  const eventEl = document.getElementById("bs-event");
  const setupDock = document.getElementById("bs-setup-dock");
  const shipPicker = document.getElementById("bs-ship-picker");
  const oppPanel = document.getElementById("bs-opp-panel");
  const myTitle = document.getElementById("bs-my-title");
  const oppGrid = document.getElementById("bs-opp-grid");
  const myGrid = document.getElementById("bs-my-grid");
  const oppLeftEl = document.getElementById("bs-opp-left");
  const myLeftEl = document.getElementById("bs-my-left");
  const shuffleBtn = document.getElementById("bs-shuffle-btn");
  const clearBtn = document.getElementById("bs-clear-btn");
  const confirmBtn = document.getElementById("bs-confirm-btn");
  const rematchBtn = document.getElementById("bs-rematch-btn");
  const privBar = document.getElementById("bs-priv-bar");
  const privRadarBtn = document.getElementById("bs-priv-radar-btn");
  const privSalvoBtn = document.getElementById("bs-priv-salvo-btn");
  const privRepairBtn = document.getElementById("bs-priv-repair-btn");

  const waitBanner = document.getElementById("arcade-wait-banner");
  const waitCountEl = document.getElementById("wait-player-count");
  const fillBotsBtn = document.getElementById("btn-fill-bots");
  const copyBtn = document.getElementById("copy-room-code-btn");

  let salvoMode = false;
  let selectedShipIdx = 0;
  let hoverCell = null;

  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(copyBtn.dataset.code); } catch (_) {}
      copyBtn.textContent = "✅ تم النسخ!";
      setTimeout(() => (copyBtn.textContent = `📋 نسخ الكود (${copyBtn.dataset.code})`), 1500);
    });
  }
  if (fillBotsBtn) {
    fillBotsBtn.addEventListener("click", async () => {
      const diff = document.getElementById("fill-bot-difficulty")?.value || "medium";
      const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/fill-bots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ difficulty: diff }),
      });
      if (res.ok) { room = await res.json(); renderAll(); }
    });
  }

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function playShotTone(hit) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ac = new Ctx();
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = hit ? "sawtooth" : "sine";
      osc.frequency.setValueAtTime(hit ? 220 : 380, ac.currentTime);
      osc.frequency.exponentialRampToValueAtTime(hit ? 85 : 190, ac.currentTime + 0.18);
      g.gain.setValueAtTime(0.11, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.2);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start();
      osc.stop(ac.currentTime + 0.21);
    } catch (_) {}
  }

  function shipPreviewCells(cell, length, shipDir, gridSize) {
    if (cell === null || cell < 0) return [];
    const r = Math.floor(cell / gridSize);
    const c = cell % gridSize;
    const out = [];
    if (shipDir === "h") {
      const startC = Math.min(c, gridSize - length);
      for (let i = 0; i < length; i++) {
        out.push(r * gridSize + (startC + i));
      }
    } else {
      const startR = Math.min(r, gridSize - length);
      for (let i = 0; i < length; i++) {
        out.push((startR + i) * gridSize + c);
      }
    }
    return out;
  }

  function renderAll() {
    if (waitBanner) waitBanner.classList.toggle("hidden", room.status !== "waiting");
    if (waitCountEl) waitCountEl.textContent = room.players.length;

    const st = room.state || {};
    const phase = st.phase || "setup";
    const gridSize = st.grid_size || 8;
    const readyArr = st.ready || [false, false];
    const myReady = !!readyArr[room.my_seat];
    const fleetSpecs = st.fleet_specs || DEFAULT_SPECS;
    const placedShips = st.placed_ships || [];
    const placedMap = new Map(placedShips.map((s) => [s.idx, s]));

    if (!placedMap.has(selectedShipIdx)) {
      // keep current selected unplaced ship
    } else {
      const nextUnplaced = fleetSpecs.findIndex((sp) => !placedMap.has(sp.idx));
      if (nextUnplaced !== -1) selectedShipIdx = fleetSpecs[nextUnplaced].idx;
    }

    const finished = st.winner_seat !== null && st.winner_seat !== undefined;
    const isMyTurn = room.status === "active" && phase === "playing" && !finished && st.turn_seat === room.my_seat;

    if (playersEl) {
      playersEl.innerHTML = room.players.map((p) => {
        const isTurn = room.status === "active" && phase === "playing" && !finished && st.turn_seat === p.seat;
        const badge = window.roleBadgeHtml ? window.roleBadgeHtml(p.role_badge, p.role_is_gold) : "";
        const stTag = phase === "setup"
          ? ` <span class="badge ${readyArr[p.seat] ? "badge-ok" : "badge-category"}">${readyArr[p.seat] ? "✅ جاهز" : "⏳ يرتب سفنه"}</span>`
          : "";
        return `
          <div class="xo-p-pill ${isTurn ? "active" : ""}">
            ${p.seat === room.my_seat ? "👤" : (p.is_bot ? "🤖" : "👥")} ${esc(p.username)}${badge}${stTag}
          </div>
        `;
      }).join("");
    }

    if (eventEl) eventEl.textContent = st.last_event || "بانتظار اكتمال اللاعبين...";

    const inSetup = room.status === "active" && phase === "setup";
    if (setupDock) setupDock.classList.toggle("hidden", !(inSetup && !myReady));
    if (oppPanel) oppPanel.classList.toggle("hidden", inSetup);
    if (myTitle) {
      myTitle.textContent = inSetup
        ? (myReady ? "✅ تم تأكيد أسطولك — بانتظار الخصم" : "🛡️ اضغط على الخريطة لوضع سفنك (3 بالطول + 3 بالعرض)")
        : "🛡️ أسطولك البحري";
    }

    if (shipPicker && inSetup && !myReady) {
      shipPicker.innerHTML = fleetSpecs.map((spec) => {
        const isPlaced = placedMap.has(spec.idx);
        const isSel = selectedShipIdx === spec.idx;
        return `
          <button type="button" class="bs-ship-btn ${isSel ? "is-selected" : ""} ${isPlaced ? "is-placed" : ""}" data-ship-idx="${spec.idx}">
            ${esc(spec.label)} ${isPlaced ? "✅" : ""}
          </button>
        `;
      }).join("");
    }
    if (confirmBtn) {
      confirmBtn.disabled = placedShips.length < fleetSpecs.length || myReady;
    }

    if (oppLeftEl) oppLeftEl.textContent = `${st.opp_ships_left ?? 14} خانة متبقية`;
    if (myLeftEl) myLeftEl.textContent = `${st.my_ships_left ?? 0} خانة سليمة`;

    if (rematchBtn) rematchBtn.classList.toggle("hidden", !(room.status === "active" && finished));

    const isPriv = !!(st.is_privileged && room.status === "active" && phase === "playing" && !finished);
    if (!isPriv || !isMyTurn) salvoMode = false;
    if (privBar) privBar.classList.toggle("hidden", !isPriv);
    if (privSalvoBtn) {
      privSalvoBtn.disabled = !isMyTurn;
      privSalvoBtn.classList.toggle("is-active", salvoMode);
      privSalvoBtn.textContent = salvoMode ? "☄️ اختر هدف القصف الثلاثي!" : "☄️ قصف ثلاثي (3 صواريخ)";
    }

    const oppBoard = st.opp_board || Array(gridSize * gridSize).fill(0);
    const radarSet = new Set(st.radar_marks || []);
    if (oppGrid && !inSetup) {
      oppGrid.style.gridTemplateColumns = `repeat(${gridSize}, minmax(0, 1fr))`;
      oppGrid.innerHTML = oppBoard.map((v, idx) => {
        const isHit = v === 2;
        const isMiss = v === 3;
        const isShownShip = v === 1;
        const isRadar = radarSet.has(idx) && !isHit && !isMiss;
        const cls = [
          "bs-cell",
          isHit ? "is-hit" : isMiss ? "is-miss" : isShownShip ? "is-ship" : "",
          isRadar ? "is-radar" : "",
        ].filter(Boolean).join(" ");
        const icon = isHit ? "💥" : isMiss ? "🌊" : isShownShip ? "🚢" : isRadar ? "🎯" : "";
        const dis = !isMyTurn || isHit || isMiss;
        return `<button type="button" class="${cls}" data-cell="${idx}" ${dis ? "disabled" : ""}>${icon}</button>`;
      }).join("");
    }

    const myBoard = st.my_board || Array(gridSize * gridSize).fill(0);
    const activeSpec = fleetSpecs.find((sp) => sp.idx === selectedShipIdx) || fleetSpecs[0];
    const previewDir = activeSpec ? activeSpec.dir : "v";
    const previewLen = activeSpec ? activeSpec.len : 2;
    const previewSet = inSetup && !myReady && hoverCell !== null
      ? new Set(shipPreviewCells(hoverCell, previewLen, previewDir, gridSize))
      : new Set();
    if (myGrid) {
      myGrid.style.gridTemplateColumns = `repeat(${gridSize}, minmax(0, 1fr))`;
      myGrid.innerHTML = myBoard.map((v, idx) => {
        const isHit = v === 2;
        const isMiss = v === 3;
        const isShip = v === 1;
        const isPrev = previewSet.has(idx);
        const cls = [
          "bs-cell",
          isHit ? "is-hit" : isMiss ? "is-miss" : isShip ? "is-ship" : "",
          isPrev ? "is-preview" : "",
        ].filter(Boolean).join(" ");
        const icon = isHit ? "💥" : isMiss ? "🌊" : isShip ? "🚢" : isPrev ? (previewDir === "h" ? "➡️" : "⬇️") : "";
        const canClickSetup = inSetup && !myReady;
        return `<button type="button" class="${cls}" data-my-cell="${idx}" ${canClickSetup ? "" : "disabled"}>${icon}</button>`;
      }).join("");
    }
  }

  async function sendAction(payload) {
    const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      if (eventEl && data.error) eventEl.textContent = `⚠️ ${data.error}`;
      return;
    }
    room = data;
    renderAll();
  }

  if (shipPicker) {
    shipPicker.addEventListener("click", (e) => {
      const btn = e.target.closest(".bs-ship-btn[data-ship-idx]");
      if (!btn) return;
      selectedShipIdx = Number(btn.dataset.shipIdx);
      renderAll();
    });
  }

  if (myGrid) {
    myGrid.addEventListener("mouseover", (e) => {
      const btn = e.target.closest(".bs-cell[data-my-cell]");
      if (!btn || btn.disabled) return;
      const c = Number(btn.dataset.myCell);
      if (hoverCell !== c) {
        hoverCell = c;
        renderAll();
      }
    });
    myGrid.addEventListener("mouseleave", () => {
      if (hoverCell !== null) { hoverCell = null; renderAll(); }
    });
    myGrid.addEventListener("click", (e) => {
      const btn = e.target.closest(".bs-cell[data-my-cell]");
      if (!btn || btn.disabled) return;
      hoverCell = null;
      sendAction({ type: "place_ship", ship_idx: selectedShipIdx, cell: Number(btn.dataset.myCell) });
    });
  }

  if (oppGrid) {
    oppGrid.addEventListener("click", (e) => {
      const btn = e.target.closest(".bs-cell[data-cell]");
      if (!btn || btn.disabled) return;
      const cell = Number(btn.dataset.cell);
      const actType = salvoMode ? "priv_salvo" : "fire";
      salvoMode = false;
      playShotTone(btn.classList.contains("is-radar"));
      sendAction({ type: actType, cell });
    });
  }

  if (shuffleBtn) shuffleBtn.addEventListener("click", () => sendAction({ type: "shuffle" }));
  if (clearBtn) clearBtn.addEventListener("click", () => sendAction({ type: "clear_ships" }));
  if (confirmBtn) confirmBtn.addEventListener("click", () => sendAction({ type: "confirm_fleet" }));
  if (rematchBtn) rematchBtn.addEventListener("click", () => sendAction({ type: "rematch" }));
  if (privRadarBtn) privRadarBtn.addEventListener("click", () => sendAction({ type: "priv_radar" }));
  if (privRepairBtn) privRepairBtn.addEventListener("click", () => sendAction({ type: "priv_repair" }));
  if (privSalvoBtn) {
    privSalvoBtn.addEventListener("click", () => {
      if (privSalvoBtn.disabled) return;
      salvoMode = !salvoMode;
      renderAll();
    });
  }

  let isBusy = false;
  let lastRenderKey = "";

  renderAll();
  async function bsPollLoop() {
    if (!isBusy) {
      try {
        const res = await fetch(`/api/arcade/${encodeURIComponent(room.room_code)}/state`);
        if (res.ok && !isBusy) {
          const next = await res.json();
          const k = JSON.stringify([next.status, next.players.length, next.state]);
          if (k !== lastRenderKey) {
            lastRenderKey = k;
            room = next;
            renderAll();
          }
        }
      } catch (_) {}
    }
    setTimeout(bsPollLoop, 1400);
  }
  setTimeout(bsPollLoop, 1400);
})();
