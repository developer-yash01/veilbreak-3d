// In-fight DOM HUD, Training Timing Indicator, and Pause/Move-List Overlay (Agent E — synced with sim.js)

import { CONTROLS_DATA } from './menus.js';

const DEFAULT_MOVES_FALLBACK = [
  { id: 'jab', name: 'Jab', input: 'F / J', startup: 10, level: 'mid', track: null, onBlock: -2 },
  { id: 'hook', name: 'Hook', input: 'Fwd + F / J', startup: 14, level: 'mid', track: 'near/far', onBlock: -10 },
  { id: 'kick', name: 'Kick', input: 'G / K', startup: 15, level: 'mid', track: null, onBlock: -9 },
  { id: 'roundhouse', name: 'Roundhouse', input: 'Fwd + G / K', startup: 22, level: 'mid', track: 'both', onBlock: -14 },
  { id: 'lowkick', name: 'Low Kick', input: 'Crouch + G / K', startup: 16, level: 'low', track: null, onBlock: -13 },
  { id: 'uppercut', name: 'Uppercut', input: 'Crouch + F / J', startup: 18, level: 'mid', track: null, onBlock: -17 },
  { id: 'grab', name: 'Grab', input: 'H / L', startup: 14, level: 'throw', track: null, onBlock: null },
  { id: 'veil_counter', name: 'Veil Counter', input: 'F / J (after PD)', startup: 6, level: 'mid', track: null, onBlock: null },
  { id: 'special', name: 'Fighter Special', input: 'E / O', startup: 'Var', level: 'special', track: 'Var', onBlock: null },
];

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

