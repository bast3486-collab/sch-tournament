'use strict';
const KEY = 'sch-tournament-v1';
const $ = id => document.getElementById(id);
let catalog = null, byId = {}, state = null;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const typeLabel = { album: 'Album', ep: 'EP', single: 'Single', collab: 'Featuring', compile: 'Compilation', autre: 'Hors album' };

// ---------- stockage ----------
function save() { localStorage.setItem(KEY, JSON.stringify(state)); }
function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }

// ---------- tournoi ----------
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function roundName(r, total) {
  const left = total - r; // nb de tours restants (1 = finale)
  return left === 1 ? 'Finale' : left === 2 ? 'Demi-finales' : left === 3 ? 'Quarts de finale' : left === 4 ? 'Huitièmes de finale'
    : left === 5 ? 'Seizièmes de finale' : r === 0 ? 'Premier tour' : `Tour ${r + 1}`;
}
function createTournament(ids, tracks = null, label = 'Discographie complète') {
  const n = ids.length;
  let P = 1; while (P < n) P *= 2;
  const byes = P - n, nRounds = Math.log2(P);
  const pool = shuffle(ids.slice());
  // Les exemptions sont réparties : un match sur deux reçoit une exemption tant qu'il en reste
  const r0 = [];
  const half = P / 2;
  const byeSlots = new Set();
  for (let k = 0; k < byes; k++) byeSlots.add(Math.floor(k * half / byes));
  let p = 0;
  for (let m = 0; m < half; m++) {
    if (byeSlots.has(m)) r0.push({ a: pool[p++], b: null, w: pool[p - 1], bye: true });
    else r0.push({ a: pool[p++], b: pool[p++], w: null });
  }
  const rounds = [r0];
  for (let r = 1; r < nRounds; r++) rounds.push(Array.from({ length: P / 2 ** (r + 1) }, () => ({ a: null, b: null, w: null })));
  state = { createdAt: Date.now(), n, byes, rounds, history: [], label, tracks };
  if (tracks) tracks.forEach(t => byId[t.id] = t);
  for (let m = 0; m < r0.length; m++) if (r0[m].bye) propagate(0, m);
  save();
}
function propagate(r, m) {
  if (r + 1 >= state.rounds.length) return;
  const nx = state.rounds[r + 1][m >> 1];
  nx[m % 2 ? 'b' : 'a'] = state.rounds[r][m].w;
}
function currentMatch() {
  for (let r = 0; r < state.rounds.length; r++)
    for (let m = 0; m < state.rounds[r].length; m++) {
      const x = state.rounds[r][m];
      if (!x.w && x.a && x.b) return { r, m };
    }
  return null;
}
function playableCount() { return state.rounds.flat().filter(x => !x.bye).length; }
function playedCount() { return state.rounds.flat().filter(x => !x.bye && x.w).length; }
function champion() { const f = state.rounds[state.rounds.length - 1][0]; return f.w; }

function vote(side) {
  const c = currentMatch(); if (!c) return;
  const x = state.rounds[c.r][c.m];
  if (x.w) return; // un vote validé ne peut pas être modifié
  x.w = side === 'a' ? x.a : x.b;
  propagate(c.r, c.m);
  state.history.push([c.r, c.m]);
  save();
  route();
}
function undo() {
  const last = state.history.pop(); if (!last) return;
  const [r, m] = last;
  state.rounds[r][m].w = null;
  if (r + 1 < state.rounds.length) state.rounds[r + 1][m >> 1][m % 2 ? 'b' : 'a'] = null;
  save(); route();
}

