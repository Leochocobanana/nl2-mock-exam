/* NL2 Mock Exam — data layer (Firebase Auth + Cloud Firestore).
 *
 * Firestore layout
 *   users/{uid}      {email, name, role:'student'|'admin', status:'pending'|'approved'|'rejected', createdAt}
 *   config/app       {activeSet, setsJson, bankVersion, chunkIds:[...]}
 *   bank/{chunkId}   {json: "[stem, stem, ...]"}        (stems split into chunks < 1 MB)
 *   images/{imgId}   {data: "data:image/jpeg;base64,..."}
 *   attempts/{id}    {uid, json: "{attempt}", updatedAt}
 *   disputes/{id}    {uid, qid, proposed, current, reason, status, adminNote, createdAt, resolvedAt}
 *
 * The UI calls this module synchronously: everything the signed-in user may see is loaded
 * into memory after sign-in, and writes update memory first, then Firestore in the background.
 * The question bank and images are cached in IndexedDB and only re-downloaded when
 * config/app.bankVersion changes, to stay far below the free Spark-plan quotas.
 */
const Store = (() => {
  const QPP = 75, PARTS = 4, MINUTES = 105, CHUNK_BYTES = 700000;
  let fb = null, auth = null, db = null;
  let profile = null;            // users/{uid} of the signed-in user, plus uid
  let config = { activeSet: null, sets: [], bankVersion: 0, chunkIds: [] };
  let stems = [], chunkOf = {};  // stemId -> chunkId
  let attemptsList = [], disputesList = [], usersList = [];
  let bankCache = null;
  const imgMem = {};
  const pending = {};            // debounced attempt writes: id -> timer
  const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const enc = new TextEncoder();
  const listeners = { error: [] };
  function emitError(e) { console.error(e); listeners.error.forEach(f => f(e)); }
  function onError(f) { listeners.error.push(f); }
  const bg = p => p.catch(emitError);   // background write

  /* ---------- tiny IndexedDB key-value cache ---------- */
  const idb = (() => {
    let dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise((res, rej) => { const r = indexedDB.open('nl2-cache', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      return dbp;
    }
    async function op(mode, fn) { try { const d = await open(); return await new Promise((res, rej) => { const t = d.transaction('kv', mode); const q = fn(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); } catch (e) { return undefined; } }
    return { get: k => op('readonly', s => s.get(k)), set: (k, v) => op('readwrite', s => s.put(v, k)), clear: () => op('readwrite', s => s.clear()) };
  })();

  /* ---------- init & auth ---------- */
  function configured() { return !!(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey && window.firebase); }
  function init(onAuth) {
    fb = firebase.initializeApp(window.FIREBASE_CONFIG);
    auth = firebase.auth(); db = firebase.firestore();
    auth.onAuthStateChanged(async u => {
      profile = null;
      if (u) {
        try {
          let snap = await db.collection('users').doc(u.uid).get();
          if (!snap.exists) { await new Promise(r => setTimeout(r, 1500)); snap = await db.collection('users').doc(u.uid).get(); } // just registered: profile write may still be in flight
          profile = snap.exists ? Object.assign({ uid: u.uid, username: u.uid }, snap.data()) : { uid: u.uid, username: u.uid, email: u.email, name: u.email, role: 'student', status: 'missing' };
        } catch (e) { emitError(e); profile = { uid: u.uid, username: u.uid, email: u.email, name: u.email, role: 'student', status: 'error' }; }
      }
      onAuth(profile);
    });
  }
  const errTH = e => ({
    'auth/email-already-in-use': 'อีเมลนี้สมัครไว้แล้ว', 'auth/invalid-email': 'รูปแบบอีเมลไม่ถูกต้อง', 'auth/weak-password': 'รหัสผ่านอย่างน้อย 6 ตัวอักษร',
    'auth/invalid-credential': 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', 'auth/wrong-password': 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', 'auth/user-not-found': 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
    'auth/too-many-requests': 'ลองผิดหลายครั้งเกินไป กรุณารอสักครู่', 'auth/network-request-failed': 'เชื่อมต่ออินเทอร์เน็ตไม่ได้', 'permission-denied': 'ไม่มีสิทธิ์ทำรายการนี้'
  }[e && e.code] || (e && e.message) || String(e));
  async function register(email, name, password) {
    try {
      const cred = await auth.createUserWithEmailAndPassword(email.trim(), password);
      const data = { email: email.trim().toLowerCase(), name: (name || '').trim() || email.trim(), role: 'student', status: 'pending', createdAt: Date.now() };
      await db.collection('users').doc(cred.user.uid).set(data);
      profile = Object.assign({ uid: cred.user.uid, username: cred.user.uid }, data);
      return profile;
    } catch (e) { throw new Error(errTH(e)); }
  }
  async function createMissingProfile() {   // auth account exists but users/{uid} was never written
    const u = auth.currentUser; if (!u) return;
    if ((await db.collection('users').doc(u.uid).get()).exists) return;
    const data = { email: (u.email || '').toLowerCase(), name: u.email, role: 'student', status: 'pending', createdAt: Date.now() };
    await db.collection('users').doc(u.uid).set(data);
    profile = Object.assign({ uid: u.uid, username: u.uid }, data);
  }
  async function login(email, password) { try { await auth.signInWithEmailAndPassword(email.trim(), password); } catch (e) { throw new Error(errTH(e)); } }
  async function resetPassword(email) { try { await auth.sendPasswordResetEmail(email.trim()); } catch (e) { throw new Error(errTH(e)); } }
  async function refreshProfile() {
    const u = auth.currentUser; if (!u) return null;
    const snap = await db.collection('users').doc(u.uid).get();
    profile = snap.exists ? Object.assign({ uid: u.uid, username: u.uid }, snap.data()) : profile;
    return profile;
  }
  function current() { return profile; }
  async function logout() { await flush(); await auth.signOut(); profile = null; attemptsList = []; disputesList = []; usersList = []; }

  /* ---------- load everything an approved user may see ---------- */
  async function loadAll(progress = () => {}) {
    const isAdmin = profile.role === 'admin';
    progress('กำลังโหลดการตั้งค่า…');
    const cs = await db.collection('config').doc('app').get();
    const c = cs.exists ? cs.data() : {};
    config = { activeSet: c.activeSet || null, sets: c.setsJson ? JSON.parse(c.setsJson) : [], bankVersion: c.bankVersion || 0, chunkIds: c.chunkIds || [] };
    // question bank (cached in IndexedDB by version)
    const cached = await idb.get('bank');
    if (cached && cached.version === config.bankVersion && config.bankVersion) { stems = cached.stems; chunkOf = cached.chunkOf; }
    else {
      stems = []; chunkOf = {};
      for (let i = 0; i < config.chunkIds.length; i++) {
        progress(`กำลังโหลดคลังข้อสอบ ${i + 1}/${config.chunkIds.length}…`);
        const d = await db.collection('bank').doc(config.chunkIds[i]).get();
        if (!d.exists) continue;
        JSON.parse(d.data().json).forEach(s => { stems.push(s); chunkOf[s.id] = config.chunkIds[i]; });
      }
      if (config.bankVersion) idb.set('bank', { version: config.bankVersion, stems, chunkOf });
    }
    bankCache = null;
    progress('กำลังโหลดประวัติการสอบ…');
    const aq = isAdmin ? db.collection('attempts') : db.collection('attempts').where('uid', '==', profile.uid);
    attemptsList = (await aq.get()).docs.map(d => { try { return JSON.parse(d.data().json); } catch (e) { return null; } }).filter(Boolean);
    const dq = isAdmin ? db.collection('disputes') : db.collection('disputes').where('uid', '==', profile.uid);
    disputesList = (await dq.get()).docs.map(d => Object.assign({ id: d.id }, d.data(), { user: d.data().uid }));
    usersList = isAdmin ? (await db.collection('users').get()).docs.map(d => Object.assign({ uid: d.id, username: d.id }, d.data())) : [profile];
  }

  /* ---------- images (stored as data URLs in Firestore, cached in IndexedDB) ---------- */
  const imgDocId = src => src.replace(/^img\//, '').replace(/[^A-Za-z0-9_.-]/g, '_');
  async function imageURL(src) {
    if (!src) return '';
    if (/^(https?:|data:)/.test(src)) return src;
    const id = imgDocId(src);
    if (imgMem[id]) return imgMem[id];
    let data = await idb.get('img:' + id);
    if (!data) {
      const d = await db.collection('images').doc(id).get();
      data = d.exists ? d.data().data : '';
      if (data) idb.set('img:' + id, data);
    }
    imgMem[id] = data; return data;
  }
  function hydrateImages(root) {
    root.querySelectorAll('img[data-img]').forEach(async im => {
      try { const u = await imageURL(im.dataset.img); if (u) { im.src = u; im.classList.remove('loading'); } else im.alt = 'ไม่พบรูป'; } catch (e) { im.alt = 'โหลดรูปไม่ได้'; }
    });
  }
  async function uploadImage(file, maxSide = 1400) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    let q = 0.85, data = cv.toDataURL('image/jpeg', q);
    while (data.length > 900000 && q > 0.4) { q -= 0.1; data = cv.toDataURL('image/jpeg', q); }
    const id = uid('up') + '.jpg';
    await db.collection('images').doc(id).set({ data });
    imgMem[id] = data; idb.set('img:' + id, data);
    return 'img/' + id;
  }

  /* ---------- users (admin) ---------- */
  const users = () => usersList;
  function userName(u) { const x = usersList.find(v => v.uid === u); return x ? (x.name || x.email) : (u === (profile && profile.uid) ? profile.name : u); }
  function patchUser(u, patch) { const x = usersList.find(v => v.uid === u); if (x) Object.assign(x, patch); return bg(db.collection('users').doc(u).update(patch)); }
  const setRole = (u, role) => patchUser(u, { role });
  const setStatus = (u, status) => patchUser(u, { status });
  async function deleteUser(u) { usersList = usersList.filter(x => x.uid !== u); await db.collection('users').doc(u).delete(); }

  /* ---------- question bank ---------- */
  function bank() {
    if (bankCache) return bankCache;
    const byStem = {}, byQ = {};
    stems.forEach(s => { byStem[s.id] = s; s.questions.forEach(q => { byQ[q.id] = { q, stem: s }; }); });
    bankCache = { stems, byStem, byQ, meta: {} };
    return bankCache;
  }
  const bytes = s => enc.encode(s).length;
  async function writeChunk(chunkId) {
    const list = stems.filter(s => chunkOf[s.id] === chunkId);
    await db.collection('bank').doc(chunkId).set({ json: JSON.stringify(list) });
  }
  async function bumpVersion(extra = {}) {
    config.bankVersion = Date.now();
    await db.collection('config').doc('app').set(Object.assign({ bankVersion: config.bankVersion, chunkIds: config.chunkIds }, extra), { merge: true });
    idb.set('bank', { version: config.bankVersion, stems, chunkOf });
  }
  function chunkFor(stem) {
    if (chunkOf[stem.id]) return chunkOf[stem.id];
    const last = config.chunkIds[config.chunkIds.length - 1];
    if (last) {
      const size = bytes(JSON.stringify(stems.filter(s => chunkOf[s.id] === last)));
      if (size + bytes(JSON.stringify(stem)) < CHUNK_BYTES) return last;
    }
    const id = 'c' + String(config.chunkIds.length + 1).padStart(3, '0') + '_' + Math.random().toString(36).slice(2, 6);
    config.chunkIds.push(id); return id;
  }
  function saveStem(stem) {
    const i = stems.findIndex(s => s.id === stem.id);
    if (i >= 0) stems[i] = stem; else stems.push(stem);
    const c = chunkFor(stem); chunkOf[stem.id] = c; bankCache = null;
    return bg((async () => {
      const size = bytes(JSON.stringify(stems.filter(s => chunkOf[s.id] === c)));
      if (size > 1000000) { // chunk grew too big: move this stem to a fresh chunk
        delete chunkOf[stem.id]; const n = chunkFor(stem); chunkOf[stem.id] = n; await writeChunk(n);
      }
      await writeChunk(c); await bumpVersion();
    })());
  }
  function removeStem(id) {
    const c = chunkOf[id]; stems = stems.filter(s => s.id !== id); delete chunkOf[id]; bankCache = null;
    return bg((async () => { if (c) await writeChunk(c); await bumpVersion(); })());
  }
  function exportBank() { return { meta: { exportedAt: new Date().toISOString() }, activeSet: config.activeSet, sets: config.sets, stems }; }
  // Upload a full bank (+ optional images) — used once to seed the database, or to restore a backup.
  async function importBank(json, progress = () => {}) {
    const list = json.stems || [];
    const chunks = []; let cur = [], size = 2;
    list.forEach(s => { const b = bytes(JSON.stringify(s)) + 1; if (cur.length && size + b > CHUNK_BYTES) { chunks.push(cur); cur = []; size = 2; } cur.push(s); size += b; });
    if (cur.length) chunks.push(cur);
    const ids = chunks.map((_, i) => 'c' + String(i + 1).padStart(3, '0') + '_' + Math.random().toString(36).slice(2, 6));
    for (let i = 0; i < chunks.length; i++) { progress(`อัปโหลดคลังข้อสอบ ${i + 1}/${chunks.length}`); await db.collection('bank').doc(ids[i]).set({ json: JSON.stringify(chunks[i]) }); }
    const imgs = Object.entries(json.images || {});
    for (let i = 0; i < imgs.length; i += 40) {
      progress(`อัปโหลดรูป ${Math.min(i + 40, imgs.length)}/${imgs.length}`);
      const batch = db.batch();
      imgs.slice(i, i + 40).forEach(([src, data]) => batch.set(db.collection('images').doc(imgDocId(src)), { data }));
      await batch.commit();
    }
    // remove chunks that are no longer referenced
    for (const old of config.chunkIds) if (!ids.includes(old)) await bg(db.collection('bank').doc(old).delete());
    config.chunkIds = ids; stems = list; chunkOf = {}; chunks.forEach((c, i) => c.forEach(s => { chunkOf[s.id] = ids[i]; }));
    if (json.sets) config.sets = json.sets;
    if (json.activeSet !== undefined) config.activeSet = json.activeSet || null;
    await bumpVersion({ setsJson: JSON.stringify(config.sets), activeSet: config.activeSet });
    bankCache = null;
    return { stems: list.length, chunks: chunks.length, images: imgs.length };
  }

  // Add stems (and sets) from a file without touching the existing bank. Stems with an existing id are replaced.
  async function appendBank(json, progress = () => {}) {
    const touched = new Set(); let added = 0, replaced = 0;
    for (const st of (json.stems || [])) {
      const i = stems.findIndex(x => x.id === st.id);
      if (i >= 0) { stems[i] = st; replaced++; } else { stems.push(st); added++; }
      chunkOf[st.id] = chunkFor(st); touched.add(chunkOf[st.id]);
    }
    let patched = 0;
    for (const [id, t] of Object.entries(json.topics || {})) {
      const st = stems.find(x => x.id === id); if (!st) continue;
      st.topic = t; const qt = json.qTopics && json.qTopics[id]; if (qt) st.qTopics = qt; else delete st.qTopics;
      chunkOf[id] = chunkOf[id] || chunkFor(st); touched.add(chunkOf[id]); patched++;
    }
    let k = 0;
    for (const c of touched) { progress(`บันทึกคลังข้อสอบ ${++k}/${touched.size}`); await writeChunk(c); }
    const imgs = Object.entries(json.images || {});
    for (let i = 0; i < imgs.length; i += 40) {
      const batch = db.batch(); imgs.slice(i, i + 40).forEach(([src, data]) => batch.set(db.collection('images').doc(imgDocId(src)), { data })); await batch.commit();
    }
    const newSets = (json.sets || []).filter(x => !config.sets.some(y => y.id === x.id));
    config.sets = config.sets.concat(newSets);
    if (json.activateSet) config.activeSet = json.activateSet;
    await bumpVersion({ setsJson: JSON.stringify(config.sets), activeSet: config.activeSet });
    bankCache = null;
    return { added, replaced, patched, sets: newSets.length, images: imgs.length };
  }

  const usableQs = s => s.questions.filter(q => q.usable !== false && q.choices && q.choices.length >= 2);

  /* ---------- exam sets (fixed 300-question papers chosen by admin) ---------- */
  function sets() { return config.sets; }
  function saveSets(list) { config.sets = list; return bg(db.collection('config').doc('app').set({ setsJson: JSON.stringify(list) }, { merge: true })); }
  function activeSetId() { return config.activeSet; }
  function setActive(id) { config.activeSet = id || null; return bg(db.collection('config').doc('app').set({ activeSet: config.activeSet }, { merge: true })); }
  function getSet(id) { return sets().find(x => x.id === id); }
  function setStats(st) {
    const b = bank(); let q = 0, keyed = 0, low = 0, missing = 0; const subj = {};
    st.parts.forEach(p => p.forEach(sid => { const s = b.byStem[sid]; if (!s) { missing++; return; } subj[s.subject || 'Other'] = (subj[s.subject || 'Other'] || 0) + 1;
      usableQs(s).forEach(x => { q++; if (x.answer) keyed++; if (x.confidence === 'low' && x.answerSource === 'ai') low++; }); }));
    return { q, keyed, low, missing, subj };
  }
  function usedStemIds(exceptId) { const u = new Set(); sets().forEach(st => { if (st.id !== exceptId) st.parts.flat().forEach(id => u.add(id)); }); return u; }
  function generateSet(name, opts = {}) {
    const b = bank(); const used = usedStemIds();
    let pool = b.stems.filter(s => usableQs(s).length >= 2 && (!opts.sources || !opts.sources.length || opts.sources.includes(s.source)));
    pool = shuffle(pool);
    pool.sort((x, y) => (used.has(x.id) ? 1 : 0) - (used.has(y.id) ? 1 : 0) || (usableQs(x).length === 3 ? 0 : 1) - (usableQs(y).length === 3 ? 0 : 1));
    const parts = []; const taken = new Set();
    for (let p = 0; p < (opts.parts || 4); p++) {
      const ids = []; let n = 0;
      for (let i = 0; i < pool.length && n < QPP; i++) {
        const s = pool[i]; if (taken.has(s.id)) continue; const k = usableQs(s).length;
        if (n + k > QPP) continue; ids.push(s.id); taken.add(s.id); n += k;
      }
      parts.push(ids);
    }
    const st = { id: uid('set'), name, parts, createdAt: Date.now() };
    saveSets(sets().concat([st])); return st;
  }
  function updateSet(st) { saveSets(sets().map(x => x.id === st.id ? st : x)); }
  function deleteSet(id) { saveSets(sets().filter(x => x.id !== id)); if (activeSetId() === id) setActive(''); }
  function replaceStemInSet(setId, partIdx, stemId) {
    const st = getSet(setId); const b = bank(); const used = usedStemIds(); st.parts.flat().forEach(i => used.add(i));
    const old = b.byStem[stemId]; const k = old ? usableQs(old).length : 3;
    const cands = shuffle(b.stems.filter(s => !used.has(s.id) && usableQs(s).length === k));
    const alt = cands.length ? cands : shuffle(b.stems.filter(s => !st.parts.flat().includes(s.id) && usableQs(s).length === k));
    if (!alt.length) return null;
    const p = st.parts[partIdx]; p[p.indexOf(stemId)] = alt[0].id; updateSet(st); return alt[0];
  }

  /* ---------- exam builder ---------- */
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function buildExam(opts = {}) {
    const b = bank();
    let pool = b.stems.filter(s => usableQs(s).length > 0 && (!opts.sources || !opts.sources.length || opts.sources.includes(s.source)));
    if (opts.onlyAnswered) pool = pool.filter(s => usableQs(s).every(q => q.answer));
    pool = shuffle(pool);
    pool.sort((x, y) => (usableQs(x).length === 3 ? 0 : 1) - (usableQs(y).length === 3 ? 0 : 1));
    const parts = []; let idx = 0;
    for (let p = 0; p < (opts.parts || PARTS); p++) {
      const stemIds = []; let n = 0;
      while (n < QPP && idx < pool.length) {
        const s = pool[idx++];
        if (n + usableQs(s).length > QPP && n > 0) continue;
        stemIds.push(s.id); n += usableQs(s).length;
      }
      if (!stemIds.length) break;
      parts.push({ stemIds: shuffle(stemIds), answers: {}, flags: {}, minutes: opts.minutes || MINUTES, startedAt: null, endAt: null, submittedAt: null });
    }
    return parts;
  }
  function partQuestions(part) {
    const b = bank(); const out = [];
    part.stemIds.forEach(sid => {
      const s = b.byStem[sid]; if (!s) return;
      const uq = usableQs(s); uq.forEach((q, i) => out.push({ stem: s, q, idxInStem: i, nInStem: uq.length }));
    });
    return out;
  }

  /* ---------- attempts ---------- */
  const attempts = () => attemptsList;
  function myAttempts(u) { return attemptsList.filter(a => a.user === u).sort((a, b) => b.createdAt - a.createdAt); }
  function writeAttempt(a) { return db.collection('attempts').doc(a.id).set({ uid: a.user, json: JSON.stringify(a), updatedAt: Date.now() }); }
  function createAttempt(u, opts) {
    let parts;
    if (opts.setId) { const st = getSet(opts.setId); parts = st.parts.map(ids => ({ stemIds: ids.slice(), answers: {}, flags: {}, minutes: opts.minutes || MINUTES, startedAt: null, endAt: null, submittedAt: null })); }
    else parts = buildExam(opts);
    const a = { id: uid('a'), user: u, createdAt: Date.now(), title: opts.title || 'Mock NL2', setId: opts.setId || null, parts, currentPart: 0 };
    attemptsList.push(a); bg(writeAttempt(a)); return a;
  }
  function getAttempt(id) { return attemptsList.find(a => a.id === id); }
  /* admin: re-read every account's attempts (live progress); keeps own unsaved local copies */
  async function reloadAttempts() {
    if (!profile || profile.role !== 'admin') return attemptsList;
    const fresh = (await db.collection('attempts').get()).docs.map(d => { try { return JSON.parse(d.data().json); } catch (e) { return null; } }).filter(Boolean);
    const mine = attemptsList.filter(a => pending[a.id]);
    attemptsList = fresh.filter(a => !mine.some(m => m.id === a.id)).concat(mine);
    return attemptsList;
  }
  function saveAttempt(a) {
    const i = attemptsList.findIndex(x => x.id === a.id); if (i >= 0) attemptsList[i] = a; else attemptsList.push(a);
    clearTimeout(pending[a.id]);
    pending[a.id] = setTimeout(() => { delete pending[a.id]; bg(writeAttempt(a)); }, 1200);
  }
  async function flush() {
    const ids = Object.keys(pending);
    await Promise.all(ids.map(id => { clearTimeout(pending[id]); delete pending[id]; const a = getAttempt(id); return a ? writeAttempt(a).catch(emitError) : null; }));
  }
  function hasPending() { return Object.keys(pending).length > 0; }
  function deleteAttempt(id) { attemptsList = attemptsList.filter(a => a.id !== id); clearTimeout(pending[id]); delete pending[id]; return bg(db.collection('attempts').doc(id).delete()); }
  function scorePart(part) {
    const qs = partQuestions(part); let correct = 0, keyed = 0, answered = 0;
    qs.forEach(({ q }) => {
      const a = part.answers[q.id];
      if (a && a.choice) answered++;
      if (q.answer) { keyed++; if (a && a.choice === q.answer) correct++; }
    });
    return { total: qs.length, keyed, correct, answered };
  }

  /* ---------- disputes ---------- */
  const disputes = () => disputesList;
  function addDispute(d) {
    const rec = { uid: d.user, qid: d.qid, attemptId: d.attemptId || '', proposed: d.proposed, current: d.current || '', reason: d.reason, status: 'open', adminNote: '', createdAt: Date.now() };
    const id = uid('d');
    disputesList.push(Object.assign({ id, user: d.user }, rec));
    return bg(db.collection('disputes').doc(id).set(rec));
  }
  function updateDispute(id, patch) {
    const d = disputesList.find(x => x.id === id); Object.assign(d, patch);
    return bg(db.collection('disputes').doc(id).update(patch));
  }

  /* ---------- local settings (per browser) ---------- */
  const settings = () => { try { return JSON.parse(localStorage.getItem('nl2_settings') || '{}'); } catch (e) { return {}; } };
  function saveSettings(p) { localStorage.setItem('nl2_settings', JSON.stringify(Object.assign(settings(), p))); }

  window.addEventListener('beforeunload', e => { if (hasPending()) { flush(); e.preventDefault(); e.returnValue = ''; } });

  return {
    configured, init, onError, register, createMissingProfile, login, resetPassword, refreshProfile, current, logout, loadAll,
    users, userName, setRole, setStatus, deleteUser,
    bank, saveStem, removeStem, exportBank, importBank, appendBank, imageURL, hydrateImages, uploadImage, clearCache: idb.clear,
    sets, saveSets, activeSetId, setActive, getSet, setStats, generateSet, updateSet, deleteSet, replaceStemInSet, usableQs,
    buildExam, partQuestions, attempts, reloadAttempts, myAttempts, createAttempt, getAttempt, saveAttempt, flush, deleteAttempt, scorePart,
    disputes, addDispute, updateDispute, settings, saveSettings, uid, QPP, MINUTES
  };
})();