export function createHud(containerEl, opts = {}) {
  const { moves = null, audio = null, onResume = null, onQuit = null } = opts;
  const moveList = normalizeList(moves).length > 0 ? normalizeList(moves) : DEFAULT_MOVES_FALLBACK;

  containerEl.innerHTML = `
    <div class="hud-root" id="hudRoot">
      <div class="hud-top">
        <div class="hud-fighter p1" id="hudP0">
          <div class="hud-portrait" id="hudPort0"><span class="hud-portrait-fallback">P1</span></div>
          <div class="hud-bars">
            <div class="hud-name-row">
              <span class="hud-fighter-name" id="hudName0">TAREK</span>
              <div class="hud-rounds" id="hudRounds0">
                <span class="round-pip"></span><span class="round-pip"></span>
              </div>
            </div>
            <div class="hp-bar-wrap" id="hpWrap0">
              <div class="hp-trail" id="hpTrail0"></div>
              <div class="hp-fill" id="hpFill0"></div>
            </div>
            <div class="sub-meters">
              <div class="mom-wrap" id="momWrap0">
                <div class="mom-fill" id="momFill0"></div>
                <span class="mom-label" id="momLabel0">MOMENTUM</span>
              </div>
              <div class="dodge-pips" id="dodgePips0">
                <div class="dodge-pip"><div class="dodge-pip-fill"></div></div>
                <div class="dodge-pip"><div class="dodge-pip-fill"></div></div>
                <div class="dodge-pip"><div class="dodge-pip-fill"></div></div>
              </div>
              <div class="burst-badge" id="burstBadge0">BURST</div>
              <div class="exposed-badge" id="exposedBadge0">EXPOSED</div>
            </div>
          </div>
        </div>

        <div class="hud-timer-box">
          <div class="hud-timer-hex" id="hudTimer">60</div>
          <div class="hud-round-label" id="hudRoundText">ROUND 1</div>
          <div class="oob-banner" id="hudOobBanner">OUT OF BOUNDS</div>
        </div>

        <div class="hud-fighter p2" id="hudP1">
          <div class="hud-portrait" id="hudPort1"><span class="hud-portrait-fallback">P2</span></div>
          <div class="hud-bars">
            <div class="hud-name-row">
              <span class="hud-fighter-name" id="hudName1">ARJUN</span>
              <div class="hud-rounds" id="hudRounds1">
                <span class="round-pip"></span><span class="round-pip"></span>
              </div>
            </div>
            <div class="hp-bar-wrap" id="hpWrap1">
              <div class="hp-trail" id="hpTrail1"></div>
              <div class="hp-fill" id="hpFill1"></div>
            </div>
            <div class="sub-meters">
              <div class="mom-wrap" id="momWrap1">
                <div class="mom-fill" id="momFill1"></div>
                <span class="mom-label" id="momLabel1">MOMENTUM</span>
              </div>
              <div class="dodge-pips" id="dodgePips1">
                <div class="dodge-pip"><div class="dodge-pip-fill"></div></div>
                <div class="dodge-pip"><div class="dodge-pip-fill"></div></div>
                <div class="dodge-pip"><div class="dodge-pip-fill"></div></div>
              </div>
              <div class="burst-badge" id="burstBadge1">BURST</div>
              <div class="exposed-badge" id="exposedBadge1">EXPOSED</div>
            </div>
          </div>
        </div>
      </div>

      <div class="hud-mid">
        <div class="hud-callout p1" id="hudCallout0"></div>
        <div class="hud-callout p2" id="hudCallout1"></div>

        <div class="hud-combo p1" id="hudCombo0">
          <span class="combo-num" id="comboNum0">0</span>
          <span class="combo-label">HITS</span>
          <span class="combo-dmg" id="comboDmg0">0 DMG</span>
        </div>

        <div class="hud-combo p2" id="hudCombo1">
          <span class="combo-num" id="comboNum1">0</span>
          <span class="combo-label">HITS</span>
          <span class="combo-dmg" id="comboDmg1">0 DMG</span>
        </div>

        <div class="hud-center-banner" id="hudCenterBanner">ROUND 1</div>
      </div>

      <div class="hud-intro-hint" id="hudIntroHint">
        <div class="hint-tip"><strong>TIP:</strong> ${escapeHtml(CONTROLS_DATA.skillTip)}</div>
        <div class="hint-controls">${escapeHtml(CONTROLS_DATA.strip)}</div>
      </div>

      <div class="hud-training-box" id="hudTrainingBox">
        <span class="training-prompt">Sidestep (<b>Space + W/S</b>) just before the hit &rarr; <b>Perfect Dodge!</b></span>
        <span class="training-badge" id="hudTrainingBadge">READY</span>
      </div>
    </div>

    <div class="pause-overlay" id="hudPauseOverlay">
      <div class="pause-card scanlines">
        <div class="pause-header">
          <h2>PAUSED</h2>
          <div class="menu-actions" style="margin-top:0">
            <button class="btn btn-primary" id="btnPauseResume">Resume</button>
            <button class="btn" id="btnPauseQuit">Quit to Menu</button>
          </div>
        </div>

        <div class="tip-box">
          <strong>SKILL TIP:</strong> Dodge LATE, not early: press Dodge + W/S just before the hit lands.
          Hooks catch one side, roundhouses catch both.
          <br /><strong>DOMINO PROTOCOL:</strong> Perfect Dodge triggers a chain: exposed move, fault line or ring shrink, and an eruption in Veil.
        </div>

        <div class="pause-tabs">
          <button class="btn active-tab" data-ptab="movelist">Move List</button>
          <button class="btn" data-ptab="controls">Controls</button>
          <button class="btn" data-ptab="audio">Audio</button>
        </div>

        <div id="pauseTabBody"></div>
      </div>
    </div>
  `;

  const rootEl = containerEl.querySelector('#hudRoot');
  const timerEl = containerEl.querySelector('#hudTimer');
  const roundTextEl = containerEl.querySelector('#hudRoundText');
  const oobBannerEl = containerEl.querySelector('#hudOobBanner');
  const centerBannerEl = containerEl.querySelector('#hudCenterBanner');
  const introHintEl = containerEl.querySelector('#hudIntroHint');
  const trainingBoxEl = containerEl.querySelector('#hudTrainingBox');
  const trainingBadgeEl = containerEl.querySelector('#hudTrainingBadge');
  const pauseOverlayEl = containerEl.querySelector('#hudPauseOverlay');
  const pauseTabBodyEl = containerEl.querySelector('#pauseTabBody');

  const sideEls = [0, 1].map((s) => ({
    root: containerEl.querySelector(`#hudP${s}`),
    portrait: containerEl.querySelector(`#hudPort${s}`),
    name: containerEl.querySelector(`#hudName${s}`),
    rounds: Array.from(containerEl.querySelectorAll(`#hudRounds${s} .round-pip`)),
    hpWrap: containerEl.querySelector(`#hpWrap${s}`),
    hpTrail: containerEl.querySelector(`#hpTrail${s}`),
    hpFill: containerEl.querySelector(`#hpFill${s}`),
    momWrap: containerEl.querySelector(`#momWrap${s}`),
    momFill: containerEl.querySelector(`#momFill${s}`),
    momLabel: containerEl.querySelector(`#momLabel${s}`),
    dodgePips: Array.from(containerEl.querySelectorAll(`#dodgePips${s} .dodge-pip`)),
    dodgeFills: Array.from(containerEl.querySelectorAll(`#dodgePips${s} .dodge-pip-fill`)),
    burstBadge: containerEl.querySelector(`#burstBadge${s}`),
    exposedBadge: containerEl.querySelector(`#exposedBadge${s}`),
    callout: containerEl.querySelector(`#hudCallout${s}`),
    comboWrap: containerEl.querySelector(`#hudCombo${s}`),
    comboNum: containerEl.querySelector(`#comboNum${s}`),
    comboDmg: containerEl.querySelector(`#comboDmg${s}`),
  }));

  const hpVisual = [{ target: 1, trail: 1, hold: 0 }, { target: 1, trail: 1, hold: 0 }];
  const calloutTimers = [0, 0];
  const comboState = [{ hits: 0, dmg: 0, timer: 0 }, { hits: 0, dmg: 0, timer: 0 }];

  const createEmptyStats = () => ({
    perfectDodges: [0, 0],
    spamPunished: [0, 0],
    maxCombo: [0, 0],
    damageDealt: [0, 0],
  });
  let stats = createEmptyStats();

  let centerBannerTimer = 0;
  let introHintTimer = 0;
  let lastPhase = null;
  let isPaused = false;
  let currentPauseTab = 'movelist';

  function renderPauseTab(tab) {
    currentPauseTab = tab;
    pauseOverlayEl.querySelectorAll('[data-ptab]').forEach((b) => {
      b.classList.toggle('active-tab', b.dataset.ptab === tab);
    });

    if (tab === 'movelist') {
      const rows = moveList.map((m) => `
        <tr>
          <td><strong>${escapeHtml(m.name || m.id)}</strong></td>
          <td>${escapeHtml(m.input || '-')}</td>
          <td>${m.startup != null ? escapeHtml(m.startup) + 'f' : 'Var'}</td>
          <td>${escapeHtml((m.level || 'special').toUpperCase())}</td>
          <td>${escapeHtml(m.track ? m.track : 'None')}</td>
          <td>${m.onBlock != null ? (m.onBlock > 0 ? `+${m.onBlock}` : m.onBlock) : '-'}</td>
        </tr>
      `).join('');
      pauseTabBodyEl.innerHTML = `
        <table class="movelist-table">
          <thead><tr><th>Move</th><th>Input</th><th>Startup</th><th>Level</th><th>Tracking</th><th>On Block</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    } else if (tab === 'controls') {
      const ctrlRows = CONTROLS_DATA.rows.map(([action, p1, p2]) =>
        `<tr><td>${escapeHtml(action)}</td><td>${p1}</td><td>${p2}</td></tr>`
      ).join('');
      pauseTabBodyEl.innerHTML = `
        <table class="movelist-table">
          <thead><tr><th>Action</th><th>Player 1</th><th>Player 2</th></tr></thead>
          <tbody>${ctrlRows}</tbody>
        </table>
      `;
    } else if (tab === 'audio') {
      const vols = audio ? audio.getVolumes() : { master: 0.85, music: 0.55, sfx: 0.9, muted: false };
      pauseTabBodyEl.innerHTML = `
        <div style="display:grid; gap:14px; padding:8px 0;">
          <label style="display:flex; justify-content:space-between; gap:16px; align-items:center;">
            <span>Master Volume</span>
            <input type="range" min="0" max="1" step="0.05" value="${vols.master}" data-vol="master" style="width:60%;" />
          </label>
          <label style="display:flex; justify-content:space-between; gap:16px; align-items:center;">
            <span>Music Volume</span>
            <input type="range" min="0" max="1" step="0.05" value="${vols.music}" data-vol="music" style="width:60%;" />
          </label>
          <label style="display:flex; justify-content:space-between; gap:16px; align-items:center;">
            <span>SFX Volume</span>
            <input type="range" min="0" max="1" step="0.05" value="${vols.sfx}" data-vol="sfx" style="width:60%;" />
          </label>
          <div><button class="btn" id="btnPauseMute">${vols.muted ? 'Unmute All (M)' : 'Mute All (M)'}</button></div>
        </div>
      `;
      pauseTabBodyEl.querySelectorAll('input[data-vol]').forEach((inp) => {
        inp.addEventListener('input', () => {
          if (audio) audio.setVolume(inp.dataset.vol, parseFloat(inp.value));
        });
      });
      const muteBtn = pauseTabBodyEl.querySelector('#btnPauseMute');
      if (muteBtn) {
        muteBtn.addEventListener('click', () => {
          if (!audio) return;
          const muted = audio.toggleMute();
          muteBtn.textContent = muted ? 'Unmute All (M)' : 'Mute All (M)';
        });
      }
    }
  }

  pauseOverlayEl.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (audio) audio.playUi('move');
      renderPauseTab(btn.dataset.ptab);
    });
  });

  pauseOverlayEl.querySelector('#btnPauseResume').addEventListener('click', () => {
    if (audio) audio.playUi('select');
    setPaused(false);
    if (typeof onResume === 'function') onResume();
  });

  pauseOverlayEl.querySelector('#btnPauseQuit').addEventListener('click', () => {
    if (audio) audio.playUi('back');
    setPaused(false);
    if (typeof onQuit === 'function') onQuit();
  });

  renderPauseTab('movelist');

  function setVisible(show) { rootEl.classList.toggle('visible', Boolean(show)); }
  function setPaused(paused) {
    isPaused = Boolean(paused);
    pauseOverlayEl.classList.toggle('open', isPaused);
    if (isPaused) renderPauseTab(currentPauseTab);
  }
  function setTrainingMode(active) {
    trainingBoxEl.classList.toggle('active', Boolean(active));
    if (active) {
      trainingBadgeEl.textContent = 'READY';
      trainingBadgeEl.className = 'training-badge';
    }
  }

  function setFightersMeta(f0, f1) {
    const pair = [f0, f1];
    for (let s = 0; s < 2; s++) {
      const def = pair[s];
      if (!def) continue;
      const accent = def.color || (s === 0 ? '#22d3ee' : '#f43f5e');
      sideEls[s].root.style.setProperty('--accent', accent);
      sideEls[s].name.textContent = (def.name || def.id || `P${s + 1}`).toUpperCase();
      if (!sideEls[s].portrait.querySelector('img')) {
        sideEls[s].portrait.innerHTML = `<span class="hud-portrait-fallback">${escapeHtml((def.name || def.id || 'P').slice(0, 2).toUpperCase())}</span>`;
      }
    }
  }

  function setPortrait(side, dataUrl) {
    if ((side !== 0 && side !== 1) || !dataUrl) return;
    sideEls[side].portrait.innerHTML = `<img src="${dataUrl}" alt="Fighter portrait" />`;
  }

  function resetMatchStats() {
    stats = createEmptyStats();
    for (let s = 0; s < 2; s++) {
      hpVisual[s] = { target: 1, trail: 1, hold: 0 };
      comboState[s] = { hits: 0, dmg: 0, timer: 0 };
      sideEls[s].comboWrap.classList.remove('visible');
    }
    introHintTimer = 4.0;
    if (introHintEl) introHintEl.classList.add('visible');
  }

  function showCallout(side, text, color = '#22d3ee') {
    if (side !== 0 && side !== 1) return;
    const el = sideEls[side].callout;
    el.textContent = text;
    el.style.color = color;
    el.style.borderColor = color;
    el.classList.add('show');
    calloutTimers[side] = 1.05;
  }

  function showCenterBanner(text, duration = 1.2, color = '#ffffff') {
    centerBannerEl.textContent = text;
    centerBannerEl.style.color = color;
    centerBannerEl.classList.add('show');
    centerBannerTimer = duration;
  }

  function onEvent(ev) {
    if (!ev || !ev.type) return;
    const side = ev.side ?? 0;

    switch (ev.type) {
      case 'hit':
      case 'counterHit': {
        // sim.js emits ev.side = victim (defender), so attacker = 1 - side
        const atk = side === 0 ? 1 : 0;
        const dmg = Math.round(ev.dmg || 0);
        stats.damageDealt[atk] += dmg;
        comboState[atk].hits += 1;
        comboState[atk].dmg += dmg;
        comboState[atk].timer = 1.4;
        if (comboState[atk].hits > stats.maxCombo[atk]) stats.maxCombo[atk] = comboState[atk].hits;
        if (comboState[atk].hits >= 2) {
          sideEls[atk].comboNum.textContent = String(comboState[atk].hits);
          sideEls[atk].comboDmg.textContent = `${comboState[atk].dmg} DMG`;
          sideEls[atk].comboWrap.classList.add('visible');
        }
        if (ev.type === 'counterHit') showCallout(atk, 'COUNTER HIT!', '#fde047');
        break;
      }
      case 'dodge': {
        if (ev.dodgeTiming && side === 0) {
          trainingBadgeEl.className = `training-badge ${ev.dodgeTiming}`;
          trainingBadgeEl.textContent =
            ev.dodgeTiming === 'perfect' ? 'PERFECT TIMING!'
              : ev.dodgeTiming === 'early' ? 'TOO EARLY' : 'TOO LATE';
        }
        break;
      }
      case 'perfectDodge': {
        if (side === 0 || side === 1) stats.perfectDodges[side] += 1;
        showCallout(side, 'PERFECT DODGE!', '#67e8f9');
        if (side === 0) {
          trainingBadgeEl.className = 'training-badge perfect';
          trainingBadgeEl.textContent = 'PERFECT DODGE!';
        }
        break;
      }
      case 'read': {
        const defender = side === 0 ? 1 : 0;
        stats.spamPunished[defender] += 1;
        showCallout(side, 'READ! -30% DMG', '#fb923c');
        break;
      }
      case 'wallSplat':
        showCallout(side === 0 ? 1 : 0, 'WALL SPLAT!', '#fb7185');
        break;
      case 'burst':
        showCallout(side, 'VEIL BURST!', '#38bdf8');
        break;
      case 'domino': {
        if (Array.isArray(ev.chain) && ev.chain.length > 0) {
          const names = { expose: 'EXPOSED', edge: 'EDGE', fault: 'FAULT', erupt: 'ERUPT', refund: 'REFUND' };
          const chainText = ev.chain.map((c) => names[c] || c.toUpperCase()).join(' > ');
          showCallout(side, `DOMINO x${ev.depth || ev.chain.length}: ${chainText}`, '#fbbf24');
        }
        break;
      }
      case 'veilOn':
        showCallout(side, 'VEIL AWAKENED!', '#fb7185');
        break;
      case 'roundStart': {
        const r = ev.round || 1;
        showCenterBanner(r >= 3 ? 'FINAL ROUND' : `ROUND ${r}`, 1.2, '#67e8f9');
        break;
      }
      case 'ko':
        showCenterBanner('K.O.!', 1.8, '#fb7185');
        break;
      case 'roundEnd': {
        const w = ev.side;
        if (w === 0 || w === 1) showCenterBanner(`P${w + 1} TAKES ROUND`, 1.4, w === 0 ? '#67e8f9' : '#fda4af');
        break;
      }
      default:
        break;
    }
  }

  function update(snapshot, dt = 1 / 60) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);

    if (centerBannerTimer > 0) {
      centerBannerTimer = Math.max(0, centerBannerTimer - safeDt);
      if (centerBannerTimer === 0) centerBannerEl.classList.remove('show');
    }
    if (introHintTimer > 0) {
      introHintTimer = Math.max(0, introHintTimer - safeDt);
      if (introHintTimer === 0 && introHintEl) introHintEl.classList.remove('visible');
    }

    for (let s = 0; s < 2; s++) {
      if (calloutTimers[s] > 0) {
        calloutTimers[s] = Math.max(0, calloutTimers[s] - safeDt);
        if (calloutTimers[s] === 0) sideEls[s].callout.classList.remove('show');
      }
      if (comboState[s].timer > 0) {
        comboState[s].timer = Math.max(0, comboState[s].timer - safeDt);
        if (comboState[s].timer === 0) {
          comboState[s].hits = 0;
          comboState[s].dmg = 0;
          sideEls[s].comboWrap.classList.remove('visible');
        }
      }
    }

    if (!snapshot) return;

    if (lastPhase === 'intro' && snapshot.phase === 'fight') showCenterBanner('FIGHT!', 0.85, '#fde047');
    lastPhase = snapshot.phase;

    const secs = Math.max(0, Math.ceil(snapshot.timer ?? 60));
    timerEl.textContent = String(secs).padStart(2, '0');
    timerEl.classList.toggle('danger', secs <= 10);
    roundTextEl.textContent = `ROUND ${snapshot.round || 1}`;
    oobBannerEl.classList.toggle('active', secs <= 20 || (snapshot.boundMargin || 0) > 0.01);

    const fighters = snapshot.fighters || [];
    const wins = snapshot.wins || [0, 0];

    for (let s = 0; s < 2; s++) {
      const f = fighters[s];
      if (!f) continue;
      const el = sideEls[s];

      const hpRatio = Math.max(0, Math.min(1, (f.hp ?? 200) / Math.max(1, f.maxHp ?? 200)));
      const hv = hpVisual[s];
      if (hpRatio < hv.target - 0.001) hv.hold = 0.5;
      else if (hpRatio > hv.trail) hv.trail = hpRatio;
      hv.target = hpRatio;

      if (hv.hold > 0) hv.hold = Math.max(0, hv.hold - safeDt);
      else if (hv.trail > hv.target) hv.trail = Math.max(hv.target, hv.trail - safeDt * 0.45);

      el.hpFill.style.transform = `scaleX(${hpRatio.toFixed(4)})`;
      el.hpTrail.style.transform = `scaleX(${hv.trail.toFixed(4)})`;
      el.hpWrap.classList.toggle('low', hpRatio < 0.3);

      for (let r = 0; r < el.rounds.length; r++) el.rounds[r].classList.toggle('won', r < (wins[s] || 0));

      const momRatio = f.veil ? 1 : Math.max(0, Math.min(1, (f.momentum ?? 0) / 100));
      el.momFill.style.transform = `scaleX(${momRatio.toFixed(4)})`;
      el.momWrap.classList.toggle('veil-active', Boolean(f.veil));
      el.momLabel.textContent = f.veil ? 'VEIL ACTIVE' : `MOMENTUM ${Math.round(f.momentum ?? 0)}`;

      const charges = Math.max(0, Math.min(3, f.dodgeCharges ?? 3));
      const frac = Math.max(0, Math.min(1, f.dodgeChargeFrac ?? 0));
      for (let p = 0; p < 3; p++) {
        const fill = p < charges ? 1 : p === charges ? frac : 0;
        el.dodgePips[p].classList.toggle('full', p < charges);
        el.dodgeFills[p].style.transform = `scaleX(${fill.toFixed(3)})`;
      }

      const canBurst = Boolean(f.burstReady) && (f.momentum ?? 0) >= 40;
      el.burstBadge.classList.toggle('ready', canBurst);

      if (el.exposedBadge) {
        const expActive = (f.exposedTicks ?? 0) > 0;
        el.exposedBadge.classList.toggle('active', expActive);
        if (expActive && f.exposedMoveId) {
          el.exposedBadge.textContent = `EXPOSED: ${f.exposedMoveId.toUpperCase()}`;
        }
      }

      const opp = fighters[s === 0 ? 1 : 0];
      if (opp && opp.comboCount === 0 && comboState[s].hits > 0 && comboState[s].timer > 0.45) {
        comboState[s].timer = 0.45;
      }
    }
  }

  return {
    setVisible,
    setPaused,
    isPaused: () => isPaused,
    setTrainingMode,
    setFightersMeta,
    setPortrait,
    resetMatchStats,
    getMatchStats: () => ({
      perfectDodges: [...stats.perfectDodges],
      spamPunished: [...stats.spamPunished],
      maxCombo: [...stats.maxCombo],
      damageDealt: [...stats.damageDealt],
    }),
    onEvent,
    update,
    dispose: () => { containerEl.innerHTML = ''; },
  };
}