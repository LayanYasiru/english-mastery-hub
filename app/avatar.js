// Photorealistic Live Video-Call Coach Engine (Maya & Alex)
// Uses pixel-aligned real studio portrait frames (idle, speaking, blink, happy)
// + 60fps natural breathing, blinking, gentle 3D webcam perspective, listening nods & syllable-synced lip-sync!
window.LiveCoachAvatar = (function () {
  let containerEl = null;
  let coachId = "maya"; // "maya" | "alex"
  let currentState = "idle"; // idle | speaking | listening | thinking | happy | encourage
  let rafId = null;

  let startTime = performance.now();
  let nextBlinkAt = performance.now() + 2500;
  let isBlinking = false;
  let blinkPhase = 0;

  let mouseNormX = 0;
  let mouseNormY = 0;
  let smoothX = 0;
  let smoothY = 0;

  let speakOpacity = 0;
  let happyOpacity = 0;
  let lastBoundaryTime = 0;
  let nodImpulse = 0;
  let stateTimer = null;

  const COACHES = {
    maya: {
      name: "Maya",
      role: "Friendly English Coach",
      frames: {
        idle: "assets/maya_idle.jpg",
        speaking: "assets/maya_speaking.jpg",
        blink: "assets/maya_blink.jpg",
        happy: "assets/maya_happy.jpg"
      },
      voiceHint: /zira|aria|jenny|samantha|victoria|female|google us english|susan/i
    },
    alex: {
      name: "Alex",
      role: "Speaking & Career Coach",
      frames: {
        idle: "assets/alex_idle.jpg",
        speaking: "assets/alex_speaking.jpg",
        blink: "assets/alex_blink.jpg",
        happy: "assets/alex_idle.jpg"
      },
      voiceHint: /david|guy|mark|daniel|george|male|alex/i
    }
  };

  function renderStage() {
    if (!containerEl) return;
    const c = COACHES[coachId] || COACHES.maya;
    containerEl.innerHTML = `
      <div id="coachPhotoStage" class="coach-photo-stage">
        <div id="coachMotionRig" class="coach-motion-rig">
          <img id="layerIdle" class="coach-frame-img" src="${c.frames.idle}" alt="${c.name}" draggable="false" />
          <img id="layerSpeaking" class="coach-frame-img coach-overlay-img" src="${c.frames.speaking}" alt="" draggable="false" style="opacity:0" />
          <img id="layerHappy" class="coach-frame-img coach-overlay-img" src="${c.frames.happy}" alt="" draggable="false" style="opacity:0" />
          <img id="layerBlink" class="coach-frame-img coach-overlay-img" src="${c.frames.blink}" alt="" draggable="false" style="opacity:0" />
        </div>
        <div class="coach-vignette"></div>
        <div id="coachWaveBars" class="coach-wave-bars hidden">
          <span></span><span></span><span></span><span></span><span></span>
        </div>
      </div>
    `;
  }

  function tick(now) {
    const t = (now - startTime) / 1000;

    // 1. Natural Randomized Blinking (with occasional realistic double-blink)
    if (!isBlinking && now >= nextBlinkAt && currentState !== "happy") {
      isBlinking = true;
      blinkPhase = 0;
    }
    let blinkOp = 0;
    if (isBlinking) {
      blinkPhase += 0.24;
      blinkOp = Math.sin(Math.min(blinkPhase, Math.PI));
      if (blinkPhase >= Math.PI) {
        isBlinking = false;
        blinkOp = 0;
        const doubleBlink = Math.random() < 0.16;
        nextBlinkAt = now + (doubleBlink ? 240 : 2800 + Math.random() * 3400);
      }
    }
    const blinkEl = document.getElementById("layerBlink");
    if (blinkEl) blinkEl.style.opacity = blinkOp.toFixed(3);

    // 2. Real-Time Syllable-Synced Lip-Sync Cross-Fade
    let targetSpeak = 0;
    if (currentState === "speaking") {
      const sinceBoundary = now - lastBoundaryTime;
      const boundaryBoost = sinceBoundary < 170 ? 0.55 : 0;
      const cadence = (Math.sin(t * 14.5) * 0.5 + 0.5) * (Math.sin(t * 5.8) * 0.35 + 0.65);
      targetSpeak = Math.min(1, 0.12 + cadence * 0.72 + boundaryBoost);
    }
    speakOpacity += (targetSpeak - speakOpacity) * 0.34;
    const speakEl = document.getElementById("layerSpeaking");
    if (speakEl) speakEl.style.opacity = speakOpacity.toFixed(3);

    // 3. Happy / Encouraging Expression Cross-Fade
    let targetHappy = currentState === "happy" ? 1 : currentState === "encourage" ? 0.65 : 0;
    happyOpacity += (targetHappy - happyOpacity) * 0.14;
    const happyEl = document.getElementById("layerHappy");
    if (happyEl) happyEl.style.opacity = happyOpacity.toFixed(3);

    // 4. Natural Human Micro-Motion (Breathing + Subtle 3D Webcam Perspective + Listening Nods)
    smoothX += (mouseNormX - smoothX) * 0.06;
    smoothY += (mouseNormY - smoothY) * 0.06;

    const breathScale = 1.03 + Math.sin(t * 1.55) * 0.008;
    let ty = Math.sin(t * 1.55) * 1.6;
    let tx = Math.sin(t * 0.65) * 1.4 - smoothX * 2.2;
    let rotZ = Math.sin(t * 0.7) * 0.65;
    let rotY = smoothX * 2.6;
    let rotX = -smoothY * 1.8;
    let extraScale = 0;

    if (currentState === "speaking") {
      ty += Math.sin(t * 4.2) * 1.3;
      rotZ = Math.sin(t * 2.1) * 1.1;
    } else if (currentState === "listening") {
      extraScale = 0.028; // Subtle attentive lean-in
      const nod = Math.max(0, Math.sin(t * 3.0));
      ty += nod * 3.6;
      rotX -= nod * 2.4;
    } else if (currentState === "thinking") {
      rotZ = -1.8 + Math.sin(t * 0.9) * 0.5;
      rotY = 3.2;
    } else if (currentState === "happy") {
      extraScale = 0.018;
      ty += Math.sin(t * 6.5) * 2.4;
      rotZ = Math.sin(t * 3.5) * 1.2;
    }

    if (nodImpulse > 0.01) {
      ty += Math.sin(nodImpulse * Math.PI) * 5;
      nodImpulse *= 0.86;
    }

    const rig = document.getElementById("coachMotionRig");
    if (rig) {
      const s = (breathScale + extraScale).toFixed(4);
      rig.style.transform = `perspective(700px) translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${s}) rotateZ(${rotZ.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg)`;
    }

    // 5. Audio Waveform Bars (Visible during speaking / listening)
    const bars = document.getElementById("coachWaveBars");
    if (bars) {
      const active = currentState === "speaking" || currentState === "listening";
      bars.classList.toggle("hidden", !active);
      bars.classList.toggle("wave-listening", currentState === "listening");
      if (active) {
        const spans = bars.querySelectorAll("span");
        spans.forEach((sp, i) => {
          const h = 6 + Math.abs(Math.sin(t * (7 + i * 2.3) + i)) * (currentState === "speaking" ? 18 : 13);
          sp.style.height = `${h.toFixed(1)}px`;
        });
      }
    }

    rafId = requestAnimationFrame(tick);
  }

  function init(elementId, initialCoach) {
    containerEl = document.getElementById(elementId);
    if (initialCoach && COACHES[initialCoach]) coachId = initialCoach;
    renderStage();

    window.addEventListener("mousemove", (e) => {
      mouseNormX = (e.clientX / window.innerWidth) * 2 - 1;
      mouseNormY = (e.clientY / window.innerHeight) * 2 - 1;
    });

    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
  }

  function setCoach(id) {
    if (!COACHES[id]) return;
    coachId = id;
    renderStage();
    triggerNod();
  }

  function setState(newState, autoResetMs) {
    currentState = newState;
    clearTimeout(stateTimer);

    const frame = document.querySelector(".coach-video-frame");
    if (frame) {
      frame.classList.toggle("ring-listening", newState === "listening");
      frame.classList.toggle("ring-speaking", newState === "speaking");
      frame.classList.toggle("ring-happy", newState === "happy");
    }

    if (autoResetMs) {
      stateTimer = setTimeout(() => {
        currentState = "idle";
        if (frame) frame.classList.remove("ring-listening", "ring-speaking", "ring-happy");
        updateStatusPill("idle");
      }, autoResetMs);
    }
    updateStatusPill(newState);
  }

  function updateStatusPill(st) {
    const pill = document.getElementById("coachStatePill");
    if (!pill) return;
    const map = {
      idle: { text: "● Ready to Help", cls: "state-idle" },
      speaking: { text: "🔊 Speaking...", cls: "state-speaking" },
      listening: { text: "🎙️ Listening to You...", cls: "state-listening" },
      thinking: { text: "💭 Thinking...", cls: "state-thinking" },
      happy: { text: "🌟 Awesome Job!", cls: "state-happy" },
      encourage: { text: "💪 Keep Going!", cls: "state-encourage" }
    };
    const info = map[st] || map.idle;
    pill.textContent = info.text;
    pill.className = `coach-state-pill ${info.cls}`;
  }

  function pulseSyllable() {
    lastBoundaryTime = performance.now();
  }

  function triggerNod() {
    nodImpulse = 1.0;
  }

  function getCoachInfo() {
    return COACHES[coachId] || COACHES.maya;
  }

  return {
    init,
    setCoach,
    setState,
    pulseSyllable,
    triggerNod,
    getCoachInfo
  };
})();
