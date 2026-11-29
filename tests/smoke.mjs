import assert from 'node:assert/strict';
import { createSim } from '../src/core/sim.js';
import { createAI } from '../src/ai/ai.js';

function inputFrame(moveX = 0, crouch = false, dirZ = 0, action = null) {
  const pressed = {
    punch: false,
    kick: false,
    grab: false,
    dodge: false,
    special: false,
    burst: false,
  };
  if (action && action in pressed) pressed[action] = true;
  return {
    moveX,
    crouch,
    dirZ,
    pressed,
    held: { ...pressed },
  };
}

function assertNoNaN(snap, label) {
  assert.ok(snap && Array.isArray(snap.fighters) && snap.fighters.length === 2, `${label}: invalid snapshot`);
  for (const f of snap.fighters) {
    for (const val of [f.hp, f.maxHp, f.momentum, f.pos.x, f.pos.y, f.pos.z, f.vel.x, f.vel.y, f.vel.z]) {
      assert.ok(Number.isFinite(val), `${label}: non-finite value on ${f.id}`);
    }
  }
}

// 1. Tarek vs Zain scripted 3000-tick smoke run
const sim = createSim({ mode: 'arcade', p0: 'tarek', p1: 'zain', map: 'monsoon', seed: 1337 });

// Verify createSim aliases and snapshot contract
assert.equal(typeof sim.step, 'function');
assert.equal(typeof sim.getSnapshot, 'function');
assert.equal(typeof sim.snapshot, 'function');
assert.equal(typeof sim.tick, 'function');
assert.equal(typeof sim.events, 'function');

const initSnap = sim.snapshot();
for (const key of ['tick', 'phase', 'round', 'timer', 'wins', 'boundMargin', 'timeScale', 'hitStop', 'fighters']) {
  assert.ok(key in initSnap, `snapshot missing top-level field: ${key}`);
}
for (const fKey of [
  'id', 'pos', 'facing', 'state', 'moveId', 'phase', 'moveFrame', 'moveDur',
  'hp', 'maxHp', 'momentum', 'veil', 'dodgeCharges', 'dodgeChargeFrac',
  'dodgeFrame', 'burstReady', 'comboCount',
]) {
  assert.ok(fKey in initSnap.fighters[0], `fighter snapshot missing field: ${fKey}`);
}

const eventCounts = {};
let minHp0 = initSnap.fighters[0].hp;
let minHp1 = initSnap.fighters[1].hp;

for (let t = 0; t < 3000; t++) {
  const snap = sim.getSnapshot();
  const f0 = snap.fighters[0];
  const f1 = snap.fighters[1];
  const dist = Math.hypot(f1.pos.x - f0.pos.x, f1.pos.z - f0.pos.z);

  let in0 = inputFrame(0);
  let in1 = inputFrame(0);

  if (snap.phase === 'fight') {
    const cycle = t % 180;
    if (dist > 1.05) {
      in0 = inputFrame(1);
    } else if (cycle === 10) {
      in0 = inputFrame(0, false, 0, 'punch'); // jab
    } else if (cycle === 35) {
      in0 = inputFrame(0, false, 0, 'kick'); // kick
    } else if (cycle === 65) {
      in0 = inputFrame(1, false, 0, 'punch'); // hook
    } else if (cycle === 95) {
      in0 = inputFrame(0, false, 1, 'dodge'); // side-dodge
    } else if (cycle === 120) {
      in0 = inputFrame(0, false, 0, 'grab'); // grab
    } else if (cycle === 145) {
      in0 = inputFrame(0, false, 0, 'special'); // special
    } else if (cycle === 170) {
      in0 = inputFrame(0, false, 0, 'burst'); // burst (fires when momentum >= 40)
    } else {
      in0 = inputFrame(1);
    }

    // P2 mixes walking in, blocking, dodging, and attacking so block/dodge/hit all trigger
    const p2Cycle = t % 120;
    if (dist > 1.2) {
      in1 = inputFrame(1);
    } else if (p2Cycle < 35) {
      in1 = inputFrame(-1); // guard incoming attacks
    } else if (p2Cycle === 40) {
      in1 = inputFrame(0, false, -1, 'dodge'); // side-dodge
    } else if (p2Cycle === 70) {
      in1 = inputFrame(0, false, 0, 'punch');
    } else if (p2Cycle === 95) {
      in1 = inputFrame(0, false, 0, 'special');
    } else {
      in1 = inputFrame(1);
    }
  }

  const events = sim.step([in0, in1]);
  for (const ev of events) {
    eventCounts[ev.type] = (eventCounts[ev.type] || 0) + 1;
  }

  const post = sim.getSnapshot();
  assertNoNaN(post, `tick ${t}`);
  minHp0 = Math.min(minHp0, post.fighters[0].hp);
  minHp1 = Math.min(minHp1, post.fighters[1].hp);
}

assert.ok(minHp0 < initSnap.fighters[0].hp || minHp1 < initSnap.fighters[1].hp, 'Expected HP to change during match');
for (const required of ['hit', 'block', 'dodge', 'special']) {
  assert.ok((eventCounts[required] || 0) >= 1, `Expected event '${required}' at least once, got counts: ${JSON.stringify(eventCounts)}`);
}

// 2. Determinism check (same seed -> identical JSON snapshot after 600 ticks)
function runDeterministic(seed) {
  const s = createSim({ mode: 'arcade', p0: 'tarek', p1: 'zain', map: 'monsoon', seed });
  const ai0 = createAI({ side: 0, difficulty: 'sharp', seed: 101 });
  const ai1 = createAI({ side: 1, difficulty: 'sharp', seed: 202 });
  for (let i = 0; i < 600; i++) {
    const snap = s.getSnapshot();
    s.step([ai0.getInput(snap), ai1.getInput(snap)]);
  }
  return JSON.stringify(s.getSnapshot());
}

const detA = runDeterministic(4242);
const detB = runDeterministic(4242);
assert.equal(detA, detB, 'Simulation must be deterministic for the same seed');

// 3. All 6 fighters cast their special at least once without error
const roster = ['tarek', 'zain', 'dorian', 'arjun', 'nyxara', 'soraia'];
const specialsCast = [];
for (const fighterId of roster) {
  const s = createSim({ mode: 'training', p0: fighterId, p1: 'tarek', map: 'monsoon', seed: 777 });
  let sawSpecial = false;
  for (let t = 0; t < 240; t++) {
    const snap = s.getSnapshot();
    const f0 = snap.fighters[0];
    const f1 = snap.fighters[1];
    const dist = Math.abs(f1.pos.x - f0.pos.x);
    let in0 = inputFrame(0);
    if (snap.phase === 'fight') {
      in0 = dist > 1.0 ? inputFrame(1) : inputFrame(0, false, 0, 'special');
    }
    const events = s.step([in0, inputFrame(0)]);
    assertNoNaN(s.getSnapshot(), `special-${fighterId}-tick-${t}`);
    if (events.some((e) => e.type === 'special' && e.fighterId === fighterId)) {
      sawSpecial = true;
    }
  }
  assert.ok(sawSpecial, `Fighter ${fighterId} failed to cast special`);
  specialsCast.push(fighterId);
}

// 4. Domino Protocol: Fault Line Cascade in 3 situations
function triggerPerfectDodgeOnce(s, dSide = 0, aSide = 1) {
  let dominoEv = null;
  for (let t = 0; t < 240; t++) {
    const snap = s.getSnapshot();
    const d = snap.fighters[dSide];
    const a = snap.fighters[aSide];
    const dist = Math.hypot(a.pos.x - d.pos.x, a.pos.z - d.pos.z);

    let inD = inputFrame(0);
    let inA = inputFrame(0);

    if (snap.phase === 'fight') {
      if (dist > 1.0) {
        inD = inputFrame(1);
        inA = inputFrame(1);
      } else if (a.state === 'attack' && a.phase === 'startup' && (a.moveDur.startup - a.moveFrame) <= 5) {
        inD = inputFrame(0, false, 1, 'dodge'); // Perfect Dodge timing!
      } else if (a.state === 'idle') {
        inA = inputFrame(0, false, 0, 'punch'); // Jab (10f startup)
      }
    }

    const inputs = dSide === 0 ? [inD, inA] : [inA, inD];
    const evs = s.step(inputs);
    for (const ev of evs) {
      if (ev.type === 'domino' && ev.chain) dominoEv = ev;
    }
    if (dominoEv) return { dominoEv, snap: s.getSnapshot() };
  }
  return { dominoEv, snap: s.getSnapshot() };
}

// 4a. Mid-stage, D not in Veil -> ['expose', 'fault', 'refund']
{
  const sMid = createSim({ mode: 'arcade', p0: 'zain', p1: 'tarek', map: 'monsoon', seed: 101 });
  const { dominoEv, snap } = triggerPerfectDodgeOnce(sMid, 0, 1);
  assert.ok(dominoEv, 'Domino mid-stage: expected summary domino event');
  assert.deepEqual(dominoEv.chain, ['expose', 'fault', 'refund'], `Unexpected mid-stage chain: ${dominoEv.chain}`);
  assert.ok(snap.fighters[1].exposedTicks > 0, 'Domino mid-stage: expected attacker exposedTicks > 0');
  assert.equal(snap.fighters[1].exposedMoveId, 'jab', 'Domino mid-stage: expected exposedMoveId = jab');
  assert.ok(snap.hazards.faults.length >= 1, 'Domino mid-stage: expected fault zone spawned');
}

// 4b. Near the wall, D not in Veil -> ['expose', 'edge', 'refund'] & boundary shrinks
{
  const sWall = createSim({ mode: 'arcade', p0: 'zain', p1: 'tarek', map: 'monsoon', seed: 102 });
  // Walk P0 toward P1 and push P1 near the right wall (x > 4.8) before triggering PD
  for (let t = 0; t < 260; t++) {
    const snap = sWall.getSnapshot();
    const in0 = snap.phase === 'fight' && snap.fighters[1].pos.x < 5.2 ? inputFrame(1) : inputFrame(0);
    sWall.step([in0, inputFrame(0)]);
  }
  const beforeMargin = sWall.getSnapshot().boundMarginRight;
  const { dominoEv, snap } = triggerPerfectDodgeOnce(sWall, 0, 1);
  assert.ok(dominoEv, 'Domino near-wall: expected summary domino event');
  assert.deepEqual(dominoEv.chain, ['expose', 'edge', 'refund'], `Unexpected near-wall chain: ${dominoEv.chain}`);
  assert.ok(snap.boundMarginRight > beforeMargin, 'Domino near-wall: expected right boundary to shrink');
}

// 4c. D in Veil -> ['expose', 'fault'|'edge', 'erupt'] & A is launched
{
  const sVeil = createSim({ mode: 'arcade', p0: 'zain', p1: 'tarek', map: 'monsoon', seed: 103 });
  // Build P0 momentum to 100 via scripted Perfect Dodges until Veil activates, then trigger PD in Veil
  let eruptEv = null;
  let postEruptSnap = null;
  for (let roundTry = 0; roundTry < 6; roundTry++) {
    const { dominoEv, snap } = triggerPerfectDodgeOnce(sVeil, 0, 1);
    assert.ok(dominoEv, 'Domino Veil build: expected domino event');
    if (dominoEv.chain.includes('erupt')) {
      eruptEv = dominoEv;
      postEruptSnap = snap;
      break;
    }
    // Wait out dodge/recovery between PDs
    for (let w = 0; w < 30; w++) sVeil.step([inputFrame(0), inputFrame(0)]);
  }
  assert.ok(eruptEv, 'Domino in-Veil: expected eruption domino event after Veil activation');
  assert.equal(eruptEv.chain[0], 'expose');
  assert.equal(eruptEv.chain[2], 'erupt');
  assert.equal(postEruptSnap.fighters[1].state, 'launched', 'Domino in-Veil: expected attacker to be launched');
}

console.log('SMOKE TEST PASSED');
console.log('Events:', JSON.stringify(eventCounts));
console.log('Specials cast:', specialsCast.join(', '));
console.log('Domino chains verified: mid-stage (expose>fault>refund), near-wall (expose>edge>refund), in-Veil (expose>fault/edge>erupt)');
console.log('Determinism: PASS (600 ticks identical)');