// ---------- vues ----------
function show(id) {
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== id;
  $('navBracket').hidden = !state || id === 'bracketView';
  $('navDuel').hidden = !state || id === 'duel' || !currentMatch();
  stopAudio();
  window.scrollTo(0, 0);
}
// Un seul extrait à la fois : on mémorise tous les lecteurs déjà lancés (même retirés de la page)
const knownAudio = new Set();
function stopAudio(except) {
  document.querySelectorAll('audio').forEach(a => knownAudio.add(a));
  knownAudio.forEach(a => { if (a !== except) { a.pause(); if (!a.isConnected) { a.removeAttribute('src'); a.load(); knownAudio.delete(a); } } });
}
// Entre onglets : quand un onglet du site lance un son, tous les autres onglets se coupent
const audioChannel = 'BroadcastChannel' in window ? new BroadcastChannel('sch-audio') : null;
if (audioChannel) audioChannel.onmessage = () => stopAudio();
window.addEventListener('storage', e => { if (e.key === 'sch-audio-ping') stopAudio(); }); // repli
document.addEventListener('play', e => {
  if (!(e.target instanceof HTMLMediaElement)) return;
  knownAudio.add(e.target); stopAudio(e.target);
  if (audioChannel) audioChannel.postMessage('play'); else localStorage.setItem('sch-audio-ping', Date.now());
}, true);
// Fermeture / navigation : on coupe tout
window.addEventListener('pagehide', () => stopAudio());
window.addEventListener('beforeunload', () => stopAudio());
document.addEventListener('playing', e => { if (e.target instanceof HTMLMediaElement && !e.target.isConnected) e.target.pause(); }, true);
function trackCard(id, side) {
  const t = byId[id] || { title: '(morceau inconnu)' };
  return `<img src="${esc(t.cover || '')}" alt="" loading="lazy">
    <h3>${esc(t.title)}</h3>
    <div class="meta">${esc(t.artist || 'SCH')}<br>${esc(t.album || '—')} · ${esc(typeLabel[t.albumType] || '')}${t.releaseDate ? ' · ' + esc(t.releaseDate.slice(0, 4)) : ''}</div>
    ${t.hasPreview ? `<audio controls preload="none" src="/api/preview/${esc(t.id)}" data-id="${esc(t.id)}"></audio>` : '<p class="audio-err">Aucun extrait disponible</p>'}
    ${side ? `<button class="gold-btn vote" data-side="${side}">Voter pour ce morceau</button>` : ''}`;
}
function renderDuel() {
  const c = currentMatch();
  if (!c) return renderResults();
  show('duel');
  const x = state.rounds[c.r][c.m];
  const nonBye = state.rounds[c.r].filter(y => !y.bye);
  const idx = nonBye.indexOf(x) + 1;
  $('roundName').textContent = roundName(c.r, state.rounds.length);
  $('matchNum').textContent = `Duel ${idx} / ${nonBye.length} · ${state.label || ''}`;
  const done = playedCount(), tot = playableCount();
  $('progressText').textContent = `${done} / ${tot} duels joués`;
  $('progressBar').style.width = (100 * done / tot) + '%';
  $('cardA').innerHTML = trackCard(x.a, 'a');
  $('cardB').innerHTML = trackCard(x.b, 'b');
  $('undoBtn').disabled = !state.history.length;
  wireAudio();
}
function wireAudio() {
  document.querySelectorAll('audio').forEach(a => {
    a.addEventListener('error', () => {
      const p = document.createElement('p'); p.className = 'audio-err';
      p.textContent = 'Extrait momentanément indisponible — réessayez.';
      if (!a.nextElementSibling || !a.nextElementSibling.classList.contains('audio-err')) a.after(p);
    });
  });
}
function bracketHTML() {
  const cur = currentMatch();
  return state.rounds.map((round, r) => `<div class="bcol"><h4>${roundName(r, state.rounds.length)}</h4>${round.map((x, m) => {
    const cls = id => !id ? '' : x.w ? (x.w === id ? 'w' : 'l') : '';
    const nm = id => id ? esc(byId[id]?.title || id) : (x.bye ? '<i>exempté</i>' : '…');
    return `<div class="bm${cur && cur.r === r && cur.m === m ? ' current' : ''}"><div class="${cls(x.a)}">${nm(x.a)}</div><div class="${cls(x.b)}">${nm(x.b)}</div></div>`;
  }).join('')}</div>`).join('');
}
function renderBracket() { show('bracketView'); $('bracket').innerHTML = bracketHTML(); }
function renderResults() {
  show('results');
  const w = champion(), t = byId[w] || {};
  $('winnerCard').innerHTML = `<img src="${esc(t.cover || '')}" alt=""><div><h1>${esc(t.title)}</h1>
    <p class="meta muted">${esc(t.artist)} · ${esc(t.album || '—')}${t.releaseDate ? ' (' + esc(t.releaseDate.slice(0, 4)) + ')' : ''}</p>
    <audio controls preload="none" src="/api/preview/${esc(t.id)}"></audio></div>`;
  const path = [];
  state.rounds.forEach((round, r) => round.forEach(x => {
    if (x.w === w) path.push(`<li><b>${roundName(r, state.rounds.length)}</b> — ${x.bye ? 'exempté' : 'bat « ' + esc(byId[x.a === w ? x.b : x.a]?.title) + ' »'}</li>`);
  }));
  $('winnerPath').innerHTML = path.join('');
  // classement : par tour atteint
  const reached = {};
  state.rounds.forEach((round, r) => round.forEach(x => { [x.a, x.b].forEach(id => { if (id) reached[id] = r; }); }));
  const groups = {};
  for (const [id, r] of Object.entries(reached)) if (id !== w) (groups[r] ||= []).push(id);
  let rank = 2, html = `<li><b>1. ${esc(t.title)}</b> — vainqueur</li>`;
  for (let r = state.rounds.length - 1; r >= 0; r--) {
    const g = groups[r] || []; if (!g.length) continue;
    const label = r === state.rounds.length - 1 ? 'finaliste' : 'éliminé en ' + roundName(r, state.rounds.length).toLowerCase();
    html += `<li><b>${rank}${g.length > 1 ? '–' + (rank + g.length - 1) : ''}.</b> ${g.map(id => esc(byId[id]?.title)).join(', ')} <span class="muted">— ${label}</span></li>`;
    rank += g.length;
  }
  $('ranking').innerHTML = html;
  $('allMatches').innerHTML = state.rounds.map((round, r) => `<div class="round-block"><h3>${roundName(r, state.rounds.length)}</h3><div class="mlist">${
    round.filter(x => !x.bye).map(x => `<div><b class="gold">${esc(byId[x.w]?.title)}</b> bat ${esc(byId[x.w === x.a ? x.b : x.a]?.title)}</div>`).join('')}</div></div>`).join('');
  $('bracketFinal').innerHTML = bracketHTML();
  wireAudio();
}
function renderHome() {
  show('home');
  $('resumeBtn').hidden = !state;
  $('btResume').hidden = !blind;
  if (blind) $('btResume').textContent = blind.i < blind.qs.length ? `Reprendre le blind test (${blind.i + (blind.phase === 'reveal' ? 1 : 0)} / ${blind.qs.length})` : 'Voir le résultat du blind test';
  if (state) $('resumeBtn').textContent = currentMatch() ? `Reprendre ma progression (${playedCount()} / ${playableCount()} duels)` : 'Voir les résultats du tournoi';
}
function route() {
  const h = location.hash; lastRoute = h;
  if (h === '#blind' && blind) return renderBlind();
  if (!state || h === '' || h === '#' || h === '#blind') return renderHome();
  if (h === '#arbre') return renderBracket();
  return renderDuel();
}

