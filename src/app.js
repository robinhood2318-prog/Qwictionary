(function () {
  "use strict";
  var PACKS = window.WS_PACKS;
  var PAR = { 4: 8, 5: 9 };
  var START_HINTS = 10;
  var KEY = "wordsleuth.v1";

  // ---------- dictionary ----------
  var DICT = { 4: new Set(), 5: new Set() };
  [4, 5].forEach(function (n) {
    var s = window.WS_DICT[n];
    for (var i = 0; i < s.length; i += n) DICT[n].add(s.substr(i, n).toUpperCase());
  });
  var FACT = {}, PACK_OF = {};
  PACKS.forEach(function (p) { p.words.forEach(function (w) { FACT[w[0]] = w[1]; PACK_OF[w[0]] = p; }); });
  function packById(id) { for (var i = 0; i < PACKS.length; i++) if (PACKS[i].id === id) return PACKS[i]; return null; }

  // ---------- storage ----------
  var memStore = null;
  function defaults() { return { solved: {}, skipped: {}, hints: START_HINTS, hintsUsed: 0, gaveUp: 0, mpGames: 0, current: null, hintsOn: false, showTut: true }; }
  function load() {
    var raw = null;
    try { raw = window.localStorage.getItem(KEY); } catch (e) { raw = memStore; }
    if (!raw) return defaults();
    try { var d = JSON.parse(raw), base = defaults(); for (var k in base) if (!(k in d)) d[k] = base[k]; return d; } catch (e) { return defaults(); }
  }
  function save() {
    var raw = JSON.stringify(S);
    try { window.localStorage.setItem(KEY, raw); } catch (e) { memStore = raw; }
  }
  var S = load();

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function solvedCount(p) { return p.words.filter(function (w) { return S.solved[w[0]]; }).length; }
  function totalSolved() { return Object.keys(S.solved).filter(function (w) { return FACT[w]; }).length; }
  function totalWords() { return PACKS.reduce(function (a, p) { return a + p.words.length; }, 0); }
  function scoreOf(guess, target) { var n = 0; for (var i = 0; i < target.length; i++) if (guess.indexOf(target[i]) >= 0) n++; return n; }
  function parText(a, par) { var d = a - par; return d === 0 ? "Level par" : d < 0 ? (-d) + " under par" : d + " over par"; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  var toastTimer;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, 1600);
  }

  // ---------- screens ----------
  var current = "home";
  function show(name) {
    document.querySelectorAll(".screen").forEach(function (s) { s.classList.toggle("active", s.id === "scr-" + name); });
    current = name;
    closePicker();
    $("toast").classList.remove("show");
    if (name === "home") renderHome();
    if (name === "settings") renderSettings();
    if (name === "stats") renderStats();
    if (name === "mpsetup") renderMpSetup();
  }

  function modal(html) { $("modal").innerHTML = html; $("overlay").classList.add("show"); }
  function closeModal() { $("overlay").classList.remove("show"); }

  // ---------- home ----------
  function renderHome() {
    var packsDone = PACKS.filter(function (p) { return solvedCount(p) === p.words.length; }).length;
    if (0) $("home-chips").innerHTML =
      '<div class="chip"><b>' + totalSolved() + "</b><span>Facts</span></div>" +
      '<div class="chip"><b>' + lenSolved(4) + "/" + lenTotal(4) + "</b><span>4-letter</span></div>" +
      '<div class="chip"><b>' + lenSolved(5) + "/" + lenTotal(5) + "</b><span>5-letter</span></div>";
    [4, 5].forEach(function (n) {
      var resume = S.current && S.current.target && S.current.len === n;
      $("play" + n).innerHTML = (resume ? "▶ Continue · " : "Play · ") + n + " letters";
    });
  }

  // ---------- word picking (themes stay hidden from the player) ----------
  function wordsOfLen(n) { var a = []; PACKS.forEach(function (p) { if (p.len === n) p.words.forEach(function (w) { a.push(w[0]); }); }); return a; }
  function lenTotal(n) { return wordsOfLen(n).length; }
  function lenSolved(n) { return wordsOfLen(n).filter(function (w) { return S.solved[w]; }).length; }
  function pickWord(n) {
    var all = wordsOfLen(n), unsolved = all.filter(function (w) { return !S.solved[w]; });
    var fresh = unsolved.filter(function (w) { return !S.skipped[w]; });
    var pool = fresh.length ? fresh : unsolved.length ? unsolved : all;
    return { word: pool[Math.floor(Math.random() * pool.length)], replay: !unsolved.length };
  }
  function startLen(n) {
    if (S.current && S.current.target && S.current.len === n) { G = S.current; G.locked = G.locked || []; show("game"); renderGame(); return; }
    var pk = pickWord(n);
    G = newGame("single", n, pk.word, PACK_OF[pk.word].id);
    G.replay = pk.replay;
    S.current = G; save();
    show("game"); renderGame();
    if (pk.replay) toast("All " + n + "-letter facts unlocked! Replaying.");
  }

  // ---------- game ----------
  var G = null; // active game
  function newGame(mode, len, target, packId) {
    return { mode: mode, len: len, target: target, packId: packId || null, guesses: [], marks: {}, hinted: [], locked: [], input: "", done: false, hintsThis: 0 };
  }

  var KB = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

  function renderGame() {
    if (!G) return;
    var p = packById(G.packId);
    var title = G.mode === "mp" ? "Round " + (M.round + 1) + " · " + esc(M.players[M.turn].name) : G.len + "-letter word";
    $("g-title").innerHTML = title;
    $("g-attempts").innerHTML = "<b>" + G.guesses.length + "</b> attempt" + (G.guesses.length === 1 ? "" : "s");
    $("g-par").textContent = G.len + " letters · par " + PAR[G.len];
    $("g-hints").innerHTML = G.mode === "mp" || !S.hintsOn ? "" : "💡" + S.hints;
    var board = $("board");
    board.className = "board len" + G.len;
    var html = "";
    G.guesses.forEach(function (g) {
      var sc = scoreOf(g, G.target), win = g === G.target;
      html += '<div class="row"><div class="score ' + (win ? "win" : sc ? "pos" : "zero") + '">' + (win ? "✓" : sc) + "</div>";
      for (var i = 0; i < g.length; i++) {
        var L = g[i], cls = win ? "solved" : markClass(L);
        html += '<div class="tile ' + cls + '" data-mark="' + L + '">' + L + "</div>";
      }
      html += "</div>";
    });
    if (!G.done) {
      html += '<div class="row input" id="input-row"><div class="score blank"></div>';
      for (var j = 0; j < G.len; j++) {
        var ch = G.input[j];
        html += '<div class="tile ' + (ch ? markClass(ch) + (j === G.input.length - 1 ? " typed" : "") : "empty") + '">' + (ch || "") + "</div>";
      }
      html += "</div>";
    }
    board.innerHTML = html;
    board.scrollTop = board.scrollHeight;
    renderKeys();
  }

  // Letters ruled out automatically (a guess scored 0) are filled red;
  // letters the player marked by hand get a red or green border.
  function markClass(L) {
    if (G.locked && G.locked.indexOf(L) >= 0) return "dead";
    return G.marks[L] || "";
  }

  function renderKeys() {
    var html = "";
    KB.forEach(function (row, r) {
      html += '<div class="krow">';
      for (var i = 0; i < row.length; i++) {
        var L = row[i];
        var mc = markClass(L);
        html += '<button class="key ' + mc + '" data-key="' + L + '"' + (mc === "dead" ? ' aria-disabled="true"' : "") + ">" + L + "</button>";
      }
      if (r === 2) html += '<button class="key wide" data-key="BACK" aria-label="Delete">⌫</button>';
      html += "</div>";
    });
    $("keys-grid").innerHTML = html;
    var sub = $("btn-submit");
    sub.classList.toggle("ready", G.input.length === G.len);
    $("btn-hint").style.display = G.mode === "mp" || !S.hintsOn ? "none" : "";
    $("btn-hint").disabled = G.done;
  }

  function markLocked(L) {
    if (G.hinted.indexOf(L) >= 0) { toast(L + " is definitely in the word"); return true; }
    if (G.locked.indexOf(L) >= 0) { toast(L + " is not in the word (scored 0)"); return true; }
    return false;
  }
  function setMark(L, state) {
    if (!G || G.done || markLocked(L)) return;
    if (state) G.marks[L] = state; else delete G.marks[L];
    persist(); renderGame();
  }
  var pickerLetter = null;
  function openPicker(tile) {
    var L = tile.dataset.mark;
    if (!G || G.done || markLocked(L)) return;
    pickerLetter = L;
    var cur = G.marks[L] || "";
    var pk = $("picker");
    pk.innerHTML = [["out", "Out"], ["in", "In"], ["", "Clear"]].map(function (o) {
      return '<button class="mini ' + (o[0] || "none") + (cur === o[0] ? " current" : "") + '" data-pick="' + (o[0] || "none") + '" aria-label="' + o[1] + '">' + L + "</button>";
    }).join("");
    var app = $("app").getBoundingClientRect(), r = tile.getBoundingClientRect();
    pk.classList.add("show");
    var w = pk.offsetWidth, h = pk.offsetHeight;
    var left = Math.min(Math.max(r.left - app.left + r.width / 2 - w / 2, 6), app.width - w - 6);
    var top = r.top - app.top - h - 10, below = top < 6;
    if (below) top = r.bottom - app.top + 10;
    pk.style.left = left + "px"; pk.style.top = top + "px";
    pk.classList.toggle("below", below);
    pk.style.setProperty("--arrow", (r.left - app.left + r.width / 2 - left) + "px");
  }
  function closePicker() { pickerLetter = null; $("picker").classList.remove("show"); }

  function typeLetter(L) {
    if (!G || G.done) return;
    if (G.locked && G.locked.indexOf(L) >= 0) { toast(L + " is not in the word"); return; }
    if (G.input.length < G.len) { G.input += L; renderGame(); }
  }
  function backspace() { if (!G || G.done) return; G.input = G.input.slice(0, -1); renderGame(); }

  function shakeInput(msg) {
    toast(msg);
    var r = $("input-row"); if (r) { r.classList.remove("shake"); void r.offsetWidth; r.classList.add("shake"); }
  }

  function submit() {
    if (!G || G.done) return;
    var w = G.input;
    if (w.length < G.len) return shakeInput("Type a " + G.len + "-letter word");
    if (!DICT[G.len].has(w)) return shakeInput("Not in the word list");
    if (G.guesses.indexOf(w) >= 0) return shakeInput("You've already tried that");
    G.guesses.push(w); G.input = "";
    if (w !== G.target && scoreOf(w, G.target) === 0) {
      for (var i = 0; i < w.length; i++) { G.marks[w[i]] = "out"; if (G.locked.indexOf(w[i]) < 0) G.locked.push(w[i]); }
    }
    if (w !== G.target && scoreOf(w, G.target) === G.len) {
      for (var j = 0; j < w.length; j++) { G.marks[w[j]] = "in"; if (G.hinted.indexOf(w[j]) < 0) G.hinted.push(w[j]); }
      toast("All " + G.len + " letters are right! Now find the order.");
    }
    if (w === G.target) { G.done = true; persist(); renderGame(); setTimeout(onSolved, 450); return; }
    persist(); renderGame();
  }

  function persist() { if (G && G.mode === "single") { S.current = G.done ? null : G; save(); } }

  function useHint() {
    if (!G || G.done || G.mode === "mp" || !S.hintsOn) return;
    if (S.hints <= 0) { toast("No hints left. Solve words to earn more."); return; }
    var left = G.target.split("").filter(function (L) { return G.marks[L] !== "in"; });
    if (!left.length) { toast("You know every letter. Now find the order!"); return; }
    var L = left[Math.floor(Math.random() * left.length)];
    G.marks[L] = "in"; G.hinted.push(L); G.hintsThis++;
    S.hints--; S.hintsUsed++;
    persist(); save(); renderGame();
    toast("Hint: " + L + " is in the word");
  }

  // ---------- results ----------
  function onSolved() {
    if (G.mode === "mp") return mpTurnDone(false);
    var a = G.guesses.length, par = PAR[G.len], w = G.target, first = !S.solved[w];
    if (first) { S.solved[w] = { a: a, h: G.hintsThis, t: Date.now() }; if (S.hintsOn) S.hints += 1; delete S.skipped[w]; }
    else if (a < S.solved[w].a) S.solved[w].a = a;
    S.current = null; save();
    modal('<div class="kicker">You solved</div><h3>' + w + "</h3><p>in <b>" + a + "</b> attempt" + (a === 1 ? "" : "s") +
      ' &nbsp;<span class="verdict' + (a > par ? " over" : "") + '">' + parText(a, par) + "</span></p>" +
      '<div class="fact">' + esc(FACT[w]) + "</div>" +
      (first && S.hintsOn ? '<p style="font-size:13px;color:var(--muted)">+1 hint</p>' : "") +
      '<div class="btns"><button class="btn primary" data-act="next" data-len="' + G.len + '">Play next word</button>' +
      '<button class="btn secondary" data-act="home">Back to menu</button></div>');
  }

  function playNext(n) { closeModal(); startLen(+n); }

  function openGameMenu() {
    closePicker();
    var mp = G && G.mode === "mp";
    modal('<div class="kicker">' + (mp ? "Multiplayer" : "Paused") + '</div><h3 style="font-size:20px;letter-spacing:0">Menu</h3><div class="btns">' +
      '<button class="btn primary" data-act="close">Resume</button>' +
      '<button class="btn secondary" data-act="howto">How to play</button>' +
      '<button class="btn secondary" data-act="giveup">' + (mp ? "Give up (scores par + 5)" : "Give up & reveal word") + "</button>" +
      '<button class="btn ghost" data-act="' + (mp ? "mpquit" : "home") + '">' + (mp ? "Quit match" : "Save & back to menu") + "</button></div>");
  }

  function giveUp() {
    if (!G) return;
    if (G.mode === "mp") { G.done = true; closeModal(); return mpTurnDone(true); }
    S.gaveUp++; S.skipped[G.target] = true; S.current = null; save();
    var w = G.target; G.done = true; renderGame();
    modal('<div class="kicker">The hidden word was</div><h3>' + w + '</h3><p style="color:var(--muted);font-size:14px">The fact stays locked. This word will come back later.</p>' +
      '<div class="btns"><button class="btn primary" data-act="next" data-len="' + G.len + '">Try another word</button><button class="btn secondary" data-act="home">Back to menu</button></div>');
  }

  // ---------- collection ----------
  function renderCollection() {
    var q = ($("search").value || "").trim().toLowerCase();
    var html = "", n = 0;
    [4, 5].forEach(function (len) {
      var items = Object.keys(S.solved).filter(function (w) { return FACT[w] && w.length === len && (!q || w.toLowerCase().indexOf(q) >= 0 || FACT[w].toLowerCase().indexOf(q) >= 0); })
        .sort(function (a, b) { return S.solved[b].t - S.solved[a].t; });
      if (!items.length) return;
      html += '<div class="section-title">' + len + "-letter words</div>";
      items.forEach(function (w) {
        n++;
        html += '<div class="fact-card"><div class="w">' + w.split("").map(function (c) { return "<span>" + c + "</span>"; }).join("") +
          "</div><p>" + esc(FACT[w]) + "</p><small>Solved in " + S.solved[w].a + " attempts</small></div>";
      });
    });
    $("coll-count").textContent = totalSolved() + " of " + totalWords() + " facts unlocked";
    $("coll-list").innerHTML = n ? html : '<div class="empty-note">' + (q ? "No facts match “" + esc(q) + "”." : "Solve hidden words to unlock facts.<br>They'll be collected here.") + "</div>";
  }

  // ---------- settings ----------
  function toggleRow(key, title, sub) {
    return '<label class="setting"><div><b>' + title + "</b><span>" + sub + '</span></div><input type="checkbox" class="switch" data-setting="' + key + '"' + (S[key] ? " checked" : "") + "></label>";
  }
  function renderSettings() {
    $("settings-body").innerHTML =
      toggleRow("hintsOn", "Hints", "Show a HINT button in single player. A hint reveals one letter of the hidden word. You earn 1 hint per solved word.") +
      toggleRow("showTut", "How to Play at start", "Show the How to Play guide every time the app opens.") +
      '<div style="margin-top:26px"><button class="btn ghost" data-act="reset">Reset all progress</button></div>';
  }

  // ---------- stats ----------
  function renderStats() {
    var arr = Object.keys(S.solved).filter(function (w) { return FACT[w]; }).map(function (w) { return S.solved[w]; });
    var att = arr.map(function (x) { return x.a; });
    var avg = att.length ? (att.reduce(function (a, b) { return a + b; }, 0) / att.length).toFixed(1) : "–";
    var best = att.length ? Math.min.apply(null, att) : "–";
    var underPar = Object.keys(S.solved).filter(function (w) { return FACT[w] && S.solved[w].a <= PAR[w.length]; }).length;
    var b = [["1–4", 1, 4], ["5–8", 5, 8], ["9–12", 9, 12], ["13–16", 13, 16], ["17+", 17, 999]];
    var counts = b.map(function (x) { return att.filter(function (a) { return a >= x[1] && a <= x[2]; }).length; });
    var mx = Math.max.apply(null, counts.concat([1]));
    $("stats-body").innerHTML = '<div class="stat-grid">' +
      st(arr.length, "Words solved") + st(avg, "Avg attempts") + st(best, "Best solve") + st(underPar, "At or under par") +
      st(S.gaveUp, "Gave up") + st(S.mpGames, "Multiplayer games") + (S.hintsOn ? st(S.hintsUsed, "Hints used") + st(S.hints, "Hints left") : "") +
      '</div><div class="dist"><div class="section-title" style="margin:0 0 6px">Attempts per solve</div>' +
      b.map(function (x, i) { return '<div class="line"><span>' + x[0] + '</span><i style="width:' + (counts[i] / mx * 70) + '%"></i><b>' + counts[i] + "</b></div>"; }).join("") + "</div>";
    function st(v, l) { return '<div class="stat"><b>' + v + "</b><span>" + l + "</span></div>"; }
  }

  // ---------- tutorial ----------
  var tutPage = 0;
  function demoRow(word, score, marks) {
    var cls = score === "✓" ? "win" : score ? "pos" : "zero";
    return '<div class="row"><div class="score ' + cls + '">' + score + "</div>" + word.split("").map(function (c, i) {
      return '<div class="tile ' + (marks && marks[i] ? marks[i] : "") + '">' + c + "</div>"; }).join("") + "</div>";
  }
  var TUT = [
    ["Find the hidden word", "There's a hidden word, 4 or 5 letters long, with no repeated letters. Type any real word of the same length and press <b>Submit</b>.", ""],
    ["Read the circle", "The circle shows how many letters your guess shares with the hidden word. Position doesn't matter. A red <b>0</b> is gold dust: every letter in that word is out!",
      demoRow("GIRL", 1) + demoRow("HEAT", 1) + demoRow("JOCK", 0) + '<div style="font-size:12px;color:var(--muted)">Hidden word here: NOSE</div>'],
    ["Mark your deductions", "Touch and hold a letter tile to mark it <b style='color:var(--red)'>out</b> (red). Hold again to mark it <b style='color:var(--green-dark)'>in</b> (green), and once more to clear it. When a guess scores 0, its letters turn red automatically. Your marks show on the keyboard too.",
      demoRow("JOCK", 0, ["out", "in", "out", "out"]) + demoRow("MONY", 2, ["", "in", "in", ""]) + demoRow("NOSE", "✓", ["solved", "solved", "solved", "solved"])],
    ["Facts & friends", "Choose a 4- or 5-letter game. Every word you solve reveals a fascinating fact about it. Try to beat <b>par</b>, and challenge friends in pass-and-play <b>Multiplayer</b>. Hints can be switched on in <b>Settings</b>.", ""]
  ];
  function renderTut() {
    var t = TUT[tutPage];
    $("tut-body").innerHTML = '<div class="dots">' + TUT.map(function (_, i) { return '<i class="' + (i === tutPage ? "on" : "") + '"></i>'; }).join("") + "</div>" +
      "<h3>" + t[0] + "</h3><p>" + t[1] + "</p>" + (t[2] ? '<div class="demo">' + t[2] + "</div>" : "") +
      '<div class="btns" style="display:flex;gap:8px;margin-top:10px">' +
      (tutPage > 0 ? '<button class="btn secondary" data-act="tutprev" style="flex:1">Back</button>' : "") +
      '<button class="btn primary" data-act="tutnext" style="flex:2">' + (tutPage === TUT.length - 1 ? "Let's play" : "Next") + "</button></div>" +
      '<label class="dontshow"><input type="checkbox" data-setting="hideTut"' + (S.showTut ? "" : " checked") + "> Don't show this when the app opens</label>";
  }
  var tutReturn = "home";
  function openTut(ret) { tutPage = 0; tutReturn = ret || "home"; show("tutorial"); renderTut(); }

  // ---------- multiplayer ----------
  var MPC = { n: 2, len: 4, rounds: 3, names: ["Player 1", "Player 2", "Player 3", "Player 4"] };
  var M = null;
  function seg(name, vals, cur, labels) {
    return '<div class="seg">' + vals.map(function (v, i) { return '<button class="' + (v === cur ? "on" : "") + '" data-seg="' + name + '" data-val="' + v + '">' + (labels ? labels[i] : v) + "</button>"; }).join("") + "</div>";
  }
  function renderMpSetup() {
    var html = '<div class="field"><label>Players</label>' + seg("n", [2, 3, 4], MPC.n) + "</div>" +
      '<div class="field"><label>Names</label>';
    for (var i = 0; i < MPC.n; i++) html += '<input class="name-input" maxlength="14" data-name="' + i + '" value="' + esc(MPC.names[i]) + '">';
    html += '</div><div class="field"><label>Word length</label>' + seg("len", [4, 5], MPC.len, ["4 letters", "5 letters"]) + "</div>" +
      '<div class="field"><label>Rounds</label>' + seg("rounds", [1, 3, 5], MPC.rounds) + "</div>" +
      '<p style="font:14px/1.5 var(--serif);color:var(--muted)">Everyone plays the same hidden word each round, taking turns on this phone. Fewest attempts wins; scores are shown against par, like golf. Hints are off.</p>' +
      '<button class="btn primary" data-act="mpstart">Start match</button>';
    $("mp-body").innerHTML = html;
  }
  function mpStart() {
    var pool = [];
    PACKS.forEach(function (p) { if (p.len === MPC.len) p.words.forEach(function (w) { pool.push(w[0]); }); });
    shuffle(pool);
    M = { len: MPC.len, rounds: MPC.rounds, round: 0, turn: 0, words: pool.slice(0, MPC.rounds),
      players: MPC.names.slice(0, MPC.n).map(function (n, i) { return { name: (n || "").trim() || "Player " + (i + 1), scores: [], gave: [] }; }) };
    mpPass();
  }
  function mpPass() {
    var pl = M.players[M.turn];
    $("pass-body").innerHTML = '<div style="font-size:13px;text-transform:uppercase;letter-spacing:.1em;color:var(--muted)">Round ' + (M.round + 1) + " of " + M.rounds + " · " + M.len + ' letters</div>' +
      '<p style="margin:18px 0 0">Pass the phone to</p><div class="big">' + esc(pl.name) + "</div><p>Everyone else, no peeking!</p>" +
      '<button class="btn primary" style="max-width:240px;margin-top:18px" data-act="mpready">I\'m ready</button>' +
      '<button class="btn ghost" style="margin-top:8px" data-act="mpquit">Quit match</button>';
    show("pass");
  }
  function mpReady() { G = newGame("mp", M.len, M.words[M.round], null); show("game"); renderGame(); }
  function mpTurnDone(gaveUp) {
    var pl = M.players[M.turn], par = PAR[M.len], a = gaveUp ? Math.max(G.guesses.length, par) + 5 : G.guesses.length;
    pl.scores[M.round] = a; pl.gave[M.round] = gaveUp;
    var last = M.turn === M.players.length - 1;
    modal('<div class="kicker">' + esc(pl.name) + (gaveUp ? " gave up" : " solved it") + "</div><h3>" + (gaveUp ? "• • •" : "✓") + "</h3><p><b>" + a + "</b> point" + (a === 1 ? "" : "s") +
      (gaveUp ? " (par + 5 penalty)" : "") + ' &nbsp;<span class="verdict' + (a > par ? " over" : "") + '">' + parText(a, par) + "</span></p>" +
      (last ? "" : '<p style="color:var(--muted);font-size:14px">Don\'t reveal the word!</p>') +
      '<div class="btns"><button class="btn primary" data-act="mpafter">' + (last ? "See round results" : "Next player") + "</button></div>");
  }
  function total(p) { return p.scores.reduce(function (a, b) { return a + (b || 0); }, 0); }
  function scoreTable() {
    var par = PAR[M.len], ranked = M.players.slice().sort(function (a, b) { return total(a) - total(b); });
    var best = total(ranked[0]);
    return '<table class="scores"><tr><th>Player</th><th>This round</th><th>Total</th><th>vs par</th></tr>' + ranked.map(function (p) {
      var t = total(p), d = t - par * p.scores.length;
      return '<tr class="' + (t === best ? "lead" : "") + '"><td>' + esc(p.name) + "</td><td>" + p.scores[M.round] + "</td><td>" + t + "</td><td>" + (d > 0 ? "+" + d : d === 0 ? "E" : d) + "</td></tr>";
    }).join("") + "</table>";
  }
  function mpAfter() {
    closeModal();
    if (M.turn < M.players.length - 1) { M.turn++; return mpPass(); }
    var w = M.words[M.round], lastRound = M.round === M.rounds - 1;
    var html = '<div class="kicker">Round ' + (M.round + 1) + ' · the word was</div><h3>' + w + '</h3><div class="fact">' + esc(FACT[w]) + "</div>" + scoreTable();
    if (lastRound) {
      S.mpGames++; save();
      var best = Math.min.apply(null, M.players.map(total));
      var winners = M.players.filter(function (p) { return total(p) === best; }).map(function (p) { return esc(p.name); });
      html += '<h4>' + (winners.length > 1 ? "It's a tie: " + winners.join(" & ") + "!" : "🏆 " + winners[0] + " wins!") + "</h4>" +
        '<div class="btns"><button class="btn primary" data-act="mprematch">Rematch</button><button class="btn secondary" data-act="mpquit">Back to menu</button></div>';
    } else html += '<div class="btns"><button class="btn primary" data-act="mpnextround">Next round</button></div>';
    modal(html);
  }
  function mpNextRound() { closeModal(); M.round++; M.turn = 0; mpPass(); }

  function resetAll() {
    modal('<h3 style="font-size:20px;letter-spacing:0">Reset progress?</h3><p>This clears every unlocked fact, your statistics and hints. It can\'t be undone.</p><div class="btns"><button class="btn danger" data-act="resetyes">Reset everything</button><button class="btn secondary" data-act="close">Cancel</button></div>');
  }

  // ---------- events ----------
  var pressTimer = null, longPressed = false;
  document.addEventListener("pointerdown", function (e) {
    var k = e.target.closest("[data-mark]");
    if (!k) return;
    longPressed = false;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(function () { longPressed = true; openPicker(k); if (navigator.vibrate) try { navigator.vibrate(20); } catch (er) {} }, 400);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) { document.addEventListener(ev, function () { clearTimeout(pressTimer); }); });
  document.addEventListener("contextmenu", function (e) { if (e.target.closest("[data-key],[data-mark]")) e.preventDefault(); });

  document.addEventListener("click", function (e) {
    var pick = e.target.closest("[data-pick]");
    if (pick) { var L = pickerLetter; closePicker(); if (L) setMark(L, pick.dataset.pick === "none" ? null : pick.dataset.pick); return; }
    if ($("picker").classList.contains("show") && !(longPressed && e.target.closest("[data-mark]"))) { closePicker(); if (!e.target.closest("[data-key]")) return; }
    var t = e.target.closest("[data-key],[data-mark],[data-act],[data-len],[data-seg],[data-go]");
    if (!t) { if (e.target.id === "overlay" && document.querySelector("#modal [data-act=close]")) closeModal(); return; }
    if (t.dataset.key) return t.dataset.key === "BACK" ? backspace() : typeLetter(t.dataset.key);
    if (t.dataset.mark) { if (longPressed) { longPressed = false; return; } if (!G.done) toast("Touch and hold a tile to colour it"); return; }
    if (t.dataset.seg) { MPC[t.dataset.seg] = +t.dataset.val; return renderMpSetup(); }
    if (t.dataset.go) return show(t.dataset.go);
    var act = t.dataset.act;
    if (!act && t.dataset.len) return startLen(+t.dataset.len);
    switch (act) {
      case "submit": submit(); break;
      case "hint": useHint(); break;
      case "menu": openGameMenu(); break;
      case "close": closeModal(); break;
      case "home": closeModal(); show("home"); break;
      case "next": playNext(t.dataset.len); break;
      case "giveup": closeModal(); giveUp(); break;
      case "howto": closeModal(); openTut("game"); break;
      case "tutnext": if (tutPage < TUT.length - 1) { tutPage++; renderTut(); } else { show(tutReturn); if (tutReturn === "game") renderGame(); } break;
      case "tutprev": tutPage--; renderTut(); break;
      case "tutorial": openTut("home"); break;
      case "mpstart": mpStart(); break;
      case "mpready": mpReady(); break;
      case "mpafter": mpAfter(); break;
      case "mpnextround": mpNextRound(); break;
      case "mprematch": closeModal(); mpStart(); break;
      case "mpquit": closeModal(); M = null; G = null; show("home"); break;
      case "reset": resetAll(); break;
      case "resetyes": var keep = { hintsOn: S.hintsOn, showTut: S.showTut }; S = defaults(); S.hintsOn = keep.hintsOn; S.showTut = keep.showTut; save(); closeModal(); show("home"); toast("Progress reset"); break;
    }
  });
  document.addEventListener("change", function (e) {
    var k = e.target.dataset && e.target.dataset.setting;
    if (!k) return;
    if (k === "hideTut") S.showTut = !e.target.checked; else S[k] = e.target.checked;
    if (k === "hintsOn" && S.hintsOn && !S.hints) S.hints = START_HINTS;
    save();
  });
  document.addEventListener("input", function (e) {
    if (e.target.dataset && e.target.dataset.name) MPC.names[+e.target.dataset.name] = e.target.value;
  });
  document.addEventListener("keydown", function (e) {
    if (current !== "game" || $("overlay").classList.contains("show") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[a-zA-Z]$/.test(e.key)) typeLetter(e.key.toUpperCase());
    else if (e.key === "Backspace") backspace();
    else if (e.key === "Enter") { e.preventDefault(); submit(); }
  });

  // Android hardware back button (Capacitor)
  function onBack() {
    if ($("picker").classList.contains("show")) return closePicker();
    if ($("overlay").classList.contains("show")) { if (document.querySelector("#modal [data-act=close]")) closeModal(); return; }
    if (current === "game") return openGameMenu();
    if (current === "pass") return;
    if (current !== "home") return show(current === "tutorial" ? tutReturn : "home");
    var App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (App && App.exitApp) App.exitApp();
  }
  try {
    var App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (App && App.addListener) App.addListener("backButton", onBack);
  } catch (e) {}

  // ---------- boot ----------
  show("home");
  if (S.showTut) openTut("home");
  window.__ws = { state: function () { return S; }, game: function () { return G; } }; // for testing
})();
