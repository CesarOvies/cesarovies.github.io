export const MASCOT_MODES = ['walk', 'jump', 'fly', 'teleport'];

const DEFAULT_OPTIONS = {
  viewportWidth: 1280,
  viewportHeight: 800,
  perchOffsetX: 12,
  perchOffsetY: -4,
  floorPadding: 24,
  wallPadding: 34,
  topPadding: 78,
};

const GRAVITY = 1280;
const WOBBLE_SPEED = 320;
const DETACH_SPEED = 820;
const DETACH_ACCEL = 6500;
const STUN_DURATION = 0.32;
const LANDING_GRACE = 0.55;
const CLICK_DECAY_DURATION = 0.3;
const WALK_SPEED = 320;
const WALK_MAX_TIME = 2.2;
const WALK_CLIMB_DIST = 75;
const JUMP_CROUCH_DURATION = 0.13;
const JUMP_LAND_DURATION = 0.09;
const FLY_LIFTOFF_DURATION = 0.14;
const FLY_ESCALATE_TIME = 1.6;
const FLY_MAX_TIME = 2.6;
const TELEPORT_OUT_DURATION = 0.42;
const TELEPORT_IN_DURATION = 0.42;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function damp(a, b, lambda, dt) {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

function easeOutCubic(t) {
  const u = 1 - t;
  return 1 - u * u * u;
}

function easeInCubic(t) {
  return t * t * t;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function normalizeAngle(a) {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = t - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

function isValidMode(mode) {
  return MASCOT_MODES.includes(mode);
}

function copyPortal(p) {
  return p ? { x: p.x, y: p.y, progress: p.progress } : null;
}

export function createMascotSimulation(options = {}) {
  const cfg = {
    viewportWidth: Number.isFinite(options.viewportWidth) && options.viewportWidth > 0
      ? options.viewportWidth : DEFAULT_OPTIONS.viewportWidth,
    viewportHeight: Number.isFinite(options.viewportHeight) && options.viewportHeight > 0
      ? options.viewportHeight : DEFAULT_OPTIONS.viewportHeight,
    perchOffsetX: Number.isFinite(options.perchOffsetX)
      ? options.perchOffsetX : DEFAULT_OPTIONS.perchOffsetX,
    perchOffsetY: Number.isFinite(options.perchOffsetY)
      ? options.perchOffsetY : DEFAULT_OPTIONS.perchOffsetY,
    floorPadding: Number.isFinite(options.floorPadding) && options.floorPadding >= 0
      ? options.floorPadding : DEFAULT_OPTIONS.floorPadding,
    wallPadding: Number.isFinite(options.wallPadding) && options.wallPadding >= 0
      ? options.wallPadding : DEFAULT_OPTIONS.wallPadding,
    topPadding: Number.isFinite(options.topPadding) && options.topPadding >= 0
      ? options.topPadding : DEFAULT_OPTIONS.topPadding,
  };

  let viewportWidth = cfg.viewportWidth;
  let viewportHeight = cfg.viewportHeight;
  let topY = Math.min(cfg.topPadding, viewportHeight * 0.35);
  let groundY = Math.max(topY, viewportHeight - cfg.floorPadding);
  let maxX = Math.max(cfg.wallPadding, viewportWidth - cfg.wallPadding);

  // Core spatial state
  let x = maxX * 0.5;
  let y = groundY * 0.5;
  let z = 0;
  let vx = 0;
  let vy = 0;
  let vz = 0;

  // Pose / visual state
  let state = 'seated';
  let nextMode = 'walk';
  let stateTime = 0;
  let facing = 1;
  let targetFacing = 1;
  let tiltX = 0;
  let tiltY = 0;
  let spinZ = 0;
  let squashX = 1;
  let squashY = 1;

  // Cursor / perch state
  let cursorX = viewportWidth * 0.5;
  let cursorY = viewportHeight * 0.5;
  let perchX = clamp(cursorX + cfg.perchOffsetX, cfg.wallPadding, maxX);
  let perchY = clamp(cursorY + cfg.perchOffsetY, topY, groundY);
  let cursorPresent = true;
  let initialized = false;
  let hasPrevCursor = false;
  let lastCursorMs = 0;
  let simClockMs = 0;
  let simTime = 0;
  let timeSinceCursorMove = 0;

  // Smoothed cursor kinematics + pending burst peaks between step() ticks
  let cvx = 0;
  let cvy = 0;
  let cax = 0;
  let cay = 0;
  let pendingSpeed = 0;
  let pendingAccel = 0;
  let pendingVx = 0;
  let pendingVy = 0;

  // Ground / balance / impulses
  let onGround = false;
  let balanceStress = 0;
  let wobbleAmount = 0;
  let clickImpulse = 0;
  let landingGrace = 0;

  // Mode-specific fields
  let walkPhase = 0;
  let jumpProgress = 0;
  let portalOrigin = null;
  let portalTarget = null;
  let jetpackActive = false;

  // Internal sub-state helpers
  let fallBounced = false;
  let tumbleSpinRate = 0;

  let walkPhaseName = 'march';
  let walkElapsed = 0;
  let climbStartX = 0;
  let climbStartY = 0;
  let climbDuration = 0.5;
  let climbElapsed = 0;

  let jumpSubState = 'crouch';
  let jumpSubTime = 0;
  let hopIndex = 0;
  let hopCount = 1;
  let hopStartX = 0;
  let hopStartY = 0;
  let hopTargetX = 0;
  let hopTargetY = 0;
  let hopDuration = 0.48;
  let hopArcHeight = 120;
  let hopFlip = false;
  let hopStartSpin = 0;

  let tpOriginX = 0;
  let tpOriginY = 0;
  let tpStartSpin = 0;

  // Shuffle-bag selector (even distribution, no consecutive repeats)
  let modeBag = [];
  let lastBagMode = null;

  function recomputeBounds() {
    topY = Math.min(cfg.topPadding, viewportHeight * 0.35);
    groundY = Math.max(topY, viewportHeight - cfg.floorPadding);
    maxX = Math.max(cfg.wallPadding, viewportWidth - cfg.wallPadding);
    perchX = clamp(cursorX + cfg.perchOffsetX, cfg.wallPadding, maxX);
    perchY = clamp(cursorY + cfg.perchOffsetY, topY, groundY);
  }

  function refillBag() {
    const bag = MASCOT_MODES.slice();
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = bag[i];
      bag[i] = bag[j];
      bag[j] = tmp;
    }
    if (bag.length > 1 && bag[bag.length - 1] === lastBagMode) {
      const swapIdx = Math.floor(Math.random() * (bag.length - 1));
      const tmp = bag[bag.length - 1];
      bag[bag.length - 1] = bag[swapIdx];
      bag[swapIdx] = tmp;
    }
    modeBag = bag;
  }

  function drawNextMode() {
    if (modeBag.length === 0) refillBag();
    const mode = modeBag.pop();
    lastBagMode = mode;
    return mode;
  }

  function enterSeated() {
    state = 'seated';
    stateTime = 0;
    x = perchX;
    y = perchY;
    z = 0;
    vx = 0;
    vy = 0;
    vz = 0;
    onGround = y >= groundY - 0.5;
    landingGrace = LANDING_GRACE;
    jetpackActive = false;
    portalOrigin = null;
    portalTarget = null;
    balanceStress = 0;
    wobbleAmount = 0;
    jumpProgress = 0;
    walkPhase = 0;
    pendingSpeed = 0;
    pendingAccel = 0;
    pendingVx = 0;
    pendingVy = 0;
    spinZ = 0;
    tiltX = 0;
    tiltY = 0;
    squashX = 1.18;
    squashY = 0.84;
  }

  function enterFalling(initVx, initVy, forcedMode) {
    state = 'falling';
    stateTime = 0;
    onGround = false;
    fallBounced = false;
    jetpackActive = false;
    portalOrigin = null;
    portalTarget = null;
    balanceStress = 0;
    wobbleAmount = 0;
    landingGrace = 0;
    jumpProgress = 0;
    walkPhase = 0;
    pendingSpeed = 0;
    pendingAccel = 0;
    pendingVx = 0;
    pendingVy = 0;

    vx = clamp(initVx, -360, 360);
    vy = clamp(initVy, -280, 120);
    vz = 0;

    if (isValidMode(forcedMode)) {
      nextMode = forcedMode;
      lastBagMode = forcedMode;
    } else {
      nextMode = drawNextMode();
    }

    const dir = vx >= 0 ? 1 : -1;
    targetFacing = Math.abs(vx) > 10 ? dir : targetFacing;
    tumbleSpinRate = dir * clamp(1.8 + Math.abs(vx) * 0.0045, 1.8, 3.4);
    squashX = 0.88;
    squashY = 1.14;
  }

  function beginHop() {
    jumpSubState = 'crouch';
    jumpSubTime = 0;
    hopStartX = x;
    hopStartY = y;
    jumpProgress = 0;
    targetFacing = perchX >= x ? 1 : -1;
    hopStartSpin = 0;
    spinZ = 0;
  }

  function launchHop() {
    jumpSubState = 'air';
    jumpSubTime = 0;
    hopStartX = x;
    hopStartY = y;
    onGround = false;

    const remaining = Math.max(1, hopCount - hopIndex);
    const isFinal = remaining === 1;
    hopTargetX = isFinal
      ? perchX
      : clamp(lerp(x, perchX, 1 / remaining), cfg.wallPadding, maxX);
    hopTargetY = isFinal ? perchY : groundY;

    const dx = hopTargetX - hopStartX;
    const dy = hopTargetY - hopStartY;
    const dist = Math.hypot(dx, dy);

    hopDuration = isFinal
      ? clamp(0.46 + dist * 0.00045, 0.46, 0.66)
      : clamp(0.38 + Math.abs(dx) * 0.0005, 0.38, 0.56);
    hopArcHeight = isFinal
      ? clamp(Math.max(95, Math.abs(dy) * 0.55 + dist * 0.16), 95, 240)
      : clamp(Math.max(85, Math.abs(dx) * 0.32), 85, 190);
    hopFlip = isFinal && hopArcHeight >= 155;
    hopStartSpin = 0;
    targetFacing = dx >= 0 ? 1 : -1;
    squashX = 0.78;
    squashY = 1.28;
  }

  function enterMode(mode) {
    stateTime = 0;
    jetpackActive = false;
    portalOrigin = null;
    portalTarget = null;
    jumpProgress = 0;
    walkPhase = 0;
    vx = 0;
    vy = 0;
    vz = 0;

    if (mode === 'walk') {
      state = 'walk';
      walkPhaseName = 'march';
      walkElapsed = 0;
      climbElapsed = 0;
      y = groundY;
      z = 0;
      onGround = true;
      spinZ = 0;
      tiltX = 0;
      tiltY = 0;
      targetFacing = perchX >= x ? 1 : -1;
    } else if (mode === 'jump') {
      state = 'jump';
      const dx = Math.abs(perchX - x);
      hopCount = dx < 240 ? 1 : dx < 520 ? 2 : 3;
      hopIndex = 0;
      y = groundY;
      z = 0;
      onGround = true;
      beginHop();
    } else if (mode === 'fly') {
      state = 'fly';
      jetpackActive = true;
      onGround = false;
      vy = -260;
      vx = clamp((perchX - x) * 0.8, -220, 220);
      vz = 90;
      squashX = 0.84;
      squashY = 1.2;
      targetFacing = perchX >= x ? 1 : -1;
    } else {
      state = 'teleport_out';
      tpOriginX = x;
      tpOriginY = y;
      tpStartSpin = 0;
      spinZ = 0;
      onGround = false;
      portalOrigin = { x: tpOriginX, y: tpOriginY, progress: 0 };
      portalTarget = null;
    }
  }

  function setViewport(w, h) {
    if (Number.isFinite(w) && w > 0) viewportWidth = w;
    if (Number.isFinite(h) && h > 0) viewportHeight = h;
    recomputeBounds();
    if (initialized) {
      x = clamp(x, cfg.wallPadding, maxX);
      y = clamp(y, topY, groundY);
      if (state === 'seated' || state === 'wobble') {
        x = perchX;
        y = perchY;
      } else if (state === 'stunned' || (state === 'walk' && walkPhaseName === 'march')) {
        y = groundY;
        onGround = true;
      }
    }
  }

  function setCursor(nx, ny, nowMs) {
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;

    const prevX = cursorX;
    const prevY = cursorY;
    cursorX = nx;
    cursorY = ny;
    perchX = clamp(cursorX + cfg.perchOffsetX, cfg.wallPadding, maxX);
    perchY = clamp(cursorY + cfg.perchOffsetY, topY, groundY);

    let timeMs;
    if (Number.isFinite(nowMs)) {
      timeMs = nowMs;
    } else if (hasPrevCursor && simClockMs > lastCursorMs) {
      timeMs = simClockMs;
    } else {
      timeMs = lastCursorMs + 16;
    }

    if (!initialized) {
      initialized = true;
      hasPrevCursor = true;
      lastCursorMs = timeMs;
      simClockMs = Math.max(simClockMs, Number.isFinite(nowMs) ? 0 : timeMs);
      cvx = 0;
      cvy = 0;
      cax = 0;
      cay = 0;
      timeSinceCursorMove = 0;
      enterSeated();
      landingGrace = 0;
      squashX = 1;
      squashY = 1;
      return;
    }

    if (hasPrevCursor) {
      const dtSec = clamp((timeMs - lastCursorMs) / 1000, 0.004, 0.25);
      const instVx = (cursorX - prevX) / dtSec;
      const instVy = (cursorY - prevY) / dtSec;
      const prevCvx = cvx;
      const prevCvy = cvy;

      cvx = lerp(cvx, instVx, 0.6);
      cvy = lerp(cvy, instVy, 0.6);
      const instAx = (instVx - prevCvx) / dtSec;
      const instAy = (instVy - prevCvy) / dtSec;
      cax = lerp(cax, instAx, 0.55);
      cay = lerp(cay, instAy, 0.55);

      const instSpeed = Math.hypot(instVx, instVy);
      const instAccel = Math.hypot(instAx, instAy);
      if (instSpeed >= pendingSpeed) {
        pendingSpeed = instSpeed;
        pendingVx = instVx;
        pendingVy = instVy;
      }
      if (instAccel > pendingAccel) {
        pendingAccel = instAccel;
      }
    }

    hasPrevCursor = true;
    lastCursorMs = timeMs;
    timeSinceCursorMove = 0;
  }

  function setCursorPresent(present) {
    cursorPresent = Boolean(present);
    if (!cursorPresent) {
      pendingSpeed = 0;
      pendingAccel = 0;
    }
  }

  function triggerClick() {
    clickImpulse = 1;
    if (initialized && (state === 'seated' || state === 'wobble')) {
      squashX = 1.24;
      squashY = 0.78;
    }
  }

  function forceFall(mode) {
    if (!initialized) {
      initialized = true;
      recomputeBounds();
      x = perchX;
      y = perchY;
      z = 0;
    }
    const initVx = clamp(cvx * 0.32, -360, 360);
    const initVy = clamp(cvy * 0.22 - 110, -280, 120);
    enterFalling(initVx, initVy, mode);
  }

  function stepSeatedOrWobble(dt) {
    const smoothSpeed = Math.hypot(cvx, cvy);
    const smoothAccel = Math.hypot(cax, cay);
    const effSpeed = Math.max(smoothSpeed, pendingSpeed);
    const effAccel = Math.max(smoothAccel, pendingAccel);
    const effVx = pendingSpeed >= smoothSpeed ? pendingVx : cvx;
    const effVy = pendingSpeed >= smoothSpeed ? pendingVy : cvy;

    if (Math.abs(effVx) > 25) {
      targetFacing = effVx >= 0 ? 1 : -1;
    }

    if (
      cursorPresent &&
      landingGrace <= 0 &&
      (effSpeed > DETACH_SPEED || (effSpeed >= WOBBLE_SPEED && effAccel > DETACH_ACCEL) || balanceStress >= 1)
    ) {
      enterFalling(effVx * 0.32, effVy * 0.22 - 110);
      return;
    }

    if (effSpeed >= WOBBLE_SPEED) {
      state = 'wobble';
      const stressRatio = (effSpeed - WOBBLE_SPEED) / (DETACH_SPEED - WOBBLE_SPEED);
      const accelRatio = Math.max(0, effAccel - 2600) / (DETACH_ACCEL - 2600);
      balanceStress = clamp(balanceStress + (stressRatio * 1.45 + accelRatio * 0.85) * dt, 0, 1);
      if (landingGrace <= 0 && balanceStress >= 1) {
        enterFalling(effVx * 0.32, effVy * 0.22 - 110);
        return;
      }
    } else {
      balanceStress = Math.max(0, balanceStress - dt * 1.6);
      if (balanceStress <= 0.04) {
        if (state === 'wobble') {
          state = 'seated';
          stateTime = 0;
        }
      }
    }

    wobbleAmount = clamp(balanceStress, 0, 1);

    // Consume burst peaks after evaluating so one flick doesn't re-trigger after landing
    pendingSpeed = 0;
    pendingAccel = 0;
    pendingVx = 0;
    pendingVy = 0;

    // Follow perch smoothly with playful click bounce
    const bounceY = -Math.sin(clickImpulse * Math.PI) * 8;
    const targetX = perchX;
    const targetY = clamp(perchY + bounceY, topY, groundY);
    const oldX = x;
    const oldY = y;
    x = damp(x, targetX, 28, dt);
    y = damp(y, targetY, 28, dt);
    z = damp(z, clickImpulse * 6, 18, dt);
    vx = dt > 0 ? (x - oldX) / dt : 0;
    vy = dt > 0 ? (y - oldY) / dt : 0;
    vz = 0;
    onGround = y >= groundY - 0.5;

    // Smooth inertial lean, gentle dangling sway, and wobble oscillation (radians)
    const sway = Math.sin(simTime * 2.8) * (0.03 + wobbleAmount * 0.06);
    const wobbleOsc = state === 'wobble' ? Math.sin(simTime * 13) * wobbleAmount * 0.22 : 0;
    const targetTiltX = clamp(cvy * 0.00028, -0.16, 0.16) + clickImpulse * -0.14;
    const targetTiltY = clamp(cvx * 0.00035, -0.22, 0.22);
    const targetSpinZ = clamp(-cvx * 0.0003, -0.18, 0.18) + sway + wobbleOsc;

    tiltX = damp(tiltX, targetTiltX, 11, dt);
    tiltY = damp(tiltY, targetTiltY, 10, dt);
    spinZ = damp(spinZ, targetSpinZ, 12, dt);

    const clickStretch = clickImpulse > 0 ? Math.sin(clickImpulse * Math.PI) * 0.14 : 0;
    squashX = damp(squashX, 1 - clickStretch, 18, dt);
    squashY = damp(squashY, 1 + clickStretch, 18, dt);
  }

  function stepFalling(dt) {
    vy += GRAVITY * dt;
    vx *= Math.exp(-0.35 * dt);
    x += vx * dt;
    y += vy * dt;
    z = damp(z, 0, 8, dt);
    vz = 0;

    // Gentle readable tumble (radians) so face remains recognizable
    spinZ += tumbleSpinRate * dt;
    tiltX = damp(tiltX, clamp(vy * 0.00045, -0.32, 0.32), 8, dt);
    tiltY = damp(tiltY, clamp(vx * 0.0005, -0.26, 0.26), 8, dt);
    squashX = damp(squashX, 0.94, 10, dt);
    squashY = damp(squashY, 1.07, 10, dt);

    // Wall bounces
    if (x < cfg.wallPadding) {
      x = cfg.wallPadding;
      vx = Math.abs(vx) * 0.55;
      tumbleSpinRate = Math.abs(tumbleSpinRate) * 0.85;
      targetFacing = 1;
      squashX = 0.82;
      squashY = 1.2;
    } else if (x > maxX) {
      x = maxX;
      vx = -Math.abs(vx) * 0.55;
      tumbleSpinRate = -Math.abs(tumbleSpinRate) * 0.85;
      targetFacing = -1;
      squashX = 0.82;
      squashY = 1.2;
    }

    // Ceiling clamp
    if (y < topY) {
      y = topY;
      if (vy < 0) vy = Math.abs(vy) * 0.4;
    }

    // Floor bounce & landing into stunned
    if (y >= groundY) {
      y = groundY;
      onGround = true;
      if (!fallBounced && Math.abs(vy) > 130) {
        fallBounced = true;
        vy = -Math.abs(vy) * 0.34;
        vx *= 0.68;
        tumbleSpinRate *= 0.45;
        squashX = 1.28;
        squashY = 0.72;
      } else {
        vx = 0;
        vy = 0;
        z = 0;
        spinZ = normalizeAngle(spinZ);
        squashX = 1.32;
        squashY = 0.68;
        state = 'stunned';
        stateTime = 0;
      }
    } else {
      onGround = false;
    }
  }

  function stepStunned(dt) {
    y = groundY;
    z = 0;
    vx = damp(vx, 0, 18, dt);
    vy = 0;
    vz = 0;
    onGround = true;

    const decay = clamp(1 - stateTime / STUN_DURATION, 0, 1);
    tiltX = damp(tiltX, Math.sin(stateTime * 16) * 0.10 * decay, 12, dt);
    tiltY = damp(tiltY, 0, 12, dt);
    spinZ = damp(spinZ, Math.cos(stateTime * 18) * 0.14 * decay, 12, dt);
    squashX = damp(squashX, 1, 14, dt);
    squashY = damp(squashY, 1, 14, dt);

    if (stateTime >= STUN_DURATION) {
      enterMode(nextMode);
    }
  }

  function stepWalk(dt) {
    if (walkPhaseName === 'march') {
      walkElapsed += dt;
      const dx = perchX - x;
      const absDx = Math.abs(dx);
      const stepDist = WALK_SPEED * dt;

      if (absDx > 1) targetFacing = dx >= 0 ? 1 : -1;

      if (absDx <= stepDist) {
        vx = dx / Math.max(dt, 0.001);
        x = perchX;
      } else {
        vx = targetFacing * WALK_SPEED;
        x += vx * dt;
      }
      x = clamp(x, cfg.wallPadding, maxX);
      y = groundY;
      vy = 0;
      onGround = true;

      walkPhase += dt * 10;
      const bounce = Math.abs(Math.sin(walkPhase));
      z = bounce * 5;
      spinZ = Math.sin(walkPhase) * 0.12;
      tiltX = damp(tiltX, 0.08, 10, dt);
      tiltY = damp(tiltY, targetFacing * 0.20, 10, dt);
      squashX = 1 + Math.cos(walkPhase * 2) * 0.08;
      squashY = 1 - Math.cos(walkPhase * 2) * 0.08;

      if (Math.abs(perchX - x) < WALK_CLIMB_DIST || walkElapsed >= WALK_MAX_TIME) {
        walkPhaseName = 'climb';
        climbElapsed = 0;
        climbStartX = x;
        climbStartY = y;
        const dist = Math.hypot(perchX - x, perchY - y);
        climbDuration = clamp(0.45 + dist * 0.00035, 0.45, 0.65);
        targetFacing = perchX >= x ? 1 : -1;
        squashX = 0.82;
        squashY = 1.22;
      }
      return;
    }

    // Parametric parabolic climb-hop onto live perch (smooth upright arc tilt)
    climbElapsed += dt;
    const t = clamp(climbElapsed / climbDuration, 0, 1);
    const arcHeight = Math.max(70, Math.abs(climbStartY - perchY) * 0.4 + 55);
    const oldX = x;
    const oldY = y;

    x = clamp(lerp(climbStartX, perchX, easeOutCubic(t)), cfg.wallPadding, maxX);
    const rawY = lerp(climbStartY, perchY, t) - Math.sin(t * Math.PI) * arcHeight;
    y = clamp(rawY, topY, groundY);
    z = Math.sin(t * Math.PI) * 18;
    vx = dt > 0 ? (x - oldX) / dt : 0;
    vy = dt > 0 ? (y - oldY) / dt : 0;
    onGround = false;
    jumpProgress = t;
    spinZ = Math.sin(t * Math.PI) * targetFacing * 0.22;
    tiltX = clamp(vy * 0.00035, -0.25, 0.25);
    tiltY = damp(tiltY, targetFacing * 0.16, 10, dt);
    squashX = damp(squashX, 0.92 + Math.abs(vy) * -0.00015, 12, dt);
    squashY = damp(squashY, 1.1 - Math.abs(vy) * -0.00015, 12, dt);

    if (t >= 1) {
      enterSeated();
    }
  }

  function stepJump(dt) {
    jumpSubTime += dt;

    if (jumpSubState === 'crouch') {
      const t = clamp(jumpSubTime / JUMP_CROUCH_DURATION, 0, 1);
      y = hopIndex === 0 ? groundY : hopStartY;
      onGround = y >= groundY - 0.5;
      vx = 0;
      vy = 0;
      z = 0;
      jumpProgress = 0;
      squashX = lerp(1, 1.32, Math.sin(t * Math.PI * 0.5));
      squashY = lerp(1, 0.68, Math.sin(t * Math.PI * 0.5));
      tiltX = lerp(0, 0.18, t);
      spinZ = damp(spinZ, 0, 14, dt);
      if (jumpSubTime >= JUMP_CROUCH_DURATION) {
        launchHop();
      }
      return;
    }

    if (jumpSubState === 'air') {
      const t = clamp(jumpSubTime / hopDuration, 0, 1);
      const isFinal = hopIndex >= hopCount - 1;
      const targetX = isFinal ? perchX : hopTargetX;
      const targetY = isFinal ? perchY : hopTargetY;
      const oldX = x;
      const oldY = y;

      x = clamp(lerp(hopStartX, targetX, t), cfg.wallPadding, maxX);
      const arc = 4 * hopArcHeight * t * (1 - t);
      y = clamp(lerp(hopStartY, targetY, t) - arc, topY, groundY);
      z = Math.sin(t * Math.PI) * (hopFlip ? 28 : 16);
      vx = dt > 0 ? (x - oldX) / dt : 0;
      vy = dt > 0 ? (y - oldY) / dt : 0;
      onGround = false;
      jumpProgress = t;

      if (hopFlip) {
        spinZ = hopStartSpin + targetFacing * easeInOutCubic(t) * Math.PI * 2;
      } else {
        spinZ = Math.sin(t * Math.PI) * targetFacing * 0.22;
      }
      tiltX = clamp(vy * 0.00035, -0.26, 0.26);
      tiltY = clamp(vx * 0.00035, -0.22, 0.22);
      const stretch = Math.sin(t * Math.PI) * 0.16;
      squashX = damp(squashX, 1 - stretch * 0.5, 16, dt);
      squashY = damp(squashY, 1 + stretch, 16, dt);

      if (t >= 1) {
        if (isFinal) {
          enterSeated();
        } else {
          jumpSubState = 'land';
          jumpSubTime = 0;
          y = groundY;
          z = 0;
          vx = 0;
          vy = 0;
          onGround = true;
          spinZ = 0;
          squashX = 1.28;
          squashY = 0.72;
        }
      }
      return;
    }

    // Brief cushioned landing between hops
    y = groundY;
    onGround = true;
    z = 0;
    vx = 0;
    vy = 0;
    jumpProgress = 1;
    squashX = damp(squashX, 1, 16, dt);
    squashY = damp(squashY, 1, 16, dt);
    tiltX = damp(tiltX, 0, 16, dt);
    tiltY = damp(tiltY, 0, 16, dt);
    spinZ = damp(spinZ, 0, 18, dt);

    if (jumpSubTime >= JUMP_LAND_DURATION) {
      hopIndex += 1;
      beginHop();
    }
  }

  function stepFly(dt) {
    jetpackActive = true;
    onGround = false;

    const dx = perchX - x;
    const dy = perchY - y;
    const dist = Math.hypot(dx, dy);

    if (stateTime < FLY_LIFTOFF_DURATION) {
      vy += -1800 * dt;
      vx = damp(vx, clamp(dx * 0.9, -280, 280), 6, dt);
      x = clamp(x + vx * dt, cfg.wallPadding, maxX);
      y = clamp(y + vy * dt, topY, groundY);
      z = damp(z, 20, 12, dt);
      squashX = damp(squashX, 0.86, 14, dt);
      squashY = damp(squashY, 1.18, 14, dt);
      tiltX = damp(tiltX, -0.18, 10, dt);
      spinZ = damp(spinZ, clamp(-vx * 0.0006, -0.26, 0.26), 10, dt);
      return;
    }

    // Smooth spring-damped homing with escalating gain after 1.6s
    const esc = stateTime > FLY_ESCALATE_TIME
      ? clamp((stateTime - FLY_ESCALATE_TIME) / (FLY_MAX_TIME - FLY_ESCALATE_TIME), 0, 1)
      : 0;
    const k = lerp(18, 85, esc);
    const damping = lerp(7.5, 16.5, esc);

    vx += (dx * k - vx * damping) * dt;
    vy += (dy * k - vy * damping) * dt;

    // Gentle max-speed cap early; tighten snap as max time approaches
    const maxSpd = lerp(920, 1600, esc);
    const spd = Math.hypot(vx, vy);
    if (spd > maxSpd && spd > 0) {
      const s = maxSpd / spd;
      vx *= s;
      vy *= s;
    }

    x = clamp(x + vx * dt, cfg.wallPadding, maxX);
    y = clamp(y + vy * dt, topY, groundY);

    if (esc > 0.2) {
      const pull = esc * 0.12;
      x = lerp(x, perchX, pull);
      y = lerp(y, perchY, pull);
    }

    if (Math.abs(vx) > 15) targetFacing = vx >= 0 ? 1 : -1;
    const targetZ = clamp(dist * 0.08 + spd * 0.015, 0, 32) * clamp(dist / 90, 0, 1);
    z = damp(z, targetZ, 10, dt);

    // Smooth aircraft banking roll & forward pitch (radians)
    spinZ = damp(spinZ, clamp(-vx * 0.00065, -0.38, 0.38), 10, dt);
    tiltX = damp(tiltX, clamp(vy * 0.0004 + 0.12, -0.28, 0.32), 10, dt);
    tiltY = damp(tiltY, clamp(vx * 0.00045, -0.28, 0.28), 10, dt);
    squashX = damp(squashX, 0.94, 12, dt);
    squashY = damp(squashY, 1.07, 12, dt);

    const remDist = Math.hypot(perchX - x, perchY - y);
    const curSpd = Math.hypot(vx, vy);
    if ((remDist < 14 && curSpd < 140) || stateTime >= FLY_MAX_TIME) {
      enterSeated();
    }
  }

  function stepTeleportOut() {
    const t = clamp(stateTime / TELEPORT_OUT_DURATION, 0, 1);
    vx = 0;
    vy = 0;
    vz = 0;
    onGround = false;

    portalOrigin = { x: tpOriginX, y: tpOriginY, progress: easeOutCubic(t) };

    const scale = lerp(1, 0.05, easeInCubic(t));
    squashX = scale;
    squashY = scale;
    spinZ = tpStartSpin + easeInCubic(t) * Math.PI * 1.5 * targetFacing;
    tiltX = t * 0.22;
    tiltY = 0;

    const targetThreshold = 0.35 * TELEPORT_OUT_DURATION;
    if (stateTime > targetThreshold) {
      const pt = clamp(
        (stateTime - targetThreshold) / (0.65 * TELEPORT_OUT_DURATION),
        0,
        1
      );
      portalTarget = { x: perchX, y: perchY, progress: easeOutCubic(pt) };
    } else {
      portalTarget = null;
    }

    if (stateTime >= TELEPORT_OUT_DURATION) {
      state = 'teleport_in';
      stateTime = 0;
      x = perchX;
      y = perchY;
      z = 0;
    }
  }

  function stepTeleportIn() {
    const t = clamp(stateTime / TELEPORT_IN_DURATION, 0, 1);
    x = perchX;
    y = perchY;
    z = 0;
    vx = 0;
    vy = 0;
    vz = 0;
    onGround = y >= groundY - 0.5;

    const scale = clamp(easeOutBack(t), 0.05, 1.25);
    squashX = scale;
    squashY = scale;
    spinZ = (1 - easeOutCubic(t)) * -0.65 * targetFacing;
    tiltX = (1 - easeOutCubic(t)) * -0.18;
    tiltY = 0;

    const rem = clamp(1 - t, 0, 1);
    portalOrigin = { x: tpOriginX, y: tpOriginY, progress: rem };
    portalTarget = { x: perchX, y: perchY, progress: rem };

    if (stateTime >= TELEPORT_IN_DURATION) {
      enterSeated();
    }
  }

  function sanitizeState() {
    if (!Number.isFinite(x)) x = perchX;
    if (!Number.isFinite(y)) y = perchY;
    if (!Number.isFinite(z)) z = 0;
    if (!Number.isFinite(vx)) vx = 0;
    if (!Number.isFinite(vy)) vy = 0;
    if (!Number.isFinite(vz)) vz = 0;
    if (!Number.isFinite(tiltX)) tiltX = 0;
    if (!Number.isFinite(tiltY)) tiltY = 0;
    if (!Number.isFinite(spinZ)) spinZ = 0;
    if (!Number.isFinite(squashX)) squashX = 1;
    if (!Number.isFinite(squashY)) squashY = 1;
    if (!Number.isFinite(wobbleAmount)) wobbleAmount = 0;
    if (!Number.isFinite(clickImpulse)) clickImpulse = 0;
    if (!Number.isFinite(walkPhase)) walkPhase = 0;
    if (!Number.isFinite(jumpProgress)) jumpProgress = 0;
    x = clamp(x, cfg.wallPadding, maxX);
    y = clamp(y, topY, groundY);
  }

  function step(rawDt) {
    const dt = Number.isFinite(rawDt) ? clamp(rawDt, 0, 0.05) : 0;
    simClockMs += dt * 1000;
    simTime += dt;

    if (!initialized) return;

    stateTime += dt;
    timeSinceCursorMove += dt;
    clickImpulse = Math.max(0, clickImpulse - dt / CLICK_DECAY_DURATION);
    landingGrace = Math.max(0, landingGrace - dt);
    facing = damp(facing, targetFacing, 9, dt);

    // Decay stale cursor velocity/accel when pointer pauses
    if (timeSinceCursorMove > 0.035) {
      const decayFactor = Math.exp(-16 * dt);
      cvx *= decayFactor;
      cvy *= decayFactor;
      cax *= decayFactor;
      cay *= decayFactor;
      if (Math.hypot(cvx, cvy) < 1) { cvx = 0; cvy = 0; }
      if (Math.hypot(cax, cay) < 5) { cax = 0; cay = 0; }
    }

    switch (state) {
      case 'seated':
      case 'wobble':
        stepSeatedOrWobble(dt);
        break;
      case 'falling':
        stepFalling(dt);
        break;
      case 'stunned':
        stepStunned(dt);
        break;
      case 'walk':
        stepWalk(dt);
        break;
      case 'jump':
        stepJump(dt);
        break;
      case 'fly':
        stepFly(dt);
        break;
      case 'teleport_out':
        stepTeleportOut();
        break;
      case 'teleport_in':
        stepTeleportIn();
        break;
      default:
        enterSeated();
        break;
    }

    sanitizeState();
  }

  function getState() {
    return {
      x,
      y,
      z,
      vx,
      vy,
      vz,
      state,
      nextMode,
      stateTime,
      facing,
      tiltX,
      tiltY,
      spinZ,
      squashX,
      squashY,
      cursorX,
      cursorY,
      perchX,
      perchY,
      onGround,
      groundY,
      wobbleAmount,
      clickImpulse,
      walkPhase,
      jumpProgress,
      portalOrigin: copyPortal(portalOrigin),
      portalTarget: copyPortal(portalTarget),
      jetpackActive,
      initialized,
    };
  }

  return {
    setViewport,
    setCursor,
    setCursorPresent,
    triggerClick,
    forceFall,
    step,
    getState,
  };
}