// ---------- catalogue ----------
function renderCatalog() {
  const q = $('catSearch').value.toLowerCase();
  $('catList').innerHTML = catalog.tracks.filter(t => !q || [t.title, t.album, t.artist].join(' ').toLowerCase().includes(q)).map(t =>
    `<div class="row"><div><b>${esc(t.title)}</b><br><span class="muted small">${esc(t.artist)} · ${esc(t.album || '—')} · ${esc(typeLabel[t.albumType] || '')} · ${esc(t.sources.join(', '))}</span></div>
     <span class="tag ${t.hasPreview ? 'ok' : ''}">${t.hasPreview ? 'extrait ✓' : 'sans extrait'}</span></div>`).join('');
}
async function init() {
  state = load();
  try {
    const res = await fetch('/api/catalog');
    if (!res.ok) throw new Error((await res.json()).error);
    catalog = await res.json();
  } catch (e) {
    $('catalogInfo').textContent = 'Le catalogue est en cours de constitution… nouvelle tentative dans 5 s.';
    return setTimeout(init, 5000);
  }
  byId = Object.fromEntries(catalog.tracks.map(t => [t.id, t]));
  if (state && state.tracks) state.tracks.forEach(t => byId[t.id] = t);
  if (state && state.rounds.flat().some(x => (x.a && !byId[x.a]) || (x.b && !byId[x.b]))) state = null; // catalogue réorganisé
  $('statTotal').textContent = catalog.total;
  $('statPreview').textContent = catalog.withPreview;
  $('statSources').textContent = new Set(catalog.tracks.flatMap(t => t.sources)).size;
  $('catalogInfo').textContent = `Catalogue mis à jour le ${new Date(catalog.updatedAt).toLocaleString('fr-FR')} (actualisation automatique chaque semaine).`;
  const n = catalog.withPreview;
  $('sizeSel').innerHTML = `<option value="all">Tous les morceaux avec extrait (${n})</option>` +
    [128, 64, 32, 16, 8].filter(s => s < n).map(s => `<option value="${s}">${s} morceaux tirés au hasard</option>`).join('');
  $('startBtn').disabled = false;
  renderCatalog();
  route();
}

