// Full-screen flow UI: Title -> Mode/Difficulty -> Fighter Select (3x2) -> Stage Select -> VS -> Result + Loading

export const CONTROLS_DATA = {
  rows: [
    ['Move Toward / Away', 'D / A', '&rarr; / &larr;'],
    ['Sidestep (with Dodge)', 'W (Far) / S (Near)', '&uarr; (Far) / &darr; (Near)'],
    ['Crouch / Crouch Guard', 'S', '&darr;'],
    ['Punch / Kick / Grab', 'F / G / H', 'J / K / L'],
    ['Dodge (+ direction)', 'Space', 'Shift'],
    ['Fighter Special', 'E', 'O'],
    ['Veil Burst (40 Momentum)', 'Q', 'U'],
    ['Mute / Pause', 'M / Esc', 'M / Esc'],
  ],
  strip: 'P1: A/D move, S crouch, Space + W/S dodge, F/G/H punch/kick/grab, E special, Q Veil Burst  |  P2: arrows, Shift dodge, J/K/L, O, U',
  skillTip: 'Dodge LATE: press Dodge + W/S just before the hit lands',
};

function renderControlsModalRows() {
  return CONTROLS_DATA.rows.map(([action, p1, p2]) =>
    `<tr><td>${escapeHtml(action)}</td><td>${p1}</td><td>${p2}</td></tr>`
  ).join('');
}

