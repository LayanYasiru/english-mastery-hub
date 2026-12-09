// English Mastery Hub — Interactive App Logic
(function () {
  const STORAGE_KEY = "english_mastery_hub_v1";

  const defaultState = {
    activeDay: 1,
    completedDays: [],
    xp: 0,
    streak: 1,
    speechRate: 0.95,
    voiceName: "",
    coach: "maya",
    geminiApiKey: "",
    geminiModel: "gemini-2.5-flash",
    mistakes: [
      { wrong: "I didn't went there.", right: "I didn't go there.", note: "didn't එක්ක verb එකේ base form (go) දාන්න." },
      { wrong: "Let's discuss about the project.", right: "Let's discuss the project.", note: "discuss එක්ක about දාන්නේ නැහැ." }
    ]
  };

  let state = loadState();
  let voices = [];
  let dictationIdx = 0;
  let shadowIdx = 0;
  let twisterIdx = 0;
  let cardIdx = 0;
  let allCards = [];
  let recognition = null;
  let mediaRecorder = null;
  let recordedChunks = [];
  let chatHistory = [];

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...defaultState, ...JSON.parse(raw) } : { ...defaultState };
    } catch {
      return { ...defaultState };
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    renderStats();
  }

  function showToast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.add("hidden"), 2800);
  }

  function addXP(amount) {
    state.xp += amount;
    saveState();
  }

  function getCurrentDayData() {
    return window.WEEK1_DATA.find((d) => d.day === Number(state.activeDay)) || window.WEEK1_DATA[0];
  }

  // ---------- SPEECH SYNTHESIS (TTS) ----------
  function loadVoices() {
    voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
    const enVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith("en"));
    const list = enVoices.length ? enVoices : voices;
    const sel = document.getElementById("voiceSelect");
    sel.innerHTML = "";
    list.forEach((v) => {
      const opt = document.createElement("option");
      opt.value = v.name;
      opt.textContent = `${v.name} (${v.lang})`;
      if (v.name === state.voiceName) opt.selected = true;
      sel.appendChild(opt);
    });
    if (!state.voiceName && list.length) {
      const preferred = list.find((v) => /natural|google|zira|david|aria|jenny/i.test(v.name)) || list[0];
      state.voiceName = preferred.name;
      sel.value = preferred.name;
    }
  }

  function setCoachBubble(html) {
    const el = document.getElementById("coachBubble");
    if (el) el.innerHTML = html;
  }

  function autoPickVoiceForCoach(coachId) {
    if (!voices.length || !window.LiveCoachAvatar) return;
    const info = window.LiveCoachAvatar.getCoachInfo();
    const enVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith("en"));
    const match = enVoices.find((v) => info.voiceHint.test(v.name));
    if (match) {
      state.voiceName = match.name;
      const sel = document.getElementById("voiceSelect");
      if (sel) sel.value = match.name;
    }
  }

  function speakText(text, customRate, onEndCallback) {
    if (!("speechSynthesis" in window)) {
      showToast("Browser speech audio not supported.");
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-US";
    utter.rate = customRate || state.speechRate || 0.95;
    const chosen = voices.find((v) => v.name === state.voiceName);
    if (chosen) utter.voice = chosen;

    utter.onstart = () => {
      if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("speaking");
    };
    utter.onboundary = () => {
      if (window.LiveCoachAvatar) window.LiveCoachAvatar.pulseSyllable();
    };
    utter.onend = () => {
      if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("idle");
      if (onEndCallback) onEndCallback();
    };
    utter.onerror = () => {
      if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("idle");
    };

    window.speechSynthesis.speak(utter);
    return utter;
  }

  function stopSpeaking() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("idle");
    document.querySelectorAll(".dialogue-line").forEach((el) => el.classList.remove("speaking-now"));
  }

  // ---------- NAVIGATION & STATS ----------
  function renderStats() {
    document.getElementById("streakCount").textContent = `${state.streak} 🔥`;
    document.getElementById("xpCount").textContent = `${state.xp} ⭐`;
    const sm = document.getElementById("streakCountMobile");
    const xm = document.getElementById("xpCountMobile");
    if (sm) sm.textContent = `${state.streak} 🔥`;
    if (xm) xm.textContent = `${state.xp} ⭐`;
    const pct = Math.round((state.completedDays.length / window.WEEK1_DATA.length) * 100);
    document.getElementById("weekProgressPct").textContent = `${pct}%`;

    const badge = document.getElementById("aiStatusBadge");
    if (state.geminiApiKey) {
      badge.textContent = "AI Key: Connected ✅";
      badge.classList.add("connected");
    } else {
      badge.textContent = "AI Key: Not Connected";
      badge.classList.remove("connected");
    }
  }

  function switchTab(tabId) {
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabId}`));
  }

  // ---------- DASHBOARD ----------
  function renderDaySelector() {
    const sel = document.getElementById("daySelect");
    sel.innerHTML = "";
    window.WEEK1_DATA.forEach((d) => {
      const opt = document.createElement("option");
      opt.value = d.day;
      const done = state.completedDays.includes(d.day) ? "✅ " : "";
      opt.textContent = `${done}Day ${d.day}: ${d.title.replace(/^Day \d+:\s*/, "")}`;
      if (d.day === Number(state.activeDay)) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  function renderDashboard() {
    const grid = document.getElementById("weekGrid");
    grid.innerHTML = "";
    window.WEEK1_DATA.forEach((d) => {
      const done = state.completedDays.includes(d.day);
      const card = document.createElement("div");
      card.className = `day-card ${done ? "completed" : ""}`;
      card.innerHTML = `
        <div class="day-card-top">
          <span class="badge ${done ? "badge-green" : ""}">${done ? "✅ Completed" : `Day ${d.day}`}</span>
          <button class="btn btn-sm btn-outline toggle-done-btn" data-day="${d.day}">
            ${done ? "Undo" : "Mark Done"}
          </button>
        </div>
        <h4>${d.title}</h4>
        <div class="muted" style="font-size:13px">${d.focus}</div>
        <p class="sinhala-text muted" style="font-size:13px">${d.summarySinhala}</p>
      `;
      card.addEventListener("click", (e) => {
        if (e.target.classList.contains("toggle-done-btn")) {
          e.stopPropagation();
          toggleDayComplete(d.day);
          return;
        }
        state.activeDay = d.day;
        saveState();
        refreshDayViews();
        switchTab("lesson");
      });
      grid.appendChild(card);
    });
  }

  function toggleDayComplete(dayNum) {
    const idx = state.completedDays.indexOf(dayNum);
    if (idx >= 0) {
      state.completedDays.splice(idx, 1);
    } else {
      state.completedDays.push(dayNum);
      addXP(50);
      showToast(`Day ${dayNum} Completed! +50 XP 🎉`);
      if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("happy", 3200);
      setCoachBubble(`සුපිරි!! 🎉 Day ${dayNum} complete කළා! මේ වගේම දිගටම යමු!`);
    }
    saveState();
    renderDaySelector();
    renderDashboard();
  }

  // ---------- DAILY LESSON ----------
  function renderLesson() {
    const d = getCurrentDayData();
    const c = document.getElementById("lessonContainer");
    const patternsList = d.grammarPatterns || (d.grammar ? [{ title: d.grammar.topic, formula: "", explanationSinhala: d.grammar.explanationSinhala, examples: d.grammar.examples }] : []);
    const patternsHtml = patternsList
      .map((p, idx) => {
        const examplesHtml = (p.examples || [])
          .map(
            (ex) => `
            <div class="example-grid">
              <div class="ex-wrong"><strong>❌ Avoid:</strong> ${ex.wrong}</div>
              <div class="ex-right">
                <strong>✅ Natural:</strong> ${ex.right}
                <button class="btn btn-sm btn-outline speak-inline-btn" data-text="${ex.right.replace(/"/g, "&quot;")}" style="margin-left:8px">🔊</button>
                <div class="sinhala-text muted" style="font-size:12px;margin-top:4px">${ex.note}</div>
              </div>
            </div>`
          )
          .join("");
        return `
          <div class="pattern-block">
            <div class="pattern-head">
              <span class="badge badge-blue">Pattern ${idx + 1} / ${patternsList.length}</span>
              <h4>${p.title}</h4>
            </div>
            ${p.formula ? `<div class="formula-box">🧩 <strong>Formula:</strong> ${p.formula}</div>` : ""}
            <p class="sinhala-text">${p.explanationSinhala.replace(/\n/g, "<br/>")}</p>
            ${examplesHtml}
          </div>`;
      })
      .join("");

    const vocabHtml = d.vocab
      .map(
        (v) => `
        <div class="dialogue-line">
          <div>
            <strong>${v.word}</strong> — <span class="sinhala-text" style="color:#fcd34d">${v.si}</span>
            <div class="muted" style="font-size:13px">"${v.ex}"</div>
          </div>
          <button class="btn btn-sm btn-secondary speak-inline-btn" data-text="${v.word}. ${v.ex.replace(/"/g, "&quot;")}">🔊</button>
        </div>`
      )
      .join("");

    const quizHtml = d.quiz
      .map(
        (q, qi) => `
        <div class="quiz-item" data-qi="${qi}">
          <strong>Q${qi + 1}. ${q.q}</strong>
          <div class="quiz-options">
            ${q.options
              .map(
                (opt, oi) =>
                  `<button class="quiz-opt" data-qi="${qi}" data-oi="${oi}">${opt}</button>`
              )
              .join("")}
          </div>
          <div class="quiz-explain sinhala-text muted hidden" id="quiz-exp-${qi}"></div>
        </div>`
      )
      .join("");

    const extras = (window.WEEK1_EXTRAS && window.WEEK1_EXTRAS[d.day]) || { highVocab: [], toughTwists: [], takeaways: [] };

    const highVocabHtml = extras.highVocab
      .map(
        (hv) => `
        <div class="hv-row">
          <div class="hv-basic">❌ <span class="muted">${hv.basic}</span></div>
          <div class="hv-pro">
            <strong>🔥 ${hv.pro}</strong>
            <button class="btn btn-sm btn-outline speak-inline-btn" data-text="${hv.pro}. ${hv.ex.replace(/"/g, "&quot;")}" style="margin-left:6px">🔊</button>
            <div class="sinhala-text" style="color:#fcd34d;font-size:13px">${hv.si}</div>
            <div class="muted" style="font-size:12px">"${hv.ex}"</div>
          </div>
        </div>`
      )
      .join("");

    const twistsHtml = extras.toughTwists
      .map(
        (tw, ti) => `
        <div class="twist-card">
          <span class="badge badge-purple">🔥 Twist ${ti + 1}: ${tw.type}</span>
          <p class="sinhala-text"><strong>${tw.prompt}</strong></p>
          <textarea class="text-input twist-input" data-ti="${ti}" rows="2" placeholder="Write your answer here first (no translator!)..."></textarea>
          <div class="action-row">
            <button class="btn btn-sm btn-secondary toggle-twist-ans-btn" data-ti="${ti}">💡 Show Pro Answer</button>
          </div>
          <div class="result-box sinhala-text hidden" id="twist-ans-${ti}">${tw.answer}</div>
        </div>`
      )
      .join("");

    const takeawaysHtml = extras.takeaways
      .map((tk) => `<li class="sinhala-text">${tk}</li>`)
      .join("");

    c.innerHTML = `
      <div class="card">
        <div class="card-header-row">
          <div>
            <span class="badge">Day ${d.day} Master Lesson</span>
            <h3>${d.title}</h3>
            <p class="sinhala-text muted">${d.summarySinhala}</p>
          </div>
          <div class="action-row">
            <button class="btn btn-secondary" id="goListeningBtn">🎧 Listening Class</button>
            <button class="btn btn-primary" id="goSpeakingBtn">🎙️ Speaking Class</button>
            <button class="btn btn-outline" id="goWritingBtn">✍️ Writing Class</button>
          </div>
        </div>
      </div>

      <div class="card">
        <span class="badge badge-blue">කොටස 1: Theory — Grammar & Sentence Patterns (${patternsList.length} Patterns)</span>
        <div class="stack">${patternsHtml}</div>
      </div>

      <div class="card">
        <span class="badge badge-amber">කොටස 2: 💎 High-Level Vocab & Native Expressions (Basic → Pro)</span>
        <p class="sinhala-text muted">සාමාන්‍ය වචන අයින් කරලා මේ smart native expressions ටික කටට හුරු කරගමු.</p>
        <div class="stack">${highVocabHtml}</div>
      </div>

      <div class="card">
        <div class="card-header-row">
          <div>
            <span class="badge badge-purple">කොටස 3: 🔥 Tough Twist Challenge (Pressure Drills)</span>
            <p class="sinhala-text muted">මුලින් තනියම උත්තර ලියලා try කරන්න — ඊට පස්සේ Pro Answer එක බලන්න හෝ Chat Tutor ට copy කරලා එවන්න!</p>
          </div>
          <button class="btn btn-sm btn-primary" id="copyTwistsBtn">📋 Copy All Twists for Chat Tutor</button>
        </div>
        <div class="stack">${twistsHtml}</div>
      </div>

      <div class="card">
        <span class="badge badge-amber">💡 Today's Everyday Power Expressions</span>
        <div class="dialogue-list">${vocabHtml}</div>
      </div>

      <div class="card">
        <span class="badge badge-green">📌 මතක තියාගන්න දේවල් (Key Takeaways)</span>
        <ul class="takeaway-list">${takeawaysHtml}</ul>
      </div>

      <div class="card">
        <span class="badge badge-green">⚡ Quick Daily Quiz</span>
        <div class="stack">${quizHtml}</div>
      </div>
    `;

    c.querySelectorAll(".speak-inline-btn").forEach((btn) =>
      btn.addEventListener("click", () => speakText(btn.dataset.text))
    );
    document.getElementById("goListeningBtn").addEventListener("click", () => switchTab("listening"));
    document.getElementById("goSpeakingBtn").addEventListener("click", () => switchTab("speaking"));
    document.getElementById("goWritingBtn").addEventListener("click", () => switchTab("writing"));

    c.querySelectorAll(".toggle-twist-ans-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ti = btn.dataset.ti;
        const box = document.getElementById(`twist-ans-${ti}`);
        const hidden = box.classList.toggle("hidden");
        btn.textContent = hidden ? "💡 Show Pro Answer" : "🙈 Hide Answer";
        if (!hidden) addXP(5);
      });
    });

    document.getElementById("copyTwistsBtn").addEventListener("click", () => {
      const answers = Array.from(c.querySelectorAll(".twist-input"))
        .map((ta, i) => `Twist ${i + 1} (${extras.toughTwists[i].type}): ${ta.value.trim() || "(skipped)"}`)
        .join("\n");
      const payload = `[Day ${d.day} Tough Twists Check]\n${answers}\n\nPlease grade my answers, explain any subtle mistakes in casual Sinhala, and hit me with a follow-up question!`;
      navigator.clipboard.writeText(payload).then(() => showToast("Copied Twist answers! Paste in Chat for live coaching 📋"));
    });

    c.querySelectorAll(".quiz-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qi = Number(btn.dataset.qi);
        const oi = Number(btn.dataset.oi);
        const item = d.quiz[qi];
        const parent = btn.closest(".quiz-item");
        if (parent.dataset.answered) return;
        parent.dataset.answered = "1";
        const exp = document.getElementById(`quiz-exp-${qi}`);
        exp.classList.remove("hidden");
        if (oi === item.answer) {
          btn.classList.add("correct");
          exp.textContent = `✅ හරි! ${item.explainSinhala}`;
          addXP(10);
          if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("happy", 2400);
          setCoachBubble(`නියමයි! 🌟 ඒ උත්තරේ 100% හරි!`);
        } else {
          btn.classList.add("wrong");
          parent.querySelectorAll(".quiz-opt")[item.answer].classList.add("correct");
          exp.textContent = `❌ පොඩ්ඩක් වැරදුණා! ${item.explainSinhala}`;
          if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("encourage", 2400);
          setCoachBubble(`කිසි ප්‍රශ්නයක් නැහැ! 💪 වැරදිලා තමයි ඉගෙන ගන්නේ — explanation එක බලලා මතක තියාගමු.`);
        }
      });
    });
  }

  // ---------- LISTENING STUDIO ----------
  function renderListening() {
    const d = getCurrentDayData();
    dictationIdx = 0;
    document.getElementById("listeningTitle").textContent = d.listening.title;
    document.getElementById("listeningContext").textContent = d.listening.contextSinhala;

    const list = document.getElementById("dialogueLines");
    list.classList.remove("transcript-hidden");
    document.getElementById("toggleTranscriptBtn").textContent = "👁️ Hide Transcript (Test Your Ears)";
    list.innerHTML = "";
    d.listening.dialogue.forEach((line, idx) => {
      const row = document.createElement("div");
      row.className = "dialogue-line";
      row.id = `dline-${idx}`;
      row.innerHTML = `
        <div>
          <div class="speaker-tag">${line.speaker}</div>
          <div class="line-en">${line.text}</div>
        </div>
        <button class="btn btn-sm btn-secondary play-line-btn" data-idx="${idx}">🔊</button>
      `;
      row.querySelector(".play-line-btn").addEventListener("click", () => speakText(line.text));
      list.appendChild(row);
    });

    const tips = document.getElementById("connectedSpeechTips");
    tips.innerHTML = d.listening.connectedSpeech
      .map(
        (t) => `
        <div class="tip-item">
          <div><strong>Written:</strong> ${t.written}</div>
          <div style="color:#6ee7b7"><strong>Sounds like:</strong> "${t.spoken}"</div>
          <div class="sinhala-text muted" style="font-size:12px;margin-top:4px">${t.noteSinhala}</div>
        </div>`
      )
      .join("");

    document.getElementById("dictationInput").value = "";
    document.getElementById("dictationResult").classList.add("hidden");
  }

  function playFullDialogue() {
    const d = getCurrentDayData();
    stopSpeaking();
    let idx = 0;
    function nextLine() {
      if (idx >= d.listening.dialogue.length) {
        document.querySelectorAll(".dialogue-line").forEach((el) => el.classList.remove("speaking-now"));
        addXP(10);
        return;
      }
      document.querySelectorAll(".dialogue-line").forEach((el) => el.classList.remove("speaking-now"));
      const row = document.getElementById(`dline-${idx}`);
      if (row) row.classList.add("speaking-now");
      speakText(d.listening.dialogue[idx].text, null, () => {
        idx++;
        setTimeout(nextLine, 350);
      });
    }
    nextLine();
  }

  function compareWords(target, spoken) {
    const clean = (s) => s.toLowerCase().replace(/[^a-z0-9'\s]/g, "").split(/\s+/).filter(Boolean);
    const tWords = clean(target);
    const sWords = clean(spoken);
    let matched = 0;
    const html = tWords
      .map((w) => {
        if (sWords.includes(w)) {
          matched++;
          return `<span class="word-ok">${w}</span>`;
        }
        return `<span class="word-miss">${w}</span>`;
      })
      .join(" ");
    const score = tWords.length ? Math.round((matched / tWords.length) * 100) : 0;
    return { score, html };
  }

  // ---------- SPEAKING & MIC LAB ----------
  function getDayTwisters() {
    const d = getCurrentDayData();
    const ex = window.WEEK1_EXTRAS && window.WEEK1_EXTRAS[d.day];
    return (ex && ex.tongueTwisters) || [{ focus: "Clarity", text: "She sells seashells by the seashore." }];
  }

  function renderTwister() {
    const list = getDayTwisters();
    const item = list[twisterIdx % list.length];
    const ctr = document.getElementById("twisterCounter");
    if (!ctr) return;
    ctr.textContent = `Tongue Twister ${(twisterIdx % list.length) + 1} of ${list.length}`;
    document.getElementById("twisterSentence").textContent = item.text;
    document.getElementById("twisterFocus").textContent = `🎯 Focus: ${item.focus}`;
    document.getElementById("twisterResultBox").classList.add("hidden");
  }

  function renderSpeaking() {
    const d = getCurrentDayData();
    shadowIdx = 0;
    twisterIdx = 0;
    renderTwister();
    renderShadowPhrase();

    document.getElementById("freeSpeakPromptTitle").textContent = d.speaking.freePromptTitle;
    document.getElementById("freeSpeakPromptDesc").textContent = d.speaking.freePromptDesc;
    document.getElementById("freeSpeakHints").innerHTML = d.speaking.hints
      .map((h) => `<span class="chip">${h}</span>`)
      .join("");
    document.getElementById("freeSpeakText").value = "";
    document.getElementById("speakingFeedbackBox").classList.add("hidden");
  }

  function renderShadowPhrase() {
    const d = getCurrentDayData();
    const list = d.speaking.shadowing;
    const item = list[shadowIdx % list.length];
    document.getElementById("shadowCounter").textContent = `Phrase ${(shadowIdx % list.length) + 1} of ${list.length}`;
    document.getElementById("shadowSentence").textContent = item.en;
    document.getElementById("shadowSinhala").textContent = item.si;
    document.getElementById("shadowTranscriptBox").classList.add("hidden");
  }

  function buildSpeedComparisonHtml(spoken, durationSec) {
    const words = spoken.trim().split(/\s+/).filter(Boolean).length;
    const safeSec = Math.max(0.8, durationSec || 2.0);
    const userWpm = Math.round((words / safeSec) * 60);
    const normalWpm = 135; // Natural clear English speaking speed (~135 WPM = 1.0x)
    const ratio = userWpm / normalWpm;
    const ratioStr = ratio.toFixed(2) + "x";
    const barPct = Math.min(100, Math.round((userWpm / 190) * 100));
    const normalPct = Math.round((normalWpm / 190) * 100);

    let verdict = "";
    if (ratio < 0.75) {
      verdict = "🐢 Normal වලට වඩා හෙමින් — Clarity හොඳ නම් දැන් ටිකක් වේගෙන් try කරන්න!";
    } else if (ratio < 0.95) {
      verdict = "🚶 Normal Speed එකට ගොඩක් ළඟයි — තව ටිකක් smooth කළාම 1.0x!";
    } else if (ratio <= 1.2) {
      verdict = "🔥 සුපිරි! හරියටම Natural Native Speed එක!";
    } else {
      verdict = "⚡ Fast Pro Speed! (Clarity % එකත් 80%+ නම් නියමයි!)";
    }

    return `
      <div class="speed-compare-box">
        <div class="speed-compare-head">
          <span>⏱️ Your Speed: <strong>${userWpm} WPM (${ratioStr})</strong></span>
          <span class="muted">Normal Speed: <strong>${normalWpm} WPM (1.00x)</strong></span>
        </div>
        <div class="speed-bar-track">
          <div class="speed-bar-fill" style="width:${barPct}%"></div>
          <div class="speed-normal-marker" style="left:${normalPct}%" title="Normal Speed (135 WPM / 1.0x)"></div>
        </div>
        <div class="sinhala-text speed-verdict">${verdict}</div>
      </div>
    `;
  }

  function startSpeechRecognition(onResult, onEnd, onInterim) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      showToast("Speech Recognition works best in Chrome or Edge on localhost!");
      return null;
    }
    const rec = new SR();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let finalTranscript = "";
    let speechStartMs = null;
    let recStartMs = performance.now();
    if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("listening");
    rec.onspeechstart = () => {
      if (!speechStartMs) speechStartMs = performance.now();
    };
    rec.onresult = (e) => {
      if (!speechStartMs) speechStartMs = performance.now() - 400;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) {
          finalTranscript += e.results[i][0].transcript + " ";
        } else {
          interim += e.results[i][0].transcript;
        }
      }
      if (onInterim && (interim || finalTranscript)) {
        onInterim((finalTranscript + interim).trim());
      }
      if (finalTranscript.trim()) {
        if (window.LiveCoachAvatar) window.LiveCoachAvatar.triggerNod();
        const resultText = finalTranscript.trim();
        const durationSec = (performance.now() - (speechStartMs || recStartMs)) / 1000;
        finalTranscript = "";
        onResult(resultText, durationSec);
      }
    };
    rec.onerror = (e) => {
      const msgs = {
        "no-speech": "🎙️ හඬක් ඇහුණේ නැහැ! Windows/Browser එකේ හරි Mic එක select වෙලාද, mute නැද්ද බලලා button එක ඔබපු ගමන් කතා කරන්න.",
        "audio-capture": "🎙️ Microphone එකක් detect වුණේ නැහැ! Mic එක හරියට plug වෙලාද බලන්න.",
        "not-allowed": "🔒 Mic permission block වෙලා! Browser address bar එකේ lock/mic icon එකෙන් Allow දෙන්න.",
        "network": "🌐 Speech Recognition සඳහා internet connection එක ඕනේ."
      };
      const friendly = msgs[e.error] || `Mic error: ${e.error}`;
      showToast(friendly);
      setCoachBubble(friendly);
      if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("encourage", 2500);
      if (onEnd) onEnd();
    };
    rec.onend = () => {
      if (window.LiveCoachAvatar && document.getElementById("coachStatePill")?.classList.contains("state-listening")) {
        window.LiveCoachAvatar.setState("idle");
      }
      if (onEnd) onEnd();
    };
    rec.start();
    return rec;
  }

  // ---------- SMART BUILT-IN GRAMMAR CHECKER ----------
  function runSmartLocalCheck(text) {
    const trimmed = text.trim();
    if (!trimmed) return "කරුණාකරලා මුලින් English වාක්‍ය කිහිපයක් ලියන්න හෝ කතා කරන්න!";
    const tips = [];
    const rules = [
      { re: /\bdidn'?t\s+(went|saw|ate|came|took|made|did|watched|worked|played|got)\b/i, msg: "❌ 'didn't' එක්ක Past tense verb දාන්නේ නැහැ — base verb එක (go, see, eat, work) දාන්න!" },
      { re: /\bgoing\s+to\s+home\b/i, msg: "❌ 'going to home' වැරදියි -> 'going home' කියලා ලියන්න." },
      { re: /\bdiscuss\s+about\b/i, msg: "❌ 'discuss about' වැරදියි -> 'discuss' විතරක් දාන්න ('about' නැතුව)." },
      { re: /\brevert\s+back\b/i, msg: "❌ 'revert back' වෙනුවට 'get back to you' හෝ 'reply' පාවිච්චි කරන්න." },
      { re: /\breturn\s+back\b/i, msg: "❌ 'return back' වෙනුවට 'return' විතරක් දාන්න." },
      { re: /\b(am|is|are)\s+having\s+a\s+doubt\b/i, msg: "❌ 'having a doubt' වෙනුවට 'have a question' පාවිච්චි කරන්න." },
      { re: /\bmore\s+better\b/i, msg: "❌ 'more better' වැරදියි -> 'much better' හෝ 'better' කියන්න." },
      { re: /\bevery\s+day\s+i\s+am\s+\w+ing\b/i, msg: "💡 හැමදාම කරන පුරුදු ('every day') වලට 'I am ...ing' වෙනුවට Present Simple පාවිච්චි කරන්න." },
      { re: /\bi\s+am\s+agree\b/i, msg: "❌ 'I am agree' වැරදියි -> 'I agree' කියලා කියන්න." }
    ];

    rules.forEach((r) => {
      if (r.re.test(trimmed)) tips.push(r.msg);
    });

    const words = trimmed.split(/\s+/).filter(Boolean).length;
    let output = `📊 Word Count: ${words}\n`;
    if (tips.length === 0) {
      output += "✅ සුපිරි! Common grammar traps මුකුත් අහුවුණේ නැහැ.\n💡 තවත් deep, natural English + Sinhala coaching ගන්න '🤖 Live AI' හෝ '📋 Copy for Chat Tutor' ඔබන්න!";
    } else {
      output += "🔍 හදාගන්න තැන් කිහිපයක් හම්බවුණා:\n\n" + tips.join("\n");
    }
    return output;
  }

  // ---------- WRITING ----------
  function renderWriting() {
    const d = getCurrentDayData();
    document.getElementById("writingPromptTitle").textContent = d.writing.title;
    document.getElementById("writingPromptDesc").textContent = d.writing.desc;
    document.getElementById("writingInput").value = "";
    document.getElementById("wordCountLabel").textContent = "Words: 0";
    document.getElementById("writingFeedbackBox").classList.add("hidden");
    document.getElementById("modelWritingBox").classList.add("hidden");
  }

  // ---------- FLASHCARDS & MISTAKES ----------
  function buildAllCards() {
    allCards = [];
    window.WEEK1_DATA.forEach((d) => {
      d.vocab.forEach((v) => allCards.push({ ...v, day: d.day }));
      const ex = window.WEEK1_EXTRAS && window.WEEK1_EXTRAS[d.day];
      if (ex && ex.highVocab) {
        ex.highVocab.forEach((hv) =>
          allCards.push({ word: `${hv.pro} (instead of "${hv.basic}")`, si: hv.si, ex: hv.ex, day: d.day })
        );
      }
    });
  }

  function renderFlashcard() {
    if (!allCards.length) return;
    const c = allCards[cardIdx % allCards.length];
    document.getElementById("flashcardFront").textContent = c.word;
    document.getElementById("flashcardBack").innerHTML = `
      <div class="sinhala-text" style="font-size:18px;color:#fcd34d;margin-bottom:6px">${c.si}</div>
      <div>"${c.ex}"</div>
      <div class="muted" style="font-size:12px;margin-top:6px">Day ${c.day}</div>
    `;
    document.getElementById("flashcardBack").classList.add("hidden");
    document.getElementById("cardCounter").textContent = `Card ${(cardIdx % allCards.length) + 1} of ${allCards.length}`;
  }

  function renderMistakes() {
    const list = document.getElementById("mistakeList");
    list.innerHTML = "";
    state.mistakes.forEach((m, i) => {
      const div = document.createElement("div");
      div.className = "mistake-item";
      div.innerHTML = `
        <div style="color:#fca5a5">❌ ${m.wrong}</div>
        <div style="color:#6ee7b7">✅ ${m.right}</div>
        <div class="sinhala-text muted" style="font-size:12px">💡 ${m.note}</div>
      `;
      list.appendChild(div);
    });
  }

  // ---------- LIVE GEMINI AI INTEGRATION ----------
  async function callGemini(systemPrompt, userPrompt) {
    if (!state.geminiApiKey) {
      return null;
    }
    const model = state.geminiModel || "gemini-2.5-flash";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(state.geminiApiKey)}`;
    const body = {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }]
    };
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Gemini API Error (${res.status}): ${err.slice(0, 180)}`);
    }
    const data = await res.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || "No response received.";
  }

  function getPersonaPrompt(persona) {
    const base = "You are a warm, encouraging English coach for a Sri Lankan intermediate learner. Always explain grammar corrections and tips in comprehensive, friendly casual Sinhala, while giving natural English examples.";
    if (persona === "roleplay") {
      return base + " Act as a friendly real-life conversation partner. Reply naturally in 2-3 English sentences, ask a follow-up question, and at the bottom add a tiny '💡 Quick Tip (සිංහලෙන්)' if the user made any mistake.";
    }
    if (persona === "interviewer") {
      return base + " Act as a friendly professional Job Interviewer. Ask one interview question at a time, give short feedback on the user's answer in casual Sinhala + a more natural English version, then ask the next question.";
    }
    if (persona === "ielts") {
      return base + " Act as an IELTS Speaking Examiner. Ask Part 1/2/3 questions one by one, estimate a quick band tip in casual Sinhala, upgrade 1-2 phrases to Band 7.5+ English, and continue.";
    }
    return base + " Help the user practice speaking, grammar, and vocabulary interactively.";
  }

  async function sendAiChatMessage() {
    const input = document.getElementById("aiChatInput");
    const msg = input.value.trim();
    if (!msg) return;
    input.value = "";

    appendChatMsg("user", msg);

    if (!state.geminiApiKey) {
      const localTip = runSmartLocalCheck(msg);
      appendChatMsg(
        "bot",
        `[Offline Smart Mode]\n${localTip}\n\n🔑 Live AI conversation ගන්න උඩ තියෙන 'Gemini API Key' එක save කරන්න (aistudio.google.com එකෙන් free ගන්න පුළුවන්), නැත්නම් ඔයාගේ message එක අපේ Antigravity chat එකට දාන්න!`
      );
      return;
    }

    appendChatMsg("bot", "Thinking... ⏳", true);
    if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("thinking");
    try {
      const persona = document.getElementById("aiPersonaSelect").value;
      chatHistory.push(`User: ${msg}`);
      const reply = await callGemini(getPersonaPrompt(persona), chatHistory.slice(-8).join("\n"));
      chatHistory.push(`Tutor: ${reply}`);
      removeTempBotMsg();
      appendChatMsg("bot", reply);
      addXP(10);
      setCoachBubble(reply.slice(0, 170) + (reply.length > 170 ? "..." : ""));
      if (document.getElementById("autoSpeakAiReply").checked) {
        const englishOnly = reply.replace(/[\u0D80-\u0DFF]+/g, " ").replace(/[*#_`💡✅❌]/g, "").slice(0, 320);
        if (englishOnly.trim().length > 5) speakText(englishOnly);
        else if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("idle");
      } else if (window.LiveCoachAvatar) {
        window.LiveCoachAvatar.setState("happy", 2000);
      }
    } catch (err) {
      removeTempBotMsg();
      if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("idle");
      appendChatMsg("bot", `⚠️ Error: ${err.message}`);
    }
  }

  function appendChatMsg(role, text, isTemp) {
    const win = document.getElementById("aiChatWindow");
    const div = document.createElement("div");
    div.className = `chat-msg ${role}` + (isTemp ? " temp-msg" : "");
    div.textContent = text;
    win.appendChild(div);
    win.scrollTop = win.scrollHeight;
  }

  function removeTempBotMsg() {
    document.querySelectorAll(".temp-msg").forEach((e) => e.remove());
  }

  // ---------- WIRE EVENTS ----------
  function refreshDayViews() {
    renderDaySelector();
    renderLesson();
    renderListening();
    renderSpeaking();
    renderWriting();
  }

  function init() {
    buildAllCards();
    loadVoices();
    if ("speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    document.getElementById("geminiApiKeyInput").value = state.geminiApiKey || "";
    document.getElementById("geminiModelSelect").value = state.geminiModel || "gemini-2.5-flash";

    renderStats();
    renderDashboard();
    refreshDayViews();
    renderFlashcard();
    renderMistakes();

    // Initialize Always-On Live Coach Avatar
    if (window.LiveCoachAvatar) {
      window.LiveCoachAvatar.init("coachAvatarMount", state.coach || "maya");
      const info = window.LiveCoachAvatar.getCoachInfo();
      document.getElementById("coachNameLabel").textContent = info.name;
      document.getElementById("coachRoleLabel").textContent = info.role;
      document.querySelectorAll(".coach-pick-btn").forEach((b) =>
        b.classList.toggle("active", b.dataset.coach === (state.coach || "maya"))
      );
    }

    // Coach Dock Controls (auto-minimize on mobile screens so it doesn't cover content)
    const dockEl = document.getElementById("liveCoachDock");
    const toggleDockBtn = document.getElementById("toggleCoachDockBtn");
    if (window.innerWidth <= 1023 && dockEl && toggleDockBtn) {
      dockEl.classList.add("minimized");
      toggleDockBtn.textContent = "+";
    }

    toggleDockBtn.addEventListener("click", (e) => {
      const min = dockEl.classList.toggle("minimized");
      e.target.textContent = min ? "+" : "−";
    });

    document.querySelectorAll(".coach-pick-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.coach;
        state.coach = id;
        saveState();
        document.querySelectorAll(".coach-pick-btn").forEach((b) => b.classList.toggle("active", b.dataset.coach === id));
        if (window.LiveCoachAvatar) {
          window.LiveCoachAvatar.setCoach(id);
          const info = window.LiveCoachAvatar.getCoachInfo();
          document.getElementById("coachNameLabel").textContent = info.name;
          document.getElementById("coachRoleLabel").textContent = info.role;
          autoPickVoiceForCoach(id);
          setCoachBubble(`Hey! මම ${info.name} 👋 අපි එකතු වෙලා English සුපිරියටම practice කරමු!`);
          speakText(`Hey! I'm ${info.name}, your English coach. Let's practice together today!`);
        }
      });
    });

    document.getElementById("coachGreetBtn").addEventListener("click", () => {
      const name = window.LiveCoachAvatar ? window.LiveCoachAvatar.getCoachInfo().name : "Maya";
      const d = getCurrentDayData();
      setCoachBubble(`Hi! මම ${name} 😊 අද අපේ focus එක: <strong>${d.focus}</strong>. වැරදුනාට බය වෙන්න එපා!`);
      speakText(`Hi! I'm ${name}. Today we are working on Day ${d.day}. Don't worry about mistakes, just keep speaking!`);
    });

    document.getElementById("coachTipBtn").addEventListener("click", () => {
      const d = getCurrentDayData();
      const firstPattern = (d.grammarPatterns && d.grammarPatterns[0]) || d.grammar;
      const firstEx = firstPattern.examples[0];
      setCoachBubble(`💡 <strong>Day ${d.day} Quick Tip:</strong><br/>❌ ${firstEx.wrong}<br/>✅ <strong>${firstEx.right}</strong><br/><span class="muted">${firstEx.note}</span>`);
      speakText(`Here is your quick tip for Day ${d.day}. Instead of saying ${firstEx.wrong}, try saying: ${firstEx.right}`);
    });

    document.getElementById("coachQuickTalkBtn").addEventListener("click", (e) => {
      const btn = e.target;
      btn.textContent = "🎙️ Listening...";
      setCoachBubble("මම අහන් ඉන්නේ... 🎙️ ඕනම English වාක්‍යයක් කියන්න!");
      startSpeechRecognition(
        async (spoken) => {
          setCoachBubble(`🗣️ ඔයා කිව්වේ: "<em>${spoken}</em>"<br/>Checking... ⏳`);
          if (state.geminiApiKey) {
            if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("thinking");
            try {
              const reply = await callGemini(
                getPersonaPrompt("roleplay"),
                `The student just spoke this to you via voice dock: "${spoken}". Reply warmly in 1-2 short natural English sentences, then add a 1-line casual Sinhala encouragement/tip.`
              );
              setCoachBubble(reply.replace(/\n/g, "<br/>"));
              const enPart = reply.replace(/[\u0D80-\u0DFF]+/g, " ").replace(/[*#_`💡✅❌]/g, "").slice(0, 240);
              if (enPart.trim().length > 4) speakText(enPart);
              addXP(10);
            } catch (err) {
              setCoachBubble(`⚠️ ${err.message}`);
            }
          } else {
            const check = runSmartLocalCheck(spoken);
            setCoachBubble(`🗣️ "<em>${spoken}</em>"<br/><br/>${check.replace(/\n/g, "<br/>")}`);
            speakText("Nice job speaking out loud! Keep practicing, you sound clearer every time.");
            addXP(10);
          }
        },
        () => {
          btn.textContent = "🎙️ Quick Talk";
        },
        (liveText) => {
          setCoachBubble(`🎙️ <em>"${liveText}..."</em>`);
        }
      );
    });

    // Nav tabs
    document.querySelectorAll(".nav-btn").forEach((btn) =>
      btn.addEventListener("click", () => switchTab(btn.dataset.tab))
    );

    // Day select
    document.getElementById("daySelect").addEventListener("change", (e) => {
      state.activeDay = Number(e.target.value);
      saveState();
      refreshDayViews();
    });

    // Voice select
    document.getElementById("voiceSelect").addEventListener("change", (e) => {
      state.voiceName = e.target.value;
      saveState();
      speakText("Hello! Your English voice is ready.");
    });

    // Speed buttons
    document.querySelectorAll(".speed-btn").forEach((btn) =>
      btn.addEventListener("click", () => {
        document.querySelectorAll(".speed-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.speechRate = Number(btn.dataset.speed);
        saveState();
      })
    );

    // Listening controls
    document.getElementById("playFullDialogueBtn").addEventListener("click", playFullDialogue);
    document.getElementById("stopAudioBtn").addEventListener("click", stopSpeaking);
    document.getElementById("toggleTranscriptBtn").addEventListener("click", (e) => {
      const list = document.getElementById("dialogueLines");
      const hidden = list.classList.toggle("transcript-hidden");
      e.target.textContent = hidden ? "👁️ Show Transcript" : "👁️ Hide Transcript (Test Your Ears)";
    });

    // Dictation
    document.getElementById("playDictationBtn").addEventListener("click", () => {
      const list = getCurrentDayData().listening.dictations;
      speakText(list[dictationIdx % list.length]);
    });
    document.getElementById("playDictationSlowBtn").addEventListener("click", () => {
      const list = getCurrentDayData().listening.dictations;
      speakText(list[dictationIdx % list.length], 0.72);
    });
    document.getElementById("nextDictationBtn").addEventListener("click", () => {
      dictationIdx++;
      document.getElementById("dictationInput").value = "";
      document.getElementById("dictationResult").classList.add("hidden");
      showToast("Loaded next dictation sentence! Click Play 🔊");
    });
    document.getElementById("checkDictationBtn").addEventListener("click", () => {
      const list = getCurrentDayData().listening.dictations;
      const target = list[dictationIdx % list.length];
      const typed = document.getElementById("dictationInput").value;
      const { score, html } = compareWords(target, typed);
      const box = document.getElementById("dictationResult");
      box.classList.remove("hidden");
      box.innerHTML = `<strong>Accuracy: ${score}%</strong><br/>Target Match: ${html}`;
      if (score >= 80) {
        addXP(15);
        if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("happy", 2500);
        setCoachBubble(`සුපිරි Listening! 🎧 ${score}% accuracy!`);
      } else if (window.LiveCoachAvatar) {
        window.LiveCoachAvatar.setState("encourage", 2200);
        setCoachBubble(`හොඳ උත්සාහයක් (${score}%)! Slow speed එකෙන් ආයේ පාරක් අහලා try කරමු.`);
      }
    });
    document.getElementById("revealDictationBtn").addEventListener("click", () => {
      const list = getCurrentDayData().listening.dictations;
      const box = document.getElementById("dictationResult");
      box.classList.remove("hidden");
      box.textContent = `Answer: ${list[dictationIdx % list.length]}`;
    });

    // Tongue Twister Controls
    document.getElementById("twisterSlowBtn").addEventListener("click", () => {
      const list = getDayTwisters();
      speakText(list[twisterIdx % list.length].text, 0.7);
    });
    document.getElementById("twisterNormalBtn").addEventListener("click", () => {
      const list = getDayTwisters();
      speakText(list[twisterIdx % list.length].text, 1.0);
    });
    document.getElementById("twisterFastBtn").addEventListener("click", () => {
      const list = getDayTwisters();
      speakText(list[twisterIdx % list.length].text, 1.25);
    });
    document.getElementById("nextTwisterBtn").addEventListener("click", () => {
      twisterIdx++;
      renderTwister();
    });
    document.getElementById("twisterMicBtn").addEventListener("click", (e) => {
      const btn = e.target;
      const list = getDayTwisters();
      const target = list[twisterIdx % list.length].text;
      btn.textContent = "🎙️ Say it clearly now!";
      startSpeechRecognition(
        (spoken, durationSec) => {
          const { score, html } = compareWords(target, spoken);
          const speedHtml = buildSpeedComparisonHtml(spoken, durationSec);
          const box = document.getElementById("twisterResultBox");
          box.classList.remove("hidden");
          box.innerHTML = `<strong>Clarity Match: ${score}%</strong><br/>You said: "${spoken}"<br/>Word Match: ${html}${speedHtml}`;
          if (score >= 80) {
            addXP(20);
            if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("happy", 2600);
            setCoachBubble(`වාව්! 👅 Tongue Twister එක ${score}% clear! Speed bar එක බලලා 1.0x+ අල්ලන්න try කරන්න!`);
          } else if (window.LiveCoachAvatar) {
            window.LiveCoachAvatar.setState("encourage", 2400);
            setCoachBubble(`${score}% match වුණා! මුලින් 🐢 0.7x Slow එකෙන් 2 පාරක් කියලා ආයේ try කරමු!`);
          }
        },
        () => {
          btn.textContent = "🎙️ Test Speed & Clarity";
        }
      );
    });

    // Shadowing Lab
    document.getElementById("listenShadowBtn").addEventListener("click", () => {
      const list = getCurrentDayData().speaking.shadowing;
      speakText(list[shadowIdx % list.length].en);
    });
    document.getElementById("listenShadowSlowBtn").addEventListener("click", () => {
      const list = getCurrentDayData().speaking.shadowing;
      speakText(list[shadowIdx % list.length].en, 0.72);
    });
    document.getElementById("nextShadowBtn").addEventListener("click", () => {
      shadowIdx++;
      renderShadowPhrase();
    });
    document.getElementById("startShadowMicBtn").addEventListener("click", (e) => {
      const btn = e.target;
      const target = getCurrentDayData().speaking.shadowing[shadowIdx % getCurrentDayData().speaking.shadowing.length].en;
      btn.textContent = "🎙️ Listening... Speak Now!";
      startSpeechRecognition(
        (spoken, durationSec) => {
          const { score, html } = compareWords(target, spoken);
          const speedHtml = buildSpeedComparisonHtml(spoken, durationSec);
          const box = document.getElementById("shadowTranscriptBox");
          box.classList.remove("hidden");
          box.innerHTML = `<strong>Pronunciation Match: ${score}%</strong><br/>You said: "${spoken}"<br/>Word Match: ${html}${speedHtml}`;
          if (score >= 75) {
            addXP(15);
            if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("happy", 2500);
            setCoachBubble(`නියමයි! 🎙️ Pronunciation ${score}% match වුණා — හරිම clear!`);
          } else if (window.LiveCoachAvatar) {
            window.LiveCoachAvatar.setState("encourage", 2200);
            setCoachBubble(`${score}% match වුණා! මුලින් Slow button එකෙන් අහලා ආයේ try කරන්න, ඔයාට පුළුවන්!`);
          }
        },
        () => {
          btn.textContent = "🎙️ Start Speaking";
        }
      );
    });

    // Free Speaking Mic + Voice Recorder
    document.getElementById("startFreeMicBtn").addEventListener("click", () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        showToast("Speech Recognition works in Chrome / Edge!");
        return;
      }
      recognition = new SR();
      recognition.lang = "en-US";
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.onresult = (e) => {
        let added = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          added += e.results[i][0].transcript + " ";
        }
        const area = document.getElementById("freeSpeakText");
        area.value = (area.value + " " + added).trim();
      };
      recognition.start();
      if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("listening");
      setCoachBubble("මම හොඳට අහන් ඉන්නේ... 🎙️ බය නැතුව English වලින් කතා කරන්න!");
      document.getElementById("startFreeMicBtn").classList.add("hidden");
      document.getElementById("stopFreeMicBtn").classList.remove("hidden");
    });

    document.getElementById("stopFreeMicBtn").addEventListener("click", () => {
      if (recognition) recognition.stop();
      if (window.LiveCoachAvatar) window.LiveCoachAvatar.setState("happy", 2000);
      setCoachBubble("සුපිරියි! දැන් '⚡ Instant Smart Check' හෝ '🤖 AI Speaking Coach' ඔබලා feedback බලමු!");
      document.getElementById("startFreeMicBtn").classList.remove("hidden");
      document.getElementById("stopFreeMicBtn").classList.add("hidden");
    });

    document.getElementById("recordAudioBtn").addEventListener("click", async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recordedChunks = [];
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.ondataavailable = (e) => recordedChunks.push(e.data);
        mediaRecorder.onstop = () => {
          const blob = new Blob(recordedChunks, { type: "audio/webm" });
          const player = document.getElementById("recordedAudioPlayer");
          player.src = URL.createObjectURL(blob);
          player.classList.remove("hidden");
          stream.getTracks().forEach((t) => t.stop());
        };
        mediaRecorder.start();
        document.getElementById("recordAudioBtn").classList.add("hidden");
        document.getElementById("stopRecordBtn").classList.remove("hidden");
      } catch {
        showToast("Could not access microphone for recording.");
      }
    });

    document.getElementById("stopRecordBtn").addEventListener("click", () => {
      if (mediaRecorder) mediaRecorder.stop();
      document.getElementById("recordAudioBtn").classList.remove("hidden");
      document.getElementById("stopRecordBtn").classList.add("hidden");
    });

    document.getElementById("analyzeSpeakingBtn").addEventListener("click", () => {
      const box = document.getElementById("speakingFeedbackBox");
      box.classList.remove("hidden");
      box.textContent = runSmartLocalCheck(document.getElementById("freeSpeakText").value);
    });

    document.getElementById("aiSpeakingFeedbackBtn").addEventListener("click", async () => {
      const txt = document.getElementById("freeSpeakText").value.trim();
      const box = document.getElementById("speakingFeedbackBox");
      box.classList.remove("hidden");
      if (!txt) {
        box.textContent = "මුලින් කතා කරලා හෝ type කරලා ඉන්න!";
        return;
      }
      if (!state.geminiApiKey) {
        box.textContent = "Live AI Coach use කරන්න '🤖 Live AI Tutor' tab එකේ Gemini API Key එක දාන්න, නැත්නම් '📋 Copy for Chat Tutor' ඔබලා මේ chat එකට paste කරන්න!";
        return;
      }
      box.textContent = "AI Speaking Coach analyzing... ⏳";
      try {
        const d = getCurrentDayData();
        const res = await callGemini(
          getPersonaPrompt("tutor"),
          `Speaking Prompt: ${d.speaking.freePromptTitle}\nStudent's spoken transcript: "${txt}"\nGive encouraging feedback in casual Sinhala, fix any grammar mistakes, and provide a natural upgraded English version.`
        );
        box.textContent = res;
        addXP(20);
      } catch (e) {
        box.textContent = `Error: ${e.message}`;
      }
    });

    document.getElementById("copySpeakingBtn").addEventListener("click", () => {
      const d = getCurrentDayData();
      const txt = document.getElementById("freeSpeakText").value.trim();
      const payload = `[Day ${d.day} Speaking Check — ${d.speaking.freePromptTitle}]\nMy spoken answer: "${txt}"\nPlease correct my mistakes and show me the natural version in casual Sinhala!`;
      navigator.clipboard.writeText(payload).then(() => showToast("Copied! Paste it in our chat for full feedback 📋"));
    });

    // Writing
    document.getElementById("writingInput").addEventListener("input", (e) => {
      const words = e.target.value.trim().split(/\s+/).filter(Boolean).length;
      document.getElementById("wordCountLabel").textContent = `Words: ${words}`;
    });

    document.getElementById("checkWritingBtn").addEventListener("click", () => {
      const box = document.getElementById("writingFeedbackBox");
      box.classList.remove("hidden");
      box.textContent = runSmartLocalCheck(document.getElementById("writingInput").value);
    });

    document.getElementById("aiWritingBtn").addEventListener("click", async () => {
      const txt = document.getElementById("writingInput").value.trim();
      const box = document.getElementById("writingFeedbackBox");
      box.classList.remove("hidden");
      if (!txt) {
        box.textContent = "මුලින් මොනවා හරි ලියන්න!";
        return;
      }
      if (!state.geminiApiKey) {
        box.textContent = "Live AI Correction ගන්න '🤖 Live AI Tutor' tab එකේ Gemini API Key එක දාන්න, නැත්නම් '📋 Copy for Chat Tutor' ඔබලා මේ chat එකට paste කරන්න!";
        return;
      }
      box.textContent = "AI Writing Coach reviewing... ⏳";
      try {
        const d = getCurrentDayData();
        const res = await callGemini(
          getPersonaPrompt("tutor"),
          `Writing Task: ${d.writing.title}\nStudent's writing:\n"${txt}"\nCorrect grammar/tone, explain each fix in casual Sinhala, and give a polished natural English version.`
        );
        box.textContent = res;
        addXP(20);
      } catch (e) {
        box.textContent = `Error: ${e.message}`;
      }
    });

    document.getElementById("copyWritingBtn").addEventListener("click", () => {
      const d = getCurrentDayData();
      const txt = document.getElementById("writingInput").value.trim();
      const payload = `[Day ${d.day} Writing Check — ${d.writing.title}]\nMy writing:\n"${txt}"\nPlease correct this and explain in casual Sinhala!`;
      navigator.clipboard.writeText(payload).then(() => showToast("Copied! Paste it in our chat 📋"));
    });

    document.getElementById("showModelWritingBtn").addEventListener("click", () => {
      const box = document.getElementById("modelWritingBox");
      box.classList.toggle("hidden");
      box.textContent = `💡 Model Answer:\n\n${getCurrentDayData().writing.modelAnswer}`;
    });

    // Flashcards
    document.getElementById("flashcard").addEventListener("click", () => {
      document.getElementById("flashcardBack").classList.toggle("hidden");
    });
    document.getElementById("speakCardBtn").addEventListener("click", () => {
      const c = allCards[cardIdx % allCards.length];
      speakText(`${c.word}. ${c.ex}`);
    });
    document.getElementById("prevCardBtn").addEventListener("click", () => {
      cardIdx = (cardIdx - 1 + allCards.length) % allCards.length;
      renderFlashcard();
    });
    document.getElementById("nextCardBtn").addEventListener("click", () => {
      cardIdx = (cardIdx + 1) % allCards.length;
      renderFlashcard();
    });

    // Mistakes
    document.getElementById("addMistakeBtn").addEventListener("click", () => {
      const wrong = document.getElementById("mistakeWrong").value.trim();
      const right = document.getElementById("mistakeRight").value.trim();
      const note = document.getElementById("mistakeNote").value.trim();
      if (!wrong || !right) {
        showToast("Please fill Wrong and Right fields!");
        return;
      }
      state.mistakes.unshift({ wrong, right, note: note || "Remember this!" });
      saveState();
      renderMistakes();
      document.getElementById("mistakeWrong").value = "";
      document.getElementById("mistakeRight").value = "";
      document.getElementById("mistakeNote").value = "";
      showToast("Added to Mistake Bank! 📝");
    });

    // AI Tutor Tab
    document.getElementById("saveApiKeyBtn").addEventListener("click", () => {
      state.geminiApiKey = document.getElementById("geminiApiKeyInput").value.trim();
      state.geminiModel = document.getElementById("geminiModelSelect").value;
      saveState();
      showToast(state.geminiApiKey ? "Gemini AI Key Saved! 🤖✅" : "API Key Cleared.");
    });

    document.getElementById("aiChatSendBtn").addEventListener("click", sendAiChatMessage);
    document.getElementById("aiChatInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") sendAiChatMessage();
    });
    document.getElementById("aiChatMicBtn").addEventListener("click", (e) => {
      const btn = e.target;
      btn.textContent = "🔴";
      startSpeechRecognition(
        (spoken) => {
          document.getElementById("aiChatInput").value = spoken;
          sendAiChatMessage();
        },
        () => {
          btn.textContent = "🎙️";
        }
      );
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