$('startBtn').onclick = () => {
  if (state && currentMatch() && !confirm('Un tournoi est en cours. Le remplacer par un nouveau ?')) return;
  const pool = catalog.tracks.filter(t => t.hasPreview).map(t => t.id);
  const v = $('sizeSel').value;
  createTournament(v === 'all' ? pool : shuffle(pool).slice(0, +v));
  location.hash = '#duel'; route();
};
$('resumeBtn').onclick = () => { location.hash = '#duel'; route(); };
const restart = () => { if (!confirm('Effacer ce tournoi et recommencer ?')) return; localStorage.removeItem(KEY); state = null; location.hash = ''; route(); };
$('restartBtn').onclick = restart; $('restartBtn2').onclick = restart;
$('undoBtn').onclick = undo;
$('navBracket').onclick = () => { location.hash = '#arbre'; };
$('navDuel').onclick = () => { location.hash = '#duel'; };
$('homeLink').onclick = e => { e.preventDefault(); location.hash = ''; route(); };
$('catSearch').oninput = renderCatalog;
document.addEventListener('click', e => { const b = e.target.closest('.vote'); if (b) { b.disabled = true; vote(b.dataset.side); } });
let lastRoute = null;
window.addEventListener('hashchange', () => { if (catalog && location.hash !== lastRoute) route(); });
// ---------- playlist ----------
let playlist = null;
$('resumeBtn').insertAdjacentHTML('afterend', '<button class="outline" id="btResume" hidden></button>');
$('btResume').onclick = () => { location.hash = '#blind'; route(); };
$('plLoad').onclick = async () => {
  const btn = $('plLoad'), info = $('plInfo');
  btn.disabled = true; info.textContent = 'Lecture de la playlist sur Deezer…'; $('plModes').hidden = true;
  try {
    const r = await fetch('/api/playlist?url=' + encodeURIComponent($('plUrl').value));
    const pl = await r.json();
    if (!r.ok) throw new Error(pl.error);
    const tracks = pl.tracks.filter(t => t.hasPreview);
    if (tracks.length < 4) throw new Error('Pas assez de morceaux avec extrait dans cette playlist (4 minimum).');
    playlist = { title: pl.title, tracks };
    info.textContent = `« ${pl.title} » : ${pl.total} morceaux, ${tracks.length} avec extrait (ceux sans extrait sont écartés). Choisis ton mode de jeu :`;
    const n = tracks.length;
    $('btCount').innerHTML = [10, 20, 30, 50].filter(c => c < n).map(c => `<option value="${c}">${c}</option>`).join('') + `<option value="${n}">Tous (${n})</option>`;
    $('plModes').hidden = false;
  } catch (e) { info.textContent = 'Erreur : ' + e.message; }
  btn.disabled = false;
};
$('plBtn').onclick = () => {
  if (!playlist) return;
  if (state && currentMatch() && !confirm('Un tournoi est en cours. Le remplacer par un nouveau ?')) return;
  createTournament(playlist.tracks.map(t => t.id), playlist.tracks, 'Playlist « ' + playlist.title + ' »');
  location.hash = '#duel'; route();
};