function normalizeList(collection) {
  if (!collection) return [];
  return Array.isArray(collection) ? collection : Object.values(collection);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function createMenus(containerEl, opts = {}) {
  const { fighters = null, maps = null, audio = null, onStartMatch = null } = opts;

  const fighterList = normalizeList(fighters);
  const mapList = normalizeList(maps);

  const state = {
    screen: 'loading',
    mode: 'arcade',
    difficulty: 'sharp',
    p0Id: fighterList[0]?.id || 'tarek',
    p1Id: fighterList[1]?.id || fighterList[0]?.id || 'arjun',
    mapId: mapList[0]?.id || 'monsoon',
    activeSlot: 0,
    lastResult: null,
  };

  const portraits = new Map();
  let vsTimer = null;

  containerEl.innerHTML = `
    <section class="menu-screen active" id="scr-loading">
      <div class="title-logo">VEILBREAK 3D</div>
      <div class="title-sub">OUT OF BOUNDS</div>
      <div class="loading-bar-wrap"><div class="loading-bar-fill" id="loadingFill"></div></div>
      <div class="title-press" id="loadingLabel" style="margin-top:16px;font-size:13px;animation:none;">INITIALIZING ARENA...</div>
    </section>

    <section class="menu-screen scanlines" id="scr-title">
      <div class="title-logo">VEILBREAK 3D</div>
      <div class="title-sub">OUT OF BOUNDS</div>
      <div class="title-press">PRESS ENTER OR CLICK TO PLAY</div>
      <div class="menu-actions" style="margin-top:26px;">
        <button class="btn" id="btnTitleControls">Controls</button>
      </div>
    </section>

    <section class="menu-screen" id="scr-mode">
      <h2 class="menu-heading">SELECT MODE</h2>
      <div class="mode-grid">
        <div class="mode-card selected" data-mode="arcade">
          <h3>Arcade vs AI</h3>
          <p>Battle AI challengers across rounds as the ring closes in.</p>
        </div>
        <div class="mode-card" data-mode="versus">
          <h3>2P Local Versus</h3>
          <p>Head-to-head match on one keyboard or two controllers.</p>
        </div>
        <div class="mode-card" data-mode="training">
          <h3>Training Dojo</h3>
          <p>Practice sidestep timing, Perfect Dodge windows, and combos.</p>
        </div>
      </div>

      <div class="diff-row" id="diffRow">
        <button class="btn" data-diff="chill">Chill AI</button>
        <button class="btn active-tab" data-diff="sharp">Sharp AI</button>
        <button class="btn" data-diff="master">Master AI</button>
      </div>

      <div class="menu-actions">
        <button class="btn" id="btnModeBack">Back</button>
        <button class="btn" id="btnModeControls">Controls</button>
        <button class="btn btn-primary" id="btnModeNext">Next: Fighters</button>
      </div>
    </section>

    <section class="menu-screen" id="scr-select">
      <h2 class="menu-heading">SELECT FIGHTERS</h2>
      <div class="select-layout">
        <div>
          <div class="roster-grid" id="rosterGrid"></div>
          <div style="display:flex;gap:10px;margin-top:12px;">
            <button class="btn active-tab" id="btnSlot0">P1 Slot</button>
            <button class="btn" id="btnSlot1">P2 Slot</button>
          </div>
        </div>
        <div class="preview-pane" id="previewPane"></div>
      </div>
      <div class="menu-actions">
        <button class="btn" id="btnSelectBack">Back</button>
        <button class="btn btn-primary" id="btnSelectNext">Next: Stage</button>
      </div>
    </section>

    <section class="menu-screen" id="scr-stage">
      <h2 class="menu-heading">SELECT STAGE</h2>
      <div class="stage-grid" id="stageGrid"></div>
      <div class="menu-actions">
        <button class="btn" id="btnStageBack">Back</button>
        <button class="btn btn-primary" id="btnStageFight">Fight!</button>
      </div>
    </section>

    <section class="menu-screen transparent-bg scanlines" id="scr-vs">
      <div class="vs-layout" id="vsLayout"></div>
    </section>

    <section class="menu-screen" id="scr-result">
      <div id="resultPortraitWrap" class="result-portrait-wrap"></div>
      <h2 class="menu-heading" id="resultTitle">VICTORY</h2>
      <div id="resultSubtitle" style="font-size:16px;color:#cbd5e1;"></div>
      <div class="result-stats" id="resultStats"></div>
      <div class="menu-actions">
        <button class="btn btn-primary" id="btnRematch">Rematch</button>
        <button class="btn" id="btnChangeFighter">Change Fighter</button>
        <button class="btn" id="btnMainMenu">Main Menu</button>
      </div>
    </section>

    <div class="pause-overlay" id="menuControlsModal">
      <div class="pause-card scanlines">
        <div class="pause-header">
          <h2>CONTROLS</h2>
          <button class="btn btn-primary" id="btnCloseMenuControls">Close</button>
        </div>
        <div class="tip-box">
          <strong>SKILL TIP:</strong> ${escapeHtml(CONTROLS_DATA.skillTip)}.
          Hooks catch one side, roundhouses catch both.
        </div>
        <table class="movelist-table">
          <thead><tr><th>Action</th><th>Player 1</th><th>Player 2</th></tr></thead>
          <tbody>${renderControlsModalRows()}</tbody>
        </table>
      </div>
    </div>
  `;

  const screens = {
    loading: containerEl.querySelector('#scr-loading'),
    title: containerEl.querySelector('#scr-title'),
    mode: containerEl.querySelector('#scr-mode'),
    select: containerEl.querySelector('#scr-select'),
    stage: containerEl.querySelector('#scr-stage'),
    vs: containerEl.querySelector('#scr-vs'),
    result: containerEl.querySelector('#scr-result'),
  };

  function getFighter(id) {
    return fighterList.find((f) => f.id === id) || fighterList[0] || { id: 'tarek', name: 'Tarek', role: 'Fighter', color: '#22d3ee', stats: { spd: 3, pwr: 3, rng: 3, rec: 3 }, special: { name: 'Special', desc: '' } };
  }

  function getMap(id) {
    return mapList.find((m) => m.id === id) || mapList[0] || { id: 'monsoon', name: 'Monsoon Overpass', desc: '', hazard: { label: '' } };
  }

  function renderThumbContent(fighter) {
    const url = portraits.get(fighter.id);
    if (url) return `<img src="${url}" alt="${escapeHtml(fighter.name)}" />`;
    return `<span style="font-family:var(--font-display);font-size:20px;font-weight:900;color:${fighter.color || '#22d3ee'};">${escapeHtml((fighter.name || fighter.id).slice(0, 2).toUpperCase())}</span>`;
  }

  function renderRoster() {
    const grid = containerEl.querySelector('#rosterGrid');
    grid.innerHTML = fighterList.map((f) => {
      const isP0 = f.id === state.p0Id;
      const isP1 = f.id === state.p1Id;
      const cls = ['fighter-card', isP0 ? 'p1-pick' : '', isP1 ? 'p2-pick' : ''].filter(Boolean).join(' ');
      return `
        <div class="${cls}" data-fid="${escapeHtml(f.id)}" style="--card-accent:${f.color || '#22d3ee'};">
          <div class="fighter-thumb">${renderThumbContent(f)}</div>
          <div class="fighter-card-name">${escapeHtml(f.name || f.id)}</div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('.fighter-card').forEach((card) => {
      card.addEventListener('click', () => {
        if (audio) audio.playUi('select');
        const fid = card.dataset.fid;
        if (state.activeSlot === 0) state.p0Id = fid;
        else state.p1Id = fid;
        renderRoster();
        renderPreview();
      });
    });
  }

  function renderPreview() {
    const pane = containerEl.querySelector('#previewPane');
    const activeFighter = getFighter(state.activeSlot === 0 ? state.p0Id : state.p1Id);
    const st = activeFighter.stats || { spd: 3, pwr: 3, rng: 3, rec: 3 };
    const sp = activeFighter.special || { name: 'Special', desc: '' };
    const statRows = [
      ['SPD', st.spd],
      ['PWR', st.pwr],
      ['RNG', st.rng],
      ['REC', st.rec],
    ].map(([label, val]) => `
      <div class="stat-row">
        <span>${label}</span>
        <div class="stat-bar"><div class="stat-bar-fill" style="width:${Math.min(100, (val / 5) * 100)}%;background:${activeFighter.color || '#22d3ee'};"></div></div>
        <span>${val}</span>
      </div>
    `).join('');

    pane.innerHTML = `
      <div style="font-size:11px;font-family:var(--font-display);letter-spacing:0.12em;color:${state.activeSlot === 0 ? 'var(--cyan)' : 'var(--red)'};margin-bottom:4px;">
        EDITING ${state.activeSlot === 0 ? 'P1 (YOU)' : 'P2'} &mdash; P1: ${escapeHtml(getFighter(state.p0Id).name)} | P2: ${escapeHtml(getFighter(state.p1Id).name)}
      </div>
      <div class="preview-header">
        <div class="preview-name" style="color:${activeFighter.color || '#fff'};">${escapeHtml(activeFighter.name || activeFighter.id)}</div>
        <div class="preview-role">${escapeHtml(activeFighter.role || '')}</div>
      </div>
      ${statRows}
      <div class="special-box">
        <strong>SPECIAL: ${escapeHtml(sp.name)}</strong>
        <p style="font-size:13px;color:#cbd5e1;">${escapeHtml(sp.desc)}</p>
      </div>
    `;
  }

  function renderStages() {
    const grid = containerEl.querySelector('#stageGrid');
    grid.innerHTML = mapList.map((m) => {
      const sel = m.id === state.mapId ? 'selected' : '';
      return `
        <div class="stage-card ${sel}" data-mid="${escapeHtml(m.id)}">
          <h3>${escapeHtml(m.name || m.id)}</h3>
          <p style="font-size:13px;color:#cbd5e1;line-height:1.4;">${escapeHtml(m.desc || '')}</p>
          <div class="stage-hazard">${escapeHtml(m.hazard?.label || '')}</div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('.stage-card').forEach((card) => {
      card.addEventListener('click', () => {
        if (audio) audio.playUi('select');
        state.mapId = card.dataset.mid;
        renderStages();
      });
    });
  }

  function renderVs() {
    const f0 = getFighter(state.p0Id);
    const f1 = getFighter(state.p1Id);
    const stg = getMap(state.mapId);
    const p0Img = portraits.get(f0.id) ? `<div class="vs-portrait-frame" style="--accent:${f0.color || '#22d3ee'};"><img class="vs-portrait-img" src="${portraits.get(f0.id)}" alt="${escapeHtml(f0.name)}" /></div>` : '';
    const p1Img = portraits.get(f1.id) ? `<div class="vs-portrait-frame p2" style="--accent:${f1.color || '#f43f5e'};"><img class="vs-portrait-img" src="${portraits.get(f1.id)}" alt="${escapeHtml(f1.name)}" /></div>` : '';

    containerEl.querySelector('#vsLayout').innerHTML = `
      <div class="vs-side" style="--accent:${f0.color || '#22d3ee'};">
        ${p0Img}
        <div style="font-size:11px;font-family:var(--font-display);color:var(--cyan);">PLAYER 1</div>
        <div class="preview-name" style="color:${f0.color || '#fff'};">${escapeHtml(f0.name)}</div>
        <div class="preview-role">${escapeHtml(f0.role || '')}</div>
      </div>
      <div>
        <div class="vs-badge">VS</div>
        <div style="text-align:center;font-size:12px;color:#cbd5e1;margin-top:6px;">${escapeHtml(stg.name)}</div>
      </div>
      <div class="vs-side" style="--accent:${f1.color || '#f43f5e'};">
        ${p1Img}
        <div style="font-size:11px;font-family:var(--font-display);color:var(--red);">${state.mode === 'versus' ? 'PLAYER 2' : 'CPU (' + state.difficulty.toUpperCase() + ')'}</div>
        <div class="preview-name" style="color:${f1.color || '#fff'};">${escapeHtml(f1.name)}</div>
        <div class="preview-role">${escapeHtml(f1.role || '')}</div>
      </div>
    `;
  }

  function renderResult(data) {
    const res = data || state.lastResult || {};
    const f0 = getFighter(res.p0Id || state.p0Id);
    const f1 = getFighter(res.p1Id || state.p1Id);
    const st = res.stats || { perfectDodges: [0, 0], spamPunished: [0, 0], maxCombo: [0, 0], damageDealt: [0, 0] };

    const portWrap = containerEl.querySelector('#resultPortraitWrap');
    if (portWrap) {
      const winnerFighters = res.winner === 0 ? [f0] : res.winner === 1 ? [f1] : [f0, f1];
      portWrap.innerHTML = winnerFighters.map((wf) => {
        const url = portraits.get(wf.id);
        const inner = url
          ? `<img src="${url}" alt="${escapeHtml(wf.name)}" />`
          : `<span>${escapeHtml((wf.name || wf.id).slice(0, 2).toUpperCase())}</span>`;
        return `<div class="result-portrait" style="--accent:${wf.color || '#22d3ee'};">${inner}</div>`;
      }).join('');
    }

    const titleEl = containerEl.querySelector('#resultTitle');
    const subEl = containerEl.querySelector('#resultSubtitle');
    if (res.winner === 0) {
      titleEl.textContent = state.mode === 'versus' ? 'PLAYER 1 WINS' : 'YOU WIN!';
      subEl.textContent = `${f0.name} takes the match (${(res.wins || [2, 0])[0]} - ${(res.wins || [2, 0])[1]})`;
    } else if (res.winner === 1) {
      titleEl.textContent = state.mode === 'versus' ? 'PLAYER 2 WINS' : 'DEFEAT';
      subEl.textContent = `${f1.name} takes the match (${(res.wins || [0, 2])[0]} - ${(res.wins || [0, 2])[1]})`;
    } else {
      titleEl.textContent = 'DRAW MATCH';
      subEl.textContent = 'Evenly matched across rounds.';
    }

    containerEl.querySelector('#resultStats').innerHTML = `
      <div class="stat-tile"><div class="val">${st.perfectDodges[0]}</div><div style="font-size:12px;color:#94a3b8;">P1 Perfect Dodges</div></div>
      <div class="stat-tile"><div class="val">${st.perfectDodges[1]}</div><div style="font-size:12px;color:#94a3b8;">P2 Perfect Dodges</div></div>
      <div class="stat-tile"><div class="val">${st.maxCombo[0]} / ${st.maxCombo[1]}</div><div style="font-size:12px;color:#94a3b8;">Max Combo (P1 / P2)</div></div>
      <div class="stat-tile"><div class="val">${st.damageDealt[0]} / ${st.damageDealt[1]}</div><div style="font-size:12px;color:#94a3b8;">Damage Dealt (P1 / P2)</div></div>
    `;
  }

  function showScreen(name, payload = null) {
    if (vsTimer) { clearTimeout(vsTimer); vsTimer = null; }
    state.screen = name;
    Object.entries(screens).forEach(([k, el]) => el.classList.toggle('active', k === name));

    if (name === 'select') {
      renderRoster();
      renderPreview();
    } else if (name === 'stage') {
      renderStages();
    } else if (name === 'vs') {
      renderVs();
      vsTimer = setTimeout(() => {
        if (state.screen !== 'vs') return;
        if (typeof onStartMatch === 'function') {
          onStartMatch({
            mode: state.mode,
            difficulty: state.difficulty,
            p0Id: state.p0Id,
            p1Id: state.p1Id,
            mapId: state.mapId,
          });
        }
      }, 1450);
    } else if (name === 'result') {
      if (payload) state.lastResult = payload;
      renderResult(payload);
    }
  }

  function launchMatchNow() {
    if (audio) { audio.init(); audio.playUi('select'); }
    if (state.mode === 'training') {
      if (typeof onStartMatch === 'function') {
        onStartMatch({
          mode: 'training',
          difficulty: state.difficulty,
          p0Id: state.p0Id,
          p1Id: state.p1Id,
          mapId: state.mapId,
        });
      }
      return;
    }
    showScreen('vs');
  }

  const controlsModal = containerEl.querySelector('#menuControlsModal');
  function setControlsModalOpen(open) {
    if (controlsModal) controlsModal.classList.toggle('open', Boolean(open));
  }

  containerEl.querySelector('#btnTitleControls').addEventListener('click', (e) => {
    e.stopPropagation();
    if (audio) { audio.init(); audio.playUi('select'); }
    setControlsModalOpen(true);
  });
  containerEl.querySelector('#btnModeControls').addEventListener('click', () => {
    if (audio) audio.playUi('select');
    setControlsModalOpen(true);
  });
  containerEl.querySelector('#btnCloseMenuControls').addEventListener('click', () => {
    if (audio) audio.playUi('back');
    setControlsModalOpen(false);
  });
  controlsModal.addEventListener('click', (e) => {
    if (e.target === controlsModal) {
      if (audio) audio.playUi('back');
      setControlsModalOpen(false);
    }
  });

  screens.title.addEventListener('click', () => {
    if (controlsModal.classList.contains('open')) return;
    if (audio) { audio.init(); audio.playUi('select'); audio.setMusicState('menu'); }
    showScreen('mode');
  });

  containerEl.querySelectorAll('.mode-card').forEach((card) => {
    card.addEventListener('click', () => {
      if (audio) { audio.init(); audio.playUi('move'); }
      state.mode = card.dataset.mode;
      containerEl.querySelectorAll('.mode-card').forEach((c) => c.classList.toggle('selected', c === card));
      containerEl.querySelector('#diffRow').style.display = state.mode === 'arcade' ? 'flex' : 'none';
    });
  });

  containerEl.querySelectorAll('[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (audio) audio.playUi('move');
      state.difficulty = btn.dataset.diff;
      containerEl.querySelectorAll('[data-diff]').forEach((b) => b.classList.toggle('active-tab', b === btn));
    });
  });

  containerEl.querySelector('#btnModeBack').addEventListener('click', () => {
    if (audio) audio.playUi('back');
    showScreen('title');
  });
  containerEl.querySelector('#btnModeNext').addEventListener('click', () => {
    if (audio) audio.playUi('select');
    showScreen('select');
  });

  const btnS0 = containerEl.querySelector('#btnSlot0');
  const btnS1 = containerEl.querySelector('#btnSlot1');
  btnS0.addEventListener('click', () => {
    if (audio) audio.playUi('move');
    state.activeSlot = 0;
    btnS0.classList.add('active-tab'); btnS1.classList.remove('active-tab');
    renderPreview();
  });
  btnS1.addEventListener('click', () => {
    if (audio) audio.playUi('move');
    state.activeSlot = 1;
    btnS1.classList.add('active-tab'); btnS0.classList.remove('active-tab');
    renderPreview();
  });

  containerEl.querySelector('#btnSelectBack').addEventListener('click', () => {
    if (audio) audio.playUi('back');
    showScreen('mode');
  });
  containerEl.querySelector('#btnSelectNext').addEventListener('click', () => {
    if (audio) audio.playUi('select');
    showScreen('stage');
  });

  containerEl.querySelector('#btnStageBack').addEventListener('click', () => {
    if (audio) audio.playUi('back');
    showScreen('select');
  });
  containerEl.querySelector('#btnStageFight').addEventListener('click', launchMatchNow);

  containerEl.querySelector('#btnRematch').addEventListener('click', launchMatchNow);
  containerEl.querySelector('#btnChangeFighter').addEventListener('click', () => {
    if (audio) audio.playUi('move');
    showScreen('select');
  });
  containerEl.querySelector('#btnMainMenu').addEventListener('click', () => {
    if (audio) { audio.playUi('back'); audio.setMusicState('menu'); }
    showScreen('title');
  });

  function onKeyDown(e) {
    if (controlsModal && controlsModal.classList.contains('open')) {
      if (e.code === 'Escape') {
        e.preventDefault();
        if (audio) audio.playUi('back');
        setControlsModalOpen(false);
      }
      return;
    }
    if (state.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      if (audio) { audio.init(); audio.playUi('select'); audio.setMusicState('menu'); }
      showScreen('mode');
    }
  }
  window.addEventListener('keydown', onKeyDown);

  function setLoadingProgress(frac, label = null) {
    const pct = Math.max(0, Math.min(100, Math.round(frac * 100)));
    const fill = containerEl.querySelector('#loadingFill');
    const lbl = containerEl.querySelector('#loadingLabel');
    if (fill) fill.style.width = `${pct}%`;
    if (lbl) lbl.textContent = label || (pct >= 100 ? 'READY' : `LOADING ASSETS... ${pct}%`);
  }

  function setPortrait(fighterId, dataUrl) {
    if (!fighterId || !dataUrl) return;
    portraits.set(fighterId, dataUrl);
    if (state.screen === 'select') renderRoster();
  }

  return {
    showScreen,
    hideAll: () => showScreen('none'),
    getScreen: () => state.screen,
    getSelection: () => ({ ...state }),
    setLoadingProgress,
    setPortrait,
    dispose: () => {
      if (vsTimer) clearTimeout(vsTimer);
      window.removeEventListener('keydown', onKeyDown);
      containerEl.innerHTML = '';
    },
  };
}