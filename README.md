# VEILBREAK 3D

Deterministic 60 Hz 3D fighting game built with Three.js, Vite, and ES modules.

## ▶ Play Now

**Live demo:** https://developer-yash01.github.io/veilbreak-3d/

**Source code:** https://github.com/developer-yash01/veilbreak-3d

Open the live link in a desktop browser (Chrome or Edge recommended). No install needed.

## Team

**Team Name:** TEAM AKATSUKI

**Team Members:**
- YASH RAJ

## Run Locally

```bash
npm install
npm run dev
```

Then open the `localhost` link shown in the terminal. Run the simulation smoke test with `npm test`.

## Special Mechanism: The Domino Protocol (Path A)

### Overview — Fault Line Cascade
One **Perfect Dodge** (`D` dodges `A`'s attack inside the late i-frame/perfect window) triggers a causal 3-step chain reaction across five interconnected systems (**Dodge → Read → Arena/Hazards → Momentum/Veil → Combo/Launch**):

1. **Read Chain (`expose`)**: `A`'s dodged move becomes **EXPOSED** for `480` ticks (`exposedTicks`). While exposed, reusing that move deals `0.6x` damage and suffers `+8` frames of recovery, forcing `A` to vary offense instead of repeating the same poke.
2. **Arena Chain (`edge` or `fault`)**:
   - **Near Boundary** (`<= 1.2 m` from wall): permanently shrinks that side's arena boundary by `0.3 m` for the round, pulsing the OOB wall.
   - **Mid-Stage**: spawns a **Fault Line** floor zone (`radius: 1.0 m`, `ttl: 360` ticks, max `2` active) under `A`. Standing inside a fault halves dodge-charge regeneration (`0.5x`), and any knockdown/launch landing inside deals `+6` bonus damage.
3. **Momentum / Veil Chain (`erupt` or `refund`)**:
   - **In Veil**: the fault/wall point **ERUPTS**, launching `A` (`launch` knock) with `+10` hitstop and resetting `A`'s `comboCount` to `0` so `D` gets a fresh, unscaled juggle combo.
   - **Out of Veil**: `D` refunds `+1` dodge charge and gains `+10` extra momentum toward Veil Awakening.

### Why Outcomes Differ & Affect Future Play
- **Mid-stage vs. Corner**: Mid-stage creates a territorial hazard (`fault`) that slows escape regen and amplifies knockdowns; near the edge tightens the arena (`edge`) on that side permanently for the round.
- **Out of Veil vs. In Veil**: Out of Veil fuels defense and meter (`refund`); in Veil converts a defensive read into an immediate launcher (`erupt`) with fresh combo scaling.

### How to see it in 30 seconds
1. Open **Training Dojo** (or **2P Local Versus** / **Arcade vs AI**) and walk within attack range.
2. Press **`Space + W/S`** just before an incoming hit lands to trigger a **Perfect Dodge** (note: in Training Dojo, use **2P Local Versus** with `J` on P2 + `Space + W` on P1 if you want manual dummy swings).
3. Observe the three situation-dependent Domino outcomes:
   - **Mid-stage (`EXPOSED > FAULT > REFUND`)**: spawns a glowing floor **Fault Line** decal under the attacker (`+6` knockdown/launch dmg, `0.5x` dodge regen), tags them **`EXPOSED`**, and refunds `+1` dodge charge + `+10` momentum.
   - **Near the wall (`EXPOSED > EDGE > REFUND`)**: permanently shrinks that side's arena boundary (`0.3 m`) with a red wall pulse instead of spawning a mid-stage fault.
   - **In Veil (`EXPOSED > FAULT/EDGE > ERUPT`)**: once momentum reaches `100` and Veil activates (in Arcade/Versus), a Perfect Dodge causes the fault or edge to **ERUPT**, launching the attacker with a shockwave and resetting combo scaling.

### Tuning Keys (`TUNING.domino` in `src/config/moves.js`)
- `enabled`, `exposeTicks` (`480`), `exposeDmgMul` (`0.6`), `exposeRecBonus` (`8`)
- `edgeDist` (`1.2`), `edgeShrink` (`0.3`), `faultRadius` (`1.0`), `faultTicks` (`360`), `faultKnockBonusDmg` (`6`), `faultDodgeRegenMul` (`0.5`), `maxFaults` (`2`)
- `refundMomentum` (`10`), `refundDodgeCharges` (`1`), `eruptHitstop` (`10`), `eruptVelY` (`0.38`)

### Code Locations
- Config: `src/config/moves.js` (`TUNING.domino`)
- Core Simulation & Combat: `src/core/sim.js` (`triggerDominoCascade`, `getBoundsX`, `isInFault`, `exposedTicks`), `src/core/combat.js` (fault knockdown bonus, PD hook)
- Presentation & AI: `src/render/vfx.js` (fault crack decals, erupt/edge shockwaves, `DOMINO xN` callout), `src/render/stage.js` (per-side OOB wall pulse), `src/ui/hud.js` (`DOMINO` chain callout + `EXPOSED` badge), `src/audio/audio.js`, `src/ai/ai.js`