// ---------- blind test ----------
const BKEY = 'sch-blindtest-v1';
let blind = (() => { try { return JSON.parse(localStorage.getItem(BKEY)); } catch { return null; } })();
let btAudio = null, btTimer = null, btStart = 0;
const saveBlind = () => blind ? localStorage.setItem(BKEY, JSON.stringify(blind)) : localStorage.removeItem(BKEY);
const btTrack = id => blind.tracks[id];
const simpleTitle = s => (s || '').toLowerCase().replace(/\s*[\(\[].*$/, '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

$('btBtn').onclick = () => {
  if (!playlist) return;
  if (blind && blind.i < blind.qs.length && !confirm('Un blind test est en cours. Le remplacer ?')) return;
  const n = +$('btCount').value;
  const pool = shuffle(playlist.tracks.slice());
  const qs = pool.slice(0, n).map(t => {
    const others = shuffle(playlist.tracks.filter(o => simpleTitle(o.title) !== simpleTitle(t.title)));
    const picked = [];
    for (const o of others) { if (picked.length === 3) break; if (!picked.some(p => simpleTitle(p.title) === simpleTitle(o.title))) picked.push(o); }
    return { id: t.id, choices: shuffle([t.id, ...picked.map(p => p.id)]), answer: null, pts: 0, time: null };
  });
  const tracks = {};
  for (const q of qs) for (const id of q.choices) { const t = playlist.tracks.find(x => x.id === id); tracks[id] = { id, title: t.title, artist: t.artist, album: t.album, cover: t.cover }; }
  blind = { label: playlist.title, qs, tracks, i: 0, score: 0, phase: 'ask', hardcore: $('btMode').value === 'hardcore' };
  saveBlind(); location.hash = '#blind'; route();
};
$('btHome').onclick = () => { location.hash = ''; route(); };
$('btQuit').onclick = () => { if (!confirm('Abandonner ce blind test ?')) return; blind = null; saveBlind(); location.hash = ''; route(); };

function renderBlind() {
  show('blind');
  clearInterval(btTimer);
  const total = blind.qs.length;
  $('btScore').textContent = blind.score;
  $('btLabel').textContent = '« ' + blind.label + ' »' + (blind.hardcore ? ' · 🔥 Hardcore' : '');
  if (blind.i >= total) return renderBlindEnd();
  const q = blind.qs[blind.i], t = btTrack(q.id);
  $('btNum').textContent = `Question ${blind.i + 1} / ${total}`;
  $('btBar').style.width = (100 * (blind.i + (blind.phase === 'reveal' ? 1 : 0)) / total) + '%';
  const rev = blind.phase === 'reveal';
  $('btStage').innerHTML = `
    <div class="bt-player">
      <div class="disc" id="btDisc">${rev ? `<img src="${esc(t.cover || '')}" alt="">` : ''}</div>
      ${rev ? '' : '<button class="gold-btn" id="btPlay">▶ Écouter l\'extrait</button><div class="timer" id="btTime">Lance l\'extrait pour débloquer les réponses</div>'}
      <audio id="btAudio" preload="auto" src="/api/preview/${esc(q.id)}"></audio>
    </div>
    ${blind.hardcore ? (rev ? '' : `<form class="guess" id="btForm" autocomplete="off"><input id="btGuess" placeholder="Tape le titre du morceau…" disabled data-wait="1"><button class="gold-btn" disabled data-wait="1">Valider</button><button type="button" class="ghost" id="btSkip" disabled data-wait="1">Passer</button></form><p class="muted small center-t" id="btHint">Les majuscules, accents, ponctuation et « feat. » sont ignorés, et les petites fautes de frappe sont tolérées.</p>`) : ''}
    <div class="choices"${blind.hardcore ? ' hidden' : ''}>${q.choices.map(id => {
      const c = btTrack(id);
      const cls = rev ? (id === q.id ? ' good' : id === q.answer ? ' bad' : '') : '';
      return `<button class="choice${cls}" data-id="${esc(id)}" ${rev ? 'disabled' : 'disabled data-wait="1"'}><b>${esc(c.title)}</b><br><span class="muted small">${esc(c.artist)}</span></button>`;
    }).join('')}</div>
    ${rev ? `<div class="reveal"><div class="verdict ${q.answer === q.id ? 'ok-t' : 'ko-t'}">${q.answer === q.id ? `Bonne réponse ! +${q.pts} pts (${q.time.toFixed(1)} s)` : q.answer === 'timeout' ? 'Temps écoulé !' : q.answer === 'skip' ? 'Question passée' : 'Raté !'}</div>
      ${blind.hardcore && q.typed && q.answer !== q.id ? `<p class="muted">Ta dernière proposition : « ${esc(q.typed)} »</p>` : ''}
      <p>C'était <b>${esc(t.title)}</b> — ${esc(t.artist)} · <span class="muted">${esc(t.album || '')}</span></p>
      <button class="gold-btn" id="btNext">${blind.i + 1 < total ? 'Question suivante →' : 'Voir mon score'}</button></div>` : ''}`;
  btAudio = $('btAudio');
  btAudio.addEventListener('error', () => { const el = $('btTime'); if (el) el.textContent = 'Extrait momentanément indisponible — réessaie.'; });
  if (rev) {
    $('btNext').onclick = () => { blind.i++; blind.phase = 'ask'; saveBlind(); renderBlind(); if ($('btPlay')) $('btPlay').click(); };
    return;
  }
  $('btPlay').onclick = async () => {
    try { btAudio.currentTime = 0; await btAudio.play(); } catch { $('btTime').textContent = 'Impossible de lire l\'extrait — réessaie.'; return; }
    $('btPlay').textContent = '↺ Réécouter depuis le début';
    $('btDisc').classList.add('spin');
    document.querySelectorAll('[data-wait]').forEach(b => b.disabled = false);
    if ($('btGuess')) $('btGuess').focus();
    if (!btStart) {
      btStart = performance.now();
      btTimer = setInterval(() => {
        const s = (performance.now() - btStart) / 1000;
        $('btTime').textContent = `${s.toFixed(1)} s — réponds vite pour plus de points`;
        if (s >= 30) answerBlind('timeout');
      }, 100);
    }
  };
  document.querySelectorAll('.choice').forEach(b => b.onclick = () => answerBlind(b.dataset.id));
  if (blind.hardcore) {
    q.tries = q.tries || 0;
    $('btForm').onsubmit = e => {
      e.preventDefault();
      const g = $('btGuess').value.trim(); if (!g) return;
      q.typed = g; q.tries++;
      if (titleMatches(g, t.title)) return answerBlind(q.id);
      $('btHint').innerHTML = `<span class="ko-t">✗ « ${esc(g)} » — ce n'est pas ça, essaie encore (essai ${q.tries})</span>`;
      $('btGuess').select(); saveBlind();
    };
    $('btSkip').onclick = () => answerBlind('skip');
  }
}
function answerBlind(id) {
  const q = blind.qs[blind.i];
  if (blind.phase !== 'ask' || q.answer) return;
  clearInterval(btTimer);
  const s = btStart ? Math.min(30, (performance.now() - btStart) / 1000) : 30;
  btStart = 0;
  q.answer = id; q.time = s;
  q.pts = id !== q.id ? 0 : blind.hardcore ? 200 + Math.round(100 * (1 - s / 30)) : 100 + Math.round(50 * (1 - s / 30));
  blind.score += q.pts; blind.phase = 'reveal';
  saveBlind();
  const wasPlaying = btAudio && !btAudio.paused, pos = btAudio ? btAudio.currentTime : 0;
  renderBlind();
  if (wasPlaying) { btAudio.currentTime = pos; btAudio.play().catch(() => {}); } // on laisse tourner le morceau pendant la révélation
}
// ---------- comparaison tolérante des titres (mode hardcore) ----------
function normTitle(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[\(\[][^\)\]]*[\)\]]/g, ' ')          // (feat. ...), [Bonus], (Remix)...
    .replace(/\s(feat|ft)\.?\s.*$/, ' ').replace(/\s-\s.*$/, ' ')
    .replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, ' ').trim();
}
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function titleMatches(guess, title) {
  const g = normTitle(guess), t = normTitle(title), full = normTitle(title.replace(/[\(\)\[\]]/g, ' '));
  if (!g) return false;
  const nos = x => x.replace(/ /g, '');
  for (const ref of new Set([t, full])) {
    if (!ref) continue;
    if (nos(g) === nos(ref)) return true;
    const tol = ref.length <= 3 ? 0 : ref.length <= 7 ? 1 : Math.floor(ref.length * 0.2);
    if (lev(nos(g), nos(ref)) <= tol) return true;
  }
  return false;
}
window.titleMatches = titleMatches;
function renderBlindEnd() {
  const total = blind.qs.length, good = blind.qs.filter(q => q.answer === q.id).length;
  $('btNum').textContent = 'Terminé'; $('btBar').style.width = '100%';
  $('btStage').innerHTML = `<div class="bt-player"><p class="kicker">Score final</p><h1 class="hero" style="margin:0">${blind.score} <span class="muted" style="font-size:.4em">pts</span></h1>
    <p>${good} bonne${good > 1 ? 's' : ''} réponse${good > 1 ? 's' : ''} sur ${total} · max possible ${total * (blind.hardcore ? 300 : 150)} pts${blind.hardcore ? ' · 🔥 mode hardcore' : ''}</p>
    <div class="actions center" style="margin-top:6px"><button class="gold-btn" id="btAgain">Rejouer avec cette playlist</button></div></div>
    <h2>Récapitulatif</h2><ol class="recap">${blind.qs.map(q => { const t = btTrack(q.id), ok = q.answer === q.id;
      return `<li><span class="${ok ? 'ok-t' : 'ko-t'}">${ok ? '✓' : '✗'}</span> <b>${esc(t.title)}</b> — ${esc(t.artist)} <span class="muted small">${ok ? `+${q.pts} pts · ${q.time.toFixed(1)} s` : q.answer === 'timeout' ? 'temps écoulé' + (q.typed ? ' — dernière proposition « ' + esc(q.typed) + ' »' : '') : q.answer === 'skip' ? 'passée' + (q.typed ? ' — dernière proposition « ' + esc(q.typed) + ' »' : '') : 'tu as répondu « ' + esc(btTrack(q.answer)?.title) + ' »'}</span></li>`; }).join('')}</ol>`;
  $('btAgain').onclick = () => { blind = null; saveBlind(); location.hash = ''; route(); $('plLoad').click(); };
}
// ---------- application installable ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
let installPrompt = null;
document.querySelector('.top nav').insertAdjacentHTML('afterbegin', '<button class="outline" id="installBtn" hidden>📲 Installer l\'appli</button>');
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; $('installBtn').hidden = false; });
window.addEventListener('appinstalled', () => { $('installBtn').hidden = true; installPrompt = null; });
$('installBtn').onclick = async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; $('installBtn').hidden = true; };init();