/* NL2 Mock Exam — UI */
(() => {
  const $app = document.getElementById('app');
  const $modal = document.getElementById('modal-root');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nl = s => esc(s).replace(/\n/g, '<br>');
  const KEYS = ['a', 'b', 'c', 'd', 'e'];
  let tick = null, warned5 = false;

  /* ---------------- helpers ---------------- */
  function modal(html, { wide = false, onClose } = {}) {
    $modal.innerHTML = `<div class="overlay"><div class="dialog ${wide ? 'wide' : ''}">${html}</div></div>`;
    const ov = $modal.firstElementChild;
    ov.addEventListener('mousedown', e => { if (e.target === ov) { closeModal(); onClose && onClose(); } });
    return ov.firstElementChild;
  }
  function closeModal() { $modal.innerHTML = ''; }
  function confirmBox(title, body, okText = 'ตกลง', danger = false) {
    return new Promise(res => {
      const d = modal(`<h3>${esc(title)}</h3><div class="mb">${body}</div>
        <div class="row end"><button class="btn ghost" data-x>ยกเลิก</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okText)}</button></div>`);
      d.querySelector('[data-x]').onclick = () => { closeModal(); res(false); };
      d.querySelector('[data-ok]').onclick = () => { closeModal(); res(true); };
    });
  }
  function toast(msg, kind = '') {
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
  }
  function download(name, obj) {
    const blob = new Blob([typeof obj === 'string' ? obj : JSON.stringify(obj, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function pickFile() {
    return new Promise(res => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
      i.onchange = () => { const f = i.files[0]; if (!f) return res(null); const r = new FileReader(); r.onload = () => res(r.result); r.readAsText(f); };
      i.click();
    });
  }
  const fmtTime = ms => { ms = Math.max(0, ms); const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0'); };
  const fmtDate = t => new Date(t).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
  const go = h => { location.hash = h; };
  function stopTick() { if (tick) clearInterval(tick); tick = null; }

  function header(user, extra = '') {
    return `<header class="topbar"><div class="brand" onclick="location.hash='#/home'"><span class="logo">NL2</span> Mock Exam</div>
      <div class="grow"></div>${extra}
      ${user ? `<span class="who">${esc(user.name)} ${user.role === 'admin' ? '<span class="tag">admin</span>' : ''}</span>
      ${user.role === 'admin' ? '<a class="btn small ghost" href="#/admin">ระบบ Admin</a>' : ''}
      <button class="btn small ghost" id="logout">ออกจากระบบ</button>` : ''}</header>`;
  }
  function bindHeader() { const b = document.getElementById('logout'); if (b) b.onclick = async () => { await Store.logout(); go('#/login'); }; }

  function imgsHTML(list) {
    if (!list || !list.length) return '';
    return `<div class="imgs">${list.map(src => `<img class="thumb loading" data-img="${esc(src)}" data-zoom="1" alt="กำลังโหลดรูป…">`).join('')}</div>`;
  }
  function bindZoom(root) {
    Store.hydrateImages(root);
    root.querySelectorAll('[data-zoom]').forEach(im => im.onclick = () => { if (im.src) openZoom(im.src); });
  }
  function openZoom(src) {
    let scale = 1, x = 0, y = 0, drag = null;
    const d = modal(`<div class="zoombar"><button class="btn small" data-z="-">−</button><button class="btn small" data-z="0">พอดีจอ</button><button class="btn small" data-z="+">+</button><div class="grow"></div><button class="btn small ghost" data-x>ปิด ✕</button></div>
      <div class="zoomwrap"><img src="${esc(src)}" class="zoomimg" draggable="false"></div>`, { wide: true });
    d.classList.add('zoomdlg');
    const img = d.querySelector('.zoomimg'), wrap = d.querySelector('.zoomwrap');
    const apply = () => img.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    d.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { const z = b.dataset.z; if (z === '+') scale = Math.min(8, scale * 1.3); else if (z === '-') scale = Math.max(0.3, scale / 1.3); else { scale = 1; x = y = 0; } apply(); });
    d.querySelector('[data-x]').onclick = closeModal;
    wrap.addEventListener('wheel', e => { e.preventDefault(); scale = Math.min(8, Math.max(0.3, scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); apply(); }, { passive: false });
    wrap.addEventListener('pointerdown', e => { drag = { sx: e.clientX - x, sy: e.clientY - y }; wrap.setPointerCapture(e.pointerId); });
    wrap.addEventListener('pointermove', e => { if (drag) { x = e.clientX - drag.sx; y = e.clientY - drag.sy; apply(); } });
    wrap.addEventListener('pointerup', () => drag = null);
    wrap.addEventListener('dblclick', () => { scale = scale > 1 ? 1 : 2.5; if (scale === 1) x = y = 0; apply(); });
  }

  /* ---------------- auth ---------------- */
  function viewLogin() {
    $app.innerHTML = header(null) + `<main class="center"><div class="card auth">
      <h2>เข้าสู่ระบบ</h2><p class="muted">ระบบจำลองการสอบ NL2 (ทันตกรรม) — เฉพาะสมาชิกที่ได้รับอนุมัติ</p>
      <div class="tabs"><button class="tab on" data-t="in">เข้าสู่ระบบ</button><button class="tab" data-t="up">ขอสมัครสมาชิก</button></div>
      <form id="f-in"><label>อีเมล<input name="u" type="email" autocomplete="username" required></label>
        <label>รหัสผ่าน<input name="p" type="password" autocomplete="current-password" required></label>
        <button class="btn primary block">เข้าสู่ระบบ</button>
        <p class="tiny"><a href="#" id="forgot">ลืมรหัสผ่าน?</a></p></form>
      <form id="f-up" hidden>
        <div class="notice">⚠️ กรุณากรอก <b>อีเมลที่ใช้งานได้จริง</b> เพื่อรับข้อมูลตอบกลับและลิงก์ตั้งรหัสผ่านใหม่ และกรอก <b>ชื่อ-นามสกุลจริงเป็นภาษาอังกฤษ</b> เพื่อให้ผู้ดูแลระบบตรวจสอบก่อนอนุมัติ</div>
        <label>อีเมล (ใช้งานได้จริง)<input name="u" type="email" autocomplete="email" placeholder="name@example.com" required></label>
        <label>ชื่อ-นามสกุลจริง (ภาษาอังกฤษ)<input name="n" autocomplete="name" placeholder="เช่น Somchai Jaidee" required></label>
        <label>รหัสผ่าน (อย่างน้อย 6 ตัว)<input name="p" type="password" autocomplete="new-password" required></label>
        <button class="btn primary block">ส่งคำขอสมัคร</button>
        <p class="tiny muted">สมัครแล้วต้องรอผู้ดูแลระบบอนุมัติก่อนจึงจะเข้าทำข้อสอบได้</p></form>
      <p class="err" id="err"></p></div></main>`;
    const fin = document.getElementById('f-in'), fup = document.getElementById('f-up'), err = document.getElementById('err');
    $app.querySelectorAll('.tab').forEach(t => t.onclick = () => { $app.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x === t)); fin.hidden = t.dataset.t !== 'in'; fup.hidden = t.dataset.t !== 'up'; err.textContent = ''; });
    const busy = (f, on) => f.querySelector('button').disabled = on;
    fin.onsubmit = async e => { e.preventDefault(); busy(fin, true); err.textContent = ''; try { await Store.login(fin.u.value, fin.p.value); } catch (x) { err.textContent = x.message; busy(fin, false); } };
    fup.onsubmit = async e => {
      e.preventDefault(); err.textContent = '';
      const nm = fup.n.value.trim().replace(/\s+/g, ' ');
      if (!/^[A-Za-z][A-Za-z.'-]*( [A-Za-z][A-Za-z.'-]*)+$/.test(nm)) { err.textContent = 'กรุณากรอกชื่อและนามสกุลจริงเป็นภาษาอังกฤษ (ตัวอักษร A–Z) เว้นวรรคระหว่างชื่อกับนามสกุล'; fup.n.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(fup.u.value.trim())) { err.textContent = 'กรุณากรอกอีเมลที่ใช้งานได้จริง'; fup.u.focus(); return; }
      fup.n.value = nm.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      busy(fup, true); try { await Store.register(fup.u.value, fup.n.value, fup.p.value); onAuth(Store.current()); } catch (x) { err.textContent = x.message; busy(fup, false); } };
    document.getElementById('forgot').onclick = async e => {
      e.preventDefault(); const em = fin.u.value.trim() || prompt('อีเมลที่ใช้สมัคร'); if (!em) return;
      try { await Store.resetPassword(em); toast('ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลแล้ว', 'ok'); } catch (x) { err.textContent = x.message; }
    };
  }
  function viewWaiting(user) {
    const st = user.status;
    const msg = st === 'rejected' ? ['บัญชีนี้ไม่ได้รับอนุมัติ', 'หากคิดว่าผิดพลาด กรุณาติดต่อผู้ดูแลระบบ']
      : st === 'error' ? ['เชื่อมต่อฐานข้อมูลไม่ได้', 'ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่']
      : ['รอผู้ดูแลระบบอนุมัติ', 'ส่งคำขอสมัครแล้ว เมื่อได้รับอนุมัติจะเข้าทำข้อสอบได้ทันที'];
    $app.innerHTML = header(user) + `<main class="center"><div class="card auth center-text">
      <div class="bigicon">${st === 'rejected' ? '⛔' : '⏳'}</div><h2>${msg[0]}</h2><p class="muted">${msg[1]}</p>
      <p class="tiny muted">${esc(user.email || '')}</p>
      ${st !== 'rejected' ? '<button class="btn primary" id="recheck">ตรวจสอบอีกครั้ง</button>' : ''}</div></main>`;
    bindHeader();
    const b = document.getElementById('recheck');
    if (b) b.onclick = async () => {
      b.disabled = true;
      try { if (user.status === 'missing') await Store.createMissingProfile(); const p = await Store.refreshProfile(); onAuth(p); } catch (e) { toast('ยังเชื่อมต่อไม่ได้', 'bad'); b.disabled = false; }
    };
  }

  /* ---------------- home ---------------- */
  function viewHome(user) {
    const b = Store.bank();
    const sources = [...new Set(b.stems.map(s => s.source))];
    const totalQ = b.stems.reduce((n, s) => n + s.questions.length, 0);
    const keyed = b.stems.reduce((n, s) => n + s.questions.filter(q => q.answer).length, 0);
    const list = Store.myAttempts(user.username);
    const act = Store.activeSetId() ? Store.getSet(Store.activeSetId()) : null;
    const actStats = act ? Store.setStats(act) : null;
    const actList = act ? list.filter(x => x.setId === act.id) : [];
    const actProgress = actList.find(x => !isComplete(x));
    const actDone = actList.filter(isComplete);
    const last = actDone[0], lastSum = last && summary(last);
    const best = actDone.length ? Math.max(...actDone.map(x => summary(x).pct)) : 0;
    $app.innerHTML = header(user) + `<main class="wrap">${crumb([['#/home', 'หน้าแรก'], [null, 'เข้าสอบ']])}
      <section class="card hero">
        ${act ? `<div class="muted">ชุดข้อสอบที่เปิดสอบตอนนี้</div><h1>${esc(act.name)}</h1>
          <div class="facts left"><div><b>${act.parts.length}</b><span>Part</span></div><div><b>${actStats.q}</b><span>ข้อ</span></div><div><b>105</b><span>นาที / Part</span></div></div>
          ${last ? `<div class="lastres">
              <div class="lr-main"><div class="muted tiny">ผลสอบล่าสุด (ครั้งที่ ${attemptNo(last)} · ${fmtDate(last.parts[last.parts.length - 1].submittedAt || last.createdAt)})</div>
                <div class="lr-score">${lastSum.c}<small>/${lastSum.k}</small> <span class="lr-pct">${lastSum.pct}%</span></div>
                <div class="lr-parts">${lastSum.parts.map((p, i) => `<span>Part ${i + 1}: <b>${p ? p.correct + '/' + p.keyed : '-'}</b></span>`).join('')}</div></div>
              <div class="lr-side tiny muted">ทำไปแล้ว ${actDone.length} ครั้ง${actDone.length > 1 ? `<br>คะแนนดีที่สุด ${best}%` : ''}</div>
            </div>` : ''}
          <div class="row wrapb">
            ${actProgress ? `<a class="btn primary big" href="#/prep/${actProgress.id}">${actProgress.parts.some(p => p.startedAt) ? 'ทำต่อ' : 'เริ่ม'} Part ${actProgress.currentPart + 1}${actDone.length ? ` (ครั้งที่ ${attemptNo(actProgress)})` : ''}</a>`
              : last ? `<button class="btn primary big" data-retake="${act.id}">สอบชุดนี้ใหม่อีกครั้ง</button>`
              : `<button class="btn primary big" data-retake="${act.id}" data-first="1">เริ่มทำข้อสอบชุดนี้</button>`}
            ${last ? `<a class="btn big" href="#/result/${last.id}">ดูคะแนนและเฉลย</a>` : ''}
          </div>`
        : `<h2>ยังไม่มีชุดข้อสอบที่เปิดสอบ</h2><p class="muted">รอผู้ดูแลระบบเลือกชุดข้อสอบ</p>`}
      </section>
      ${user.role === 'admin' ? `<section class="card">
        <h2>ฝึกแบบสุ่ม (เฉพาะ admin)</h2>
        <p class="muted">คลังข้อสอบ: ${b.stems.length} stem / ${totalQ} ข้อ (มีเฉลย ${keyed} ข้อ) — สุ่มทีละ stem ไม่ซ้ำกันทั้งชุด</p>
        <form id="nf" class="grid2">
          <label>ชื่อชุดสอบ<input name="title" value="สุ่ม ${new Date().toLocaleDateString('th-TH')}"></label>
          <label>จำนวน Part<select name="parts"><option>4</option><option>3</option><option>2</option><option>1</option></select></label>
          <label>เวลาต่อ Part (นาที)<input name="minutes" type="number" min="5" max="300" value="105"></label>
          <label class="chk"><input type="checkbox" name="onlyAnswered"> เฉพาะ stem ที่มีเฉลยครบ</label>
          <fieldset class="span2"><legend>แหล่งข้อสอบ (ไม่เลือก = ทั้งหมด)</legend><div class="srcs">
          ${sources.map(s => `<label class="chk"><input type="checkbox" name="src" value="${esc(s)}"> ${esc(s)} <span class="muted">(${b.stems.filter(x => x.source === s).length})</span></label>`).join('')}</div></fieldset>
          <div class="span2 row end"><button class="btn">สร้างชุดสุ่ม</button></div>
        </form>
      </section>` : ''}
      <section class="card"><h2>ประวัติการสอบของฉัน</h2>
        ${list.length ? historyHTML(user, list) : '<p class="muted">ยังไม่เคยสอบ ผลสอบทุกครั้งจะถูกบันทึกไว้ในบัญชีนี้</p>'}
      </section>
      ${myDisputesHTML(user)}
    </main>`;
    bindHeader();
    bindRetake(user);
    const f = document.getElementById('nf');
    if (f) f.onsubmit = e => {
      e.preventDefault();
      const srcs = [...f.querySelectorAll('[name=src]:checked')].map(i => i.value);
      const a = Store.createAttempt(user.username, { title: f.title.value, parts: +f.parts.value, minutes: +f.minutes.value || 105, sources: srcs, onlyAnswered: f.onlyAnswered.checked });
      if (!a.parts.length) { Store.deleteAttempt(a.id); return toast('ไม่มีข้อสอบตามเงื่อนไขที่เลือก', 'bad'); }
      const short = a.parts.filter(p => Store.partQuestions(p).length < Store.QPP).length;
      if (short) toast(`ข้อสอบในคลังไม่พอ บาง Part มีไม่ถึง 75 ข้อ`, 'bad');
      go('#/prep/' + a.id);
    };
    $app.querySelectorAll('[data-del]').forEach(bt => bt.onclick = async () => { if (await confirmBox('ลบประวัติการสอบ', 'ลบผลสอบครั้งนี้และคำตอบทั้งหมด?', 'ลบ', true)) { Store.deleteAttempt(bt.dataset.del); route(); } });
  }
  /* ---- breadcrumb ---- */
  function crumb(items) { return `<nav class="crumb">${items.map(([h, t]) => h ? `<a href="${h}">${esc(t)}</a>` : `<span>${esc(t)}</span>`).join('<i>›</i>')}</nav>`; }

  /* ---- "Mark จะอ่านเพิ่ม" (stored inside the student's own attempts: attempt.marks = {qid: time}) ---- */
  const MARK_LABEL = 'Mark จะอ่านเพิ่ม‼️';
  function myMarks(user) {
    const m = {};
    Store.myAttempts(user.username).forEach(a => Object.entries(a.marks || {}).forEach(([q, t]) => { if (!m[q] || t < m[q].t) m[q] = { t, a: a.id }; }));
    return m;
  }
  const isMarked = (user, qid) => Store.myAttempts(user.username).some(a => a.marks && a.marks[qid]);
  function toggleMark(user, a, qid) {
    if (isMarked(user, qid)) {
      Store.myAttempts(user.username).forEach(x => { if (x.marks && x.marks[qid]) { delete x.marks[qid]; Store.saveAttempt(x); } });
      toast('เอาออกจากรายการอ่านเพิ่มแล้ว'); return false;
    }
    a.marks = a.marks || {}; a.marks[qid] = Date.now(); Store.saveAttempt(a);
    toast('เพิ่มในรายการ "จะอ่านเพิ่ม" แล้ว', 'ok'); return true;
  }
  const markBtn = (user, qid, id = '') => { const on = isMarked(user, qid); return `<button class="btn small markbtn ${on ? 'on' : ''}" ${id ? `id="${id}"` : ''} data-mark="${qid}" title="${on ? 'กดอีกครั้งเพื่อเอาออก' : 'เก็บข้อนี้ไว้อ่านทบทวนทีหลัง'}">${on ? '✓ ' : ''}${MARK_LABEL}</button>`; };

  /* topic of a question (for grouping): stem topic label > TOS topic > none */
  function topicOf(stem, q) {
    const i = stem.questions.indexOf(q);
    return (stem.qTopics && stem.qTopics[i]) || stem.topic || q.tosTopic || 'ยังไม่ระบุเรื่อง';
  }

  /* ---- start page: exam or review ---- */
  function viewStart(user) {
    const nMarks = Object.keys(myMarks(user)).length;
    const nRes = Store.myAttempts(user.username).filter(a => a.parts.some(p => p.submittedAt)).length;
    const act = Store.activeSetId() ? Store.getSet(Store.activeSetId()) : null;
    $app.innerHTML = header(user) + `<main class="wrap"><section class="card"><h1>สวัสดี ${esc(user.name)}</h1><p class="muted">วันนี้อยากทำอะไร</p>
      <div class="bigchoice">
        <a class="choicecard ck-exam" href="#/test"><div class="ic">📝</div><h2>เข้าสอบ</h2><p>${act ? `ชุดที่เปิดสอบ: <b>${esc(act.name)}</b>` : 'ยังไม่มีชุดที่เปิดสอบ'}</p><span class="btn primary">ไปหน้าสอบ</span></a>
        <a class="choicecard ck-review" href="#/review"><div class="ic">📚</div><h2>ทบทวนย้อนหลัง</h2><p>ผลสอบที่มีคะแนน ${nRes} ครั้ง · ข้อที่ Mark ไว้ ${nMarks} ข้อ</p><span class="btn">ไปหน้าทบทวน</span></a>
      </div></section>${myDisputesHTML(user)}</main>`;
    bindHeader();
  }
  function viewReview(user) {
    const nMarks = Object.keys(myMarks(user)).length;
    const nRes = Store.myAttempts(user.username).filter(a => a.parts.some(p => p.submittedAt)).length;
    $app.innerHTML = header(user) + `<main class="wrap">${crumb([['#/home', 'หน้าแรก'], [null, 'ทบทวนย้อนหลัง']])}<section class="card"><h1>ทบทวนย้อนหลัง</h1>
      <div class="bigchoice">
        <a class="choicecard" href="#/review/results"><div class="ic">📊</div><h2>ดูผลสอบที่มีคะแนนแล้ว</h2><p>${nRes ? `${nRes} ครั้ง แยกตามชุด พร้อมเฉลย และสรุปว่าควรทบทวนวิชา/เรื่องใด` : 'ยังไม่มีผลสอบ'}</p></a>
        <a class="choicecard ck-mark" href="#/review/marks"><div class="ic">‼️</div><h2>ดูตามข้อที่ ${esc(MARK_LABEL)}</h2><p>${nMarks ? `${nMarks} ข้อ จัดกลุ่มตามรายวิชาและเรื่อง` : 'ยังไม่ได้ Mark ข้อใด — กดปุ่ม Mark ที่มุมขวาบนของแต่ละข้อระหว่างสอบหรือดูเฉลย'}</p></a>
      </div></section></main>`;
    bindHeader();
  }
  /* weak subjects + topics to review (from submitted parts) */
  function adviceHTML(parts, full) {
    const { by } = subjStats(parts);
    const rows = Object.entries(by).map(([k, [c, n]]) => ({ k, c, n, p: Math.round(c / n * 100) }));
    if (!rows.length) return '';
    rows.sort((x, y) => y.p - x.p);
    const good = rows.filter(r => r.p >= 70), weak = rows.filter(r => r.p < 60).sort((x, y) => x.p - y.p);
    const focus = weak.length ? weak : rows.slice(-3).reverse();
    const topics = {};
    parts.forEach(p => Store.partQuestions(p).forEach(({ q, stem }) => {
      if (!q.answer) return; const sk = q.subject || stem.subject || 'Other';
      if (!focus.some(f => f.k === sk)) return;
      const t = topicOf(stem, q), key = sk + '|' + t; const o = topics[key] = topics[key] || { sk, t, wrong: 0, n: 0 };
      o.n++; if ((p.answers[q.id] || {}).choice !== q.answer) o.wrong++;
    }));
    const tl = sk => Object.values(topics).filter(o => o.sk === sk && o.wrong && o.t !== 'ยังไม่ระบุเรื่อง').sort((x, y) => y.wrong - x.wrong || y.wrong / y.n - x.wrong / x.n).slice(0, 5);
    return `<section class="card advice"><h2>${full ? 'สรุปภาพรวมทั้งชุด' : 'สรุปจาก Part ที่ส่งแล้ว'}</h2>
      <div class="adv-grid">
        <div><h3>✅ ทำได้ดี</h3>${good.length ? good.map(r => `<div class="advrow"><span>${esc(subjName(r.k))}</span><b>${r.p}%</b></div>`).join('') : '<p class="muted tiny">ยังไม่มีวิชาที่ได้ ≥70%</p>'}</div>
        <div><h3>📌 ควรทบทวน</h3>${focus.map(r => `<div class="advrow"><span>${esc(subjName(r.k))}</span><b class="${r.p < 50 ? 'lo' : ''}">${r.p}% <small>(${r.c}/${r.n})</small></b></div>
          ${tl(r.k).length ? `<ul class="advtopics">${tl(r.k).map(o => `<li>${esc(o.t)} <span class="muted tiny">ผิด ${o.wrong}/${o.n}</span></li>`).join('')}</ul>` : ''}`).join('')}</div>
      </div><p class="tiny muted">ทำได้ดี = ≥70% · ควรทบทวน = ต่ำกว่า 60% (ถ้าไม่มี จะแสดง 3 วิชาที่คะแนนต่ำสุด) · เรื่องที่แสดงคือเรื่องที่ตอบผิดบ่อยที่สุดในวิชานั้น</p></section>`;
  }
  function viewReviewResults(user) {
    const list = Store.myAttempts(user.username).filter(a => a.parts.some(p => p.submittedAt)).sort((x, y) => y.createdAt - x.createdAt);
    const groups = new Map();
    list.forEach(a => { const k = a.setId || a.id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); });
    $app.innerHTML = header(user) + `<main class="wrap">${crumb([['#/home', 'หน้าแรก'], ['#/review', 'ทบทวนย้อนหลัง'], [null, 'ผลสอบที่มีคะแนนแล้ว']])}
      ${list.length ? [...groups.values()].map(arr => {
        const st = arr[0].setId ? Store.getSet(arr[0].setId) : null, name = st ? st.name : arr[0].title;
        return `<section class="card"><div class="row wrapb"><h2>${esc(name)}</h2><span class="muted tiny">${arr.length} ครั้ง</span></div>
          ${arr.map(a => { const sm = summary(a), full = isComplete(a);
            return `<div class="rv-att"><div class="row wrapb"><b>ครั้งที่ ${a.setId ? attemptNo(a) : 1}</b><span class="muted tiny">${fmtDate(a.createdAt)}</span>
                ${full ? `<span class="tag g">ครบ 4 Part · ${sm.c}/${sm.k} (${sm.pct}%)</span>` : `<span class="tag y">ส่งแล้ว ${sm.done}/${a.parts.length} Part</span>`}</div>
              <div class="pa-parts">${a.parts.map((p, i) => sm.parts[i] ? `<a class="pp done" href="#/result/${a.id}/${i}"><div>Part ${i + 1}</div><b>${sm.parts[i].correct}<small>/${sm.parts[i].keyed}</small></b><span class="tiny">ดูคำตอบและเฉลย ›</span></a>` : `<div class="pp"><div>Part ${i + 1}</div><span class="tiny muted">ยังไม่ส่ง</span></div>`).join('')}</div>
              ${full ? `<details class="pa-sub" ${a === arr[0] ? 'open' : ''}><summary>สรุปภาพรวม: วิชาที่ทำได้ดี / ควรทบทวน</summary>${adviceHTML(a.parts, true)}${breakdownHTML(a.parts)}</details>` : ''}</div>`; }).join('')}</section>`;
      }).join('') : '<section class="card"><p class="muted">ยังไม่มีผลสอบ — เมื่อส่ง Part ใดแล้วจะมาแสดงที่นี่</p><a class="btn primary" href="#/test">ไปหน้าสอบ</a></section>'}</main>`;
    bindHeader();
  }
  function viewMarks(user) {
    const marks = myMarks(user), B = Store.bank();
    let q0 = sessionStorage.getItem('nl2_mk_q') || '', subj = sessionStorage.getItem('nl2_mk_s') || '';
    // latest answer of mine for each question
    const mine = {};
    Store.myAttempts(user.username).slice().sort((x, y) => x.createdAt - y.createdAt).forEach(a => a.parts.forEach(p => { if (p.submittedAt) Object.entries(p.answers).forEach(([q, v]) => { if (v && v.choice) mine[q] = v.choice; }); }));
    function render() {
      const items = Object.entries(marks).map(([qid, m]) => { const r = B.byQ[qid]; return r ? { qid, m, q: r.q, stem: r.stem } : null; }).filter(Boolean);
      const bySub = {};
      items.forEach(it => { const sk = it.q.subject || it.stem.subject || 'Other'; (bySub[sk] = bySub[sk] || []).push(it); });
      const subs = Object.keys(bySub).sort((x, y) => subjName(x).localeCompare(subjName(y), 'th'));
      const kw = q0.trim().toLowerCase();
      const shown = subs.filter(k => !subj || k === subj);
      $app.innerHTML = header(user) + `<main class="wrap">${crumb([['#/home', 'หน้าแรก'], ['#/review', 'ทบทวนย้อนหลัง'], [null, 'ข้อที่ Mark จะอ่านเพิ่ม']])}
        <section class="card"><div class="row wrapb"><h1>${esc(MARK_LABEL)} <span class="muted">(${items.length} ข้อ)</span></h1><div class="grow"></div>
          <input id="mkq" placeholder="ค้นหาในโจทย์/คำอธิบาย" value="${esc(q0)}"></div>
          ${items.length ? `<div class="chips"><button class="chip ${!subj ? 'on' : ''}" data-s="">ทุกวิชา (${items.length})</button>${subs.map(k => `<button class="chip ${subj === k ? 'on' : ''}" data-s="${esc(k)}">${esc(subjName(k))} (${bySub[k].length})</button>`).join('')}</div>` : '<p class="muted">ยังไม่ได้ Mark ข้อใด — ระหว่างสอบหรือตอนดูเฉลย กดปุ่ม <b>' + esc(MARK_LABEL) + '</b> ที่มุมขวาบนของข้อนั้น</p>'}
        </section>
        ${shown.map(k => {
          const tg = {};
          bySub[k].filter(it => !kw || (it.q.text + ' ' + it.stem.case + ' ' + (it.q.explanation || '')).toLowerCase().includes(kw)).forEach(it => { const t = topicOf(it.stem, it.q); (tg[t] = tg[t] || []).push(it); });
          const tks = Object.keys(tg).sort((x, y) => (x === 'ยังไม่ระบุเรื่อง') - (y === 'ยังไม่ระบุเรื่อง') || tg[y].length - tg[x].length || x.localeCompare(y));
          if (!tks.length) return '';
          return `<section class="card mk-sub"><h2>${esc(subjName(k))} <span class="muted tiny">${bySub[k].length} ข้อ</span></h2>
            ${tks.map(t => `<div class="mk-topic"><h3>📖 ${esc(t)} <span class="muted tiny">${tg[t].length} ข้อ</span></h3>
              ${tg[t].map(it => { const my = mine[it.qid]; const ok = my && my === it.q.answer;
                return `<details class="mk-item"><summary><span class="mk-q">${esc(it.q.text.length > 140 ? it.q.text.slice(0, 140) + '…' : it.q.text)}</span>${my ? `<span class="tag ${ok ? 'g' : 'r'}">${ok ? 'เคยตอบถูก' : 'เคยตอบผิด'}</span>` : ''}</summary>
                  <div class="mk-body"><div class="row"><span class="muted tiny">${esc(it.stem.source || '')} · Mark เมื่อ ${fmtDate(it.m.t)}</span><div class="grow"></div>${markBtn(user, it.qid)}</div>
                  <div class="case">${nl(it.stem.case)}</div>${imgsHTML(it.stem.images)}
                  <div class="qtext">${nl(it.q.text)}</div>${imgsHTML(it.q.images)}
                  <div class="choices ro">${it.q.choices.map(c => `<div class="choice ${c.key === it.q.answer ? 'key' : ''} ${c.key === my && c.key !== it.q.answer ? 'mine' : ''}"><b>${c.key.toUpperCase()}.</b><span>${nl(c.text)}</span>${c.key === my ? '<em>คำตอบล่าสุดของคุณ</em>' : ''}</div>`).join('')}</div>
                  <div class="expl"><div>${it.q.explanation ? nl(it.q.explanation) : '<span class="muted">ยังไม่มีคำอธิบาย</span>'}</div>
                  ${it.q.reference ? `<div class="ref">📚 อ้างอิง: ${esc(it.q.reference)}</div>` : ''}</div></div></details>`; }).join('')}</div>`).join('')}</section>`;
        }).join('')}</main>`;
      bindHeader();
      $app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { subj = b.dataset.s; sessionStorage.setItem('nl2_mk_s', subj); render(); });
      const inp = document.getElementById('mkq'); inp.oninput = () => { q0 = inp.value; sessionStorage.setItem('nl2_mk_q', q0); clearTimeout(inp._t); inp._t = setTimeout(() => { render(); const i2 = document.getElementById('mkq'); i2.focus(); i2.setSelectionRange(q0.length, q0.length); }, 300); };
      $app.querySelectorAll('details.mk-item').forEach(d => d.addEventListener('toggle', () => { if (d.open) bindZoom(d); }, { once: true }));
      $app.querySelectorAll('[data-mark]').forEach(b => b.onclick = e => { e.preventDefault(); const qid = b.dataset.mark;
        Store.myAttempts(user.username).forEach(x => { if (x.marks && x.marks[qid]) { delete x.marks[qid]; Store.saveAttempt(x); } });
        delete marks[qid]; toast('เอาออกจากรายการอ่านเพิ่มแล้ว'); render(); });
    }
    render();
  }

  /* ---- TOS labels & per-subject breakdown ---- */
  const SUBJ_TH = { 'Oral Medicine/Diagnosis': 'วินิจฉัย/เวชศาสตร์ช่องปาก', 'Oral Medicine/Pathology': 'วินิจฉัย/เวชศาสตร์ช่องปาก', 'Occlusion/TMD': 'บดเคี้ยว/ปวดใบหน้า', 'Oral Surgery': 'ศัลยศาสตร์ช่องปาก', 'Periodontics': 'ปริทันตวิทยา', 'Operative/Restorative': 'ทันตกรรมบูรณะ/หัตถการ', 'Endodontics': 'เอ็นโดดอนต์', 'Prosthodontics': 'ทันตกรรมประดิษฐ์', 'Orthodontics': 'ทันตกรรมจัดฟัน', 'Pediatric Dentistry': 'ทันตกรรมสำหรับเด็ก', 'Community/Public Health': 'ทันตกรรมชุมชน', 'Pharmacology/Medically compromised': 'ผู้ป่วยมีโรคประจำตัว/ยา', 'Oral Radiology': 'รังสีวิทยา', 'Dental Materials': 'ทันตวัสดุ', 'Other': 'อื่นๆ' };
  const TASK_TH = { HP: 'Health promotion', MECH: 'Mechanism of diseases', DX: 'Data gathering & Dx', PM: 'Pt management & Tx', PROC: 'Procedures', CONCEPT: 'Concepts', SOCIAL: 'Social determinants', COMMDX: 'Community diagnosis', PLAN: 'Planning/Evaluation' };
  const LEVEL_TH = { R: 'R (จำ/เข้าใจ)', A: 'A (นำไปใช้)', P: 'P (แก้ปัญหา)' };
  function subjStats(parts) {
    const by = {}, byT = {};
    parts.forEach(p => Store.partQuestions(p).forEach(({ q, stem }) => {
      if (!q.answer) return;
      const ok = (p.answers[q.id] || {}).choice === q.answer;
      const k = q.subject || stem.subject || 'Other'; (by[k] = by[k] || [0, 0])[1]++; if (ok) by[k][0]++;
      if (q.task) { const t = q.task; (byT[t] = byT[t] || [0, 0])[1]++; if (ok) byT[t][0]++; }
    }));
    return { by, byT };
  }
  const subjName = k => SUBJ_TH[k] || k;
  function breakdownHTML(parts) {
    const { by, byT } = subjStats(parts);
    const rows = o => Object.entries(o).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]).map(([k, [c, n]]) => {
      const pct = Math.round(c / n * 100);
      return `<div class="bd-row"><span class="bd-name">${esc(SUBJ_TH[k] || TASK_TH[k] || k)}</span><span class="bd-bar"><i style="width:${pct}%" class="${pct < 50 ? 'lo' : pct < 70 ? 'mid' : 'hi'}"></i></span><span class="bd-n">${c}/${n} · ${pct}%</span></div>`;
    }).join('');
    if (!Object.keys(by).length) return '';
    return `<section class="card"><h2>วิเคราะห์ผลรายสาขา</h2><p class="tiny muted">เรียงจากสาขาที่ได้คะแนนน้อยที่สุด ควรทบทวนสาขาด้านบนก่อน</p>${rows(by)}
      ${Object.keys(byT).length ? `<h3>ตาม Professional task (TOS)</h3>${rows(byT)}` : ''}</section>`;
  }
  /* ---- admin: student progress ---- */
  function adminProgress($ad, me) {
    const fmtT = ms => { ms = Math.max(0, ms); const m = Math.floor(ms / 60000); return `${Math.floor(m / 60) ? Math.floor(m / 60) + ' ชม. ' : ''}${m % 60} นาที`; };
    const pct = (c, n) => n ? Math.round(c / n * 100) : 0;
    const cls = v => v < 50 ? 'r' : v < 70 ? 'y' : 'g';
    let fUser = sessionStorage.getItem('nl2_prog_user') || '', fSet = sessionStorage.getItem('nl2_prog_set') || '';
    function setName(a) { const st = a.setId && Store.getSet(a.setId); return st ? st.name : (a.title || 'ชุดสุ่ม'); }
    function partState(p) {
      if (p.submittedAt) return 'done';
      if (p.startedAt && p.endAt && p.endAt > Date.now()) return 'live';
      if (p.startedAt) return 'expired';
      return 'todo';
    }
    function render() {
      const users = Store.users().filter(u => u.status === 'approved' || Store.attempts().some(a => a.user === u.uid));
      const uName = id => { const u = Store.users().find(x => x.uid === id); return u ? (u.name || u.email) : id; };
      const all = Store.attempts().slice().sort((a, b) => b.createdAt - a.createdAt);
      const live = [];
      all.forEach(a => a.parts.forEach((p, i) => { if (partState(p) === 'live') live.push({ a, p, i }); }));
      const sets = [...new Map(all.filter(a => a.setId).map(a => [a.setId, setName(a)])).entries()];
      const list = all.filter(a => (!fUser || a.user === fUser) && (!fSet || a.setId === fSet || (fSet === '_rand' && !a.setId)));
      // per-subject comparison (latest complete attempt of each student in chosen set)
      let cmp = '';
      const cmpSet = fSet && fSet !== '_rand' ? fSet : Store.activeSetId();
      if (cmpSet) {
        const latest = {};
        all.filter(a => a.setId === cmpSet && isComplete(a)).forEach(a => { if (!latest[a.user]) latest[a.user] = a; });
        const rows = Object.values(latest);
        if (rows.length) {
          const st = rows.map(a => ({ a, s: subjStats(a.parts), sum: summary(a) }));
          const subs = [...new Set(st.flatMap(x => Object.keys(x.s.by)))].sort((x, y) => subjName(x).localeCompare(subjName(y), 'th'));
          cmp = `<section class="card"><h2>เปรียบเทียบรายวิชา: ${esc((Store.getSet(cmpSet) || {}).name || '')}</h2><p class="tiny muted">ใช้ผลสอบครบชุดล่าสุดของแต่ละคน</p><div class="tblwrap"><table class="tbl cmp"><thead><tr><th>นักศึกษา</th><th>รวม</th>${subs.map(k => `<th>${esc(subjName(k))}</th>`).join('')}</tr></thead><tbody>
            ${st.map(x => `<tr><td>${esc(uName(x.a.user))}</td><td><b>${x.sum.c}/${x.sum.k}</b><br><span class="tag ${cls(x.sum.pct)}">${x.sum.pct}%</span></td>${subs.map(k => { const v = x.s.by[k]; return v ? `<td>${v[0]}/${v[1]}<br><span class="tag ${cls(pct(v[0], v[1]))}">${pct(v[0], v[1])}%</span></td>` : '<td class="muted">-</td>'; }).join('')}</tr>`).join('')}
            <tr class="avg"><td>เฉลี่ย</td><td>${pct(st.reduce((n, x) => n + x.sum.c, 0), st.reduce((n, x) => n + x.sum.k, 0))}%</td>${subs.map(k => { let c = 0, n = 0; st.forEach(x => { const v = x.s.by[k]; if (v) { c += v[0]; n += v[1]; } }); return `<td>${pct(c, n)}%</td>`; }).join('')}</tr>
          </tbody></table></div></section>`;
        }
      }
      const studs = users.filter(u => u.role !== 'admin');
      const ov = studs.map(u => {
        const mine = all.filter(a => a.user === u.uid), cur = mine[0];
        if (!cur) return `<tr><td>${esc(u.name || u.email)}</td><td class="muted" colspan="4">ยังไม่เคยเริ่มสอบ</td><td></td></tr>`;
        const sm = summary(cur), done = isComplete(cur), li = cur.parts.findIndex(p => partState(p) === 'live');
        const st = done ? `<span class="tag g">ครบชุด</span>` : li >= 0 ? `<span class="tag y">กำลังทำ Part ${li + 1}</span>` : `<span class="tag">ทำแล้ว ${sm.done}/${cur.parts.length} Part</span>`;
        return `<tr><td>${esc(u.name || u.email)}</td><td>${esc(setName(cur))}</td><td>${st}</td><td>${sm.done ? `${sm.c}/${sm.k} (${sm.pct}%)` : '-'}</td><td>${mine.length}</td><td><button class="btn tiny" data-pu="${u.uid}">ดูรายละเอียด</button></td></tr>`;
      }).join('');
      $ad.innerHTML = `<section class="card"><div class="row wrapb"><h2>ภาพรวมนักศึกษา (${studs.length} คน)</h2><div class="grow"></div>
          <span class="muted tiny">อัปเดต ${new Date().toLocaleTimeString('th-TH')}</span><button class="btn small" id="rl">↻ รีเฟรช</button></div>
        ${studs.length ? `<table class="tbl"><thead><tr><th>นักศึกษา</th><th>ชุดล่าสุด</th><th>สถานะ</th><th>คะแนนที่ส่งแล้ว</th><th>ครั้งที่สอบ</th><th></th></tr></thead><tbody>${ov}</tbody></table>` : '<p class="muted">ยังไม่มีบัญชีนักศึกษาที่ได้รับอนุมัติ</p>'}</section>
      <section class="card"><div class="row wrapb"><h2>กำลังทำข้อสอบอยู่ตอนนี้ (${live.length})</h2><div class="grow"></div>
</div>
        ${live.length ? `<table class="tbl"><thead><tr><th>นักศึกษา</th><th>ชุดข้อสอบ</th><th>Part</th><th>ตอบแล้ว</th><th>เวลาที่เหลือ</th></tr></thead><tbody>
          ${live.map(({ a, p, i }) => { const s = Store.scorePart(p); return `<tr><td>${esc(uName(a.user))}</td><td>${esc(setName(a))}</td><td><b>Part ${i + 1}</b>/${a.parts.length}</td><td>${s.answered}/${s.total}</td><td>${fmtT(p.endAt - Date.now())}</td></tr>`; }).join('')}</tbody></table>`
          : '<p class="muted">ไม่มีใครกำลังทำข้อสอบ</p>'}
        <p class="tiny muted">ข้อมูลอัปเดตเมื่อเครื่องนักศึกษาบันทึกคำตอบ (ทุกครั้งที่ตอบ) กดรีเฟรชเพื่อดูล่าสุด</p></section>
      <section class="card"><div class="row wrapb"><h2>ประวัติการสอบรายบุคคล</h2><div class="grow"></div>
          <select id="fu"><option value="">ทุกคน</option>${users.map(u => `<option value="${u.uid}" ${u.uid === fUser ? 'selected' : ''}>${esc(u.name || u.email)}</option>`).join('')}</select>
          <select id="fs"><option value="">ทุกชุด</option>${sets.map(([id, n]) => `<option value="${id}" ${id === fSet ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="_rand" ${fSet === '_rand' ? 'selected' : ''}>ชุดสุ่ม</option></select></div>
        ${list.length ? list.map(a => {
          const sum = summary(a), done = isComplete(a);
          const ss = done ? subjStats(a.parts) : null;
          return `<div class="pa ${done ? 'done' : ''}"><div class="row wrapb"><b>${esc(uName(a.user))}</b><span class="muted">· ${esc(setName(a))} · ครั้งที่ ${attemptNo(a)} · เริ่ม ${fmtDate(a.createdAt)}</span><div class="grow"></div>
              ${done ? `<span class="tag g">ครบชุด ${sum.c}/${sum.k} (${sum.pct}%)</span>` : `<span class="tag y">ทำแล้ว ${sum.done}/${a.parts.length} Part</span>`}
              ${sum.done ? `<a class="btn tiny ghost" href="#/result/${a.id}">ดูคำตอบ</a>` : ''}</div>
            <div class="pa-parts">${a.parts.map((p, i) => { const stt = partState(p), s = Store.scorePart(p);
              return `<div class="pp ${stt}"><div>Part ${i + 1}</div>${stt === 'done' ? `<b>${s.correct}<small>/${s.keyed}</small></b><span class="tiny">${pct(s.correct, s.keyed)}% · ${fmtDate(p.submittedAt)}</span>`
                : stt === 'live' ? `<b class="tiny">กำลังทำ</b><span class="tiny">ตอบ ${s.answered}/${s.total} · เหลือ ${fmtT(p.endAt - Date.now())}</span>`
                : stt === 'expired' ? `<b class="tiny">หมดเวลา (ยังไม่ส่ง)</b><span class="tiny">ตอบ ${s.answered}/${s.total}</span>`
                : '<span class="tiny muted">ยังไม่เริ่ม</span>'}</div>`; }).join('')}</div>
            ${ss ? `<details class="pa-sub"><summary>สรุปคะแนนรายวิชา</summary><table class="tbl"><thead><tr><th>รายวิชา</th><th>ถูก/ทั้งหมด</th><th>%</th></tr></thead><tbody>
              ${Object.entries(ss.by).sort((x, y) => subjName(x[0]).localeCompare(subjName(y[0]), 'th')).map(([k, [c, n]]) => `<tr><td>${esc(subjName(k))}</td><td>${c}/${n}</td><td><span class="tag ${cls(pct(c, n))}">${pct(c, n)}%</span></td></tr>`).join('')}
              <tr class="avg"><td>รวม</td><td>${sum.c}/${sum.k}</td><td>${sum.pct}%</td></tr></tbody></table></details>` : ''}
          </div>`; }).join('') : '<p class="muted">ยังไม่มีประวัติการสอบตามตัวกรอง</p>'}
      </section>${cmp}`;
      document.getElementById('rl').onclick = refresh;
      $ad.querySelectorAll('[data-pu]').forEach(b => b.onclick = () => { fUser = b.dataset.pu; fSet = ''; sessionStorage.setItem('nl2_prog_user', fUser); sessionStorage.setItem('nl2_prog_set', ''); render(); document.getElementById('fu').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      document.getElementById('fu').onchange = e => { fUser = e.target.value; sessionStorage.setItem('nl2_prog_user', fUser); render(); };
      document.getElementById('fs').onchange = e => { fSet = e.target.value; sessionStorage.setItem('nl2_prog_set', fSet); render(); };
    }
    async function refresh() {
      const b = document.getElementById('rl'); if (b) b.disabled = true;
      try { await Store.reloadAttempts(); } catch (e) { toast('โหลดข้อมูลไม่สำเร็จ', 'bad'); }
      if (document.body.contains($ad)) render();
    }
    render(); refresh();
  }
  /* ---- exam history helpers ---- */
  const isComplete = a => a.parts.length > 0 && a.parts.every(p => p.submittedAt);
  function summary(a) {
    const parts = a.parts.map(p => p.submittedAt ? Store.scorePart(p) : null);
    const c = parts.reduce((n, p) => n + (p ? p.correct : 0), 0), k = parts.reduce((n, p) => n + (p ? p.keyed : 0), 0);
    return { parts, c, k, pct: k ? Math.round(c / k * 100) : 0, done: parts.filter(Boolean).length };
  }
  function attemptNo(a) {
    const same = Store.myAttempts(a.user).filter(x => (a.setId ? x.setId === a.setId : x.id === a.id)).sort((x, y) => x.createdAt - y.createdAt);
    return same.findIndex(x => x.id === a.id) + 1;
  }
  function historyHTML(user, list) {
    const groups = new Map();
    list.forEach(a => { const k = a.setId || a.id; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); });
    return [...groups.entries()].map(([k, arr]) => {
      arr.sort((x, y) => y.createdAt - x.createdAt);
      const st = arr[0].setId ? Store.getSet(arr[0].setId) : null;
      const name = st ? st.name : arr[0].title;
      const done = arr.filter(isComplete);
      const best = done.length ? Math.max(...done.map(x => summary(x).pct)) : null;
      const canRetake = st && !arr.some(x => !isComplete(x));
      return `<div class="hist"><div class="row wrapb"><h3>${esc(name)}</h3>
          ${best !== null ? `<span class="tag g">ดีที่สุด ${best}%</span>` : ''}<span class="muted tiny">${arr.length} ครั้ง</span><div class="grow"></div>
          ${canRetake ? `<button class="btn small" data-retake="${st.id}">สอบชุดนี้ใหม่อีกครั้ง</button>` : ''}</div>
        <table class="tbl"><thead><tr><th>ครั้งที่</th><th>วันที่</th><th>สถานะ</th>${arr[0].parts.map((_, i) => `<th>Part ${i + 1}</th>`).join('')}<th>รวม</th><th></th></tr></thead><tbody>
        ${arr.map(a => { const sm = summary(a); const complete = isComplete(a);
          return `<tr><td>${a.setId ? attemptNo(a) : 1}</td><td class="tiny">${fmtDate(a.createdAt)}</td>
            <td>${complete ? '<span class="tag g">สอบครบแล้ว</span>' : `<span class="tag y">ทำแล้ว ${sm.done}/${a.parts.length} Part</span>`}</td>
            ${a.parts.map((p, i) => `<td>${sm.parts[i] ? `${sm.parts[i].correct}/${sm.parts[i].keyed}` : '<span class="muted">-</span>'}</td>`).join('')}
            <td><b>${sm.done ? sm.pct + '%' : '-'}</b></td><td class="row end">
            ${!complete ? `<a class="btn small primary" href="#/prep/${a.id}">${a.parts[a.currentPart] && a.parts[a.currentPart].startedAt ? 'ทำต่อ' : 'เริ่ม Part ' + (a.currentPart + 1)}</a>` : ''}
            ${sm.done ? `<a class="btn small" href="#/result/${a.id}">ดูเฉลย</a>` : ''}
            ${user.role === 'admin' ? `<button class="btn small ghost" data-del="${a.id}">ลบ</button>` : ''}</td></tr>`; }).join('')}
        </tbody></table></div>`;
    }).join('');
  }
  function bindRetake(user) {
    $app.querySelectorAll('[data-retake]').forEach(bt => bt.onclick = async () => {
      const st = Store.getSet(bt.dataset.retake); if (!st) return toast('ไม่พบชุดข้อสอบนี้แล้ว', 'bad');
      if (!bt.dataset.first && !await confirmBox('สอบชุดนี้ใหม่อีกครั้ง', `เริ่มทำ "${esc(st.name)}" ใหม่ตั้งแต่ Part 1 <br><span class="muted">ผลสอบครั้งก่อนยังเก็บไว้ในประวัติ ดูย้อนหลังได้ตลอด</span>`, 'เริ่มสอบใหม่')) return;
      const a = Store.createAttempt(user.username, { setId: st.id, title: st.name }); go('#/prep/' + a.id);
    });
  }
  function myDisputesHTML(user) {
    const ds = Store.disputes().filter(d => d.user === user.username).sort((a, b) => b.createdAt - a.createdAt);
    if (!ds.length) return '';
    const st = { open: '<span class="tag y">รอพิจารณา</span>', accepted: '<span class="tag g">ยอมรับแล้ว</span>', rejected: '<span class="tag r">ไม่ยอมรับ</span>' };
    return `<section class="card"><h2>คำโต้แย้งเฉลยของฉัน</h2><table class="tbl"><thead><tr><th>ข้อ</th><th>เสนอคำตอบ</th><th>สถานะ</th><th>หมายเหตุจาก admin</th></tr></thead><tbody>
      ${ds.map(d => { const r = Store.bank().byQ[d.qid]; return `<tr><td>${r ? esc(r.q.text.slice(0, 70)) : d.qid}</td><td>${esc((d.proposed || '').toUpperCase())}</td><td>${st[d.status]}</td><td>${esc(d.adminNote || '')}</td></tr>`; }).join('')}
      </tbody></table></section>`;
  }

  /* ---------------- prep ---------------- */
  function viewPrep(user, id) {
    const a = Store.getAttempt(id); if (!a || a.user !== user.username) return go('#/home');
    const p = a.parts[a.currentPart];
    if (!p) return go('#/result/' + a.id);
    if (p.startedAt && !p.submittedAt) return go(`#/exam/${a.id}`);
    const n = Store.partQuestions(p).length;
    $app.innerHTML = header(user) + `<main class="center"><div class="card prep">
      <div class="muted">${esc(a.title)}</div>
      <h1>Part ${a.currentPart + 1} <span class="muted">/ ${a.parts.length}</span></h1>
      <div class="facts"><div><b>${n}</b><span>ข้อ</span></div><div><b>${p.stemIds.length}</b><span>stem</span></div><div><b>${p.minutes}</b><span>นาที</span></div></div>
      <ol class="rules">
        <li>แต่ละ stem มีข้อมูลเคสอยู่ครึ่งบน และคำถาม 3 ข้อแสดงทีละข้อด้านล่าง</li>
        <li>เลือกคำตอบแล้วต้องกด <span class="pill g">ยืนยันคำตอบ</span> หรือ <span class="pill y">ไม่แน่ใจ</span> เพื่อบันทึก ข้อที่ยังไม่บันทึกจะเป็น <span class="pill r">สีแดง</span></li>
        <li>เมื่อหมดเวลา ข้อสีเหลืองจะถูกนับเป็นคำตอบ (กลายเป็นสีเขียว) ส่วนข้อสีแดงถือว่าไม่ได้ตอบ</li>
        <li>กด 🚩 เพื่อปักธงเตือนตัวเองได้ทุกข้อ / กดที่รูปเพื่อซูม</li>
        <li>ระบบจะเตือนเมื่อเหลือเวลาน้อยกว่า 5 นาที เวลาเดินต่อแม้ปิดหน้าเว็บ</li>
        <li>คีย์ลัด: A–E เลือกคำตอบ, Enter ยืนยัน, Shift+Enter ไม่แน่ใจ, ← → เปลี่ยนข้อ, F ปักธง</li>
      </ol>
      <div class="row center"><a class="btn ghost" href="#/home">กลับ</a><button class="btn primary big" id="go">เริ่มทำข้อสอบ Part ${a.currentPart + 1}</button></div>
    </div></main>`;
    bindHeader();
    document.getElementById('go').onclick = () => {
      p.startedAt = Date.now(); p.endAt = p.startedAt + p.minutes * 60000; Store.saveAttempt(a); go(`#/exam/${a.id}`);
    };
  }

  /* ---------------- exam ---------------- */
  function viewExam(user, id) {
    const a = Store.getAttempt(id); if (!a || a.user !== user.username) return go('#/home');
    const pi = a.currentPart, p = a.parts[pi];
    if (!p || !p.startedAt) return go('#/prep/' + id);
    if (p.submittedAt) return go('#/partdone/' + id);
    const qs = Store.partQuestions(p);
    let cur = Math.min(p.cursor || 0, qs.length - 1);
    const pending = {}; // qid -> choice selected but not saved
    warned5 = !!p.warned5;

    $app.innerHTML = `<div class="exam">
      <header class="topbar exambar"><div class="brand"><span class="logo">NL2</span> ${esc(a.title)}</div>
        <div class="partlbl">Part ${pi + 1}/${a.parts.length}</div><div class="grow"></div>
        <div class="counts" id="counts"></div>
        <div class="timer" id="timer">--:--</div>
        <button class="btn small danger" id="submit">ส่งคำตอบ Part นี้</button></header>
      <div class="warnbar" id="warnbar" hidden>⚠️ เหลือเวลาน้อยกว่า 5 นาที</div>
      <div class="exambody">
        <aside class="nav"><div class="navgrid" id="navgrid"></div>
          <div class="legend"><span><i class="sq r"></i>ยังไม่บันทึก</span><span><i class="sq y"></i>ไม่แน่ใจ</span><span><i class="sq g"></i>ยืนยันแล้ว</span><span>🚩 ปักธง</span></div>
          <div class="navfilter"><button class="btn tiny ghost" data-jump="r">ข้อแดงถัดไป</button><button class="btn tiny ghost" data-jump="y">ข้อเหลืองถัดไป</button><button class="btn tiny ghost" data-jump="f">ธงถัดไป</button></div>
        </aside>
        <section class="qpane">
          <div class="stem" id="stem"></div>
          <div class="question" id="question"></div>
        </section>
      </div></div>`;

    const $grid = document.getElementById('navgrid'), $stem = document.getElementById('stem'), $q = document.getElementById('question');
    const status = q => { const s = p.answers[q.id]; if (!s || !s.choice || pending[q.id] !== undefined && pending[q.id] !== s.choice) return 'r'; return s.status === 'yellow' ? 'y' : 'g'; };
    function renderNav() {
      $grid.innerHTML = qs.map((x, i) => {
        const st = status(x.q); const newStem = i === 0 || qs[i - 1].stem.id !== x.stem.id;
        return `<button class="nq ${st} ${i === cur ? 'cur' : ''} ${newStem ? 'ns' : ''}" data-i="${i}" title="Stem ${p.stemIds.indexOf(x.stem.id) + 1}">${i + 1}${p.flags[x.q.id] ? '<em>🚩</em>' : ''}</button>`;
      }).join('');
      $grid.querySelectorAll('.nq').forEach(b => b.onclick = () => show(+b.dataset.i));
      const c = { r: 0, y: 0, g: 0 }; qs.forEach(x => c[status(x.q)]++);
      document.getElementById('counts').innerHTML = `<span class="pill g">${c.g}</span><span class="pill y">${c.y}</span><span class="pill r">${c.r}</span>`;
    }
    let lastStem = null;
    function show(i) {
      cur = Math.max(0, Math.min(qs.length - 1, i)); p.cursor = cur; Store.saveAttempt(a);
      const { stem, q, idxInStem, nInStem } = qs[cur];
      const sNo = p.stemIds.indexOf(stem.id) + 1;
      const first = qs.findIndex(x => x.stem.id === stem.id);
      if (lastStem !== stem.id) {
        $stem.innerHTML = `<div class="stemhead">STEM ${sNo} <span class="muted">— ข้อ ${first + 1}–${first + nInStem}</span></div>
          <div class="case">${nl(stem.case)}</div>${imgsHTML(stem.images)}`;
        bindZoom($stem); $stem.scrollTop = 0; lastStem = stem.id;
      }
      const saved = p.answers[q.id] || {};
      const sel = pending[q.id] !== undefined ? pending[q.id] : saved.choice;
      $q.innerHTML = `<div class="qhead"><span class="qno">ข้อ ${cur + 1}</span><span class="muted">(${idxInStem + 1}/${nInStem} ของ stem นี้)</span>
          <span class="st ${status(q)}">${{ r: 'ยังไม่บันทึก', y: 'ไม่แน่ใจ', g: 'ยืนยันแล้ว' }[status(q)]}</span>
          <div class="grow"></div><button class="btn small ${p.flags[q.id] ? 'flagon' : 'ghost'}" id="flag">🚩 ${p.flags[q.id] ? 'เอาธงออก' : 'ปักธง'}</button>${markBtn(user, q.id, 'mark')}</div>
        <div class="qtext">${nl(q.text)}</div>${imgsHTML(q.images)}
        <div class="choices">${q.choices.map(c => `<label class="choice ${sel === c.key ? 'sel' : ''}"><input type="radio" name="ch" value="${c.key}" ${sel === c.key ? 'checked' : ''}><b>${c.key.toUpperCase()}.</b><span>${nl(c.text)}</span></label>`).join('')}</div>
        <div class="qactions"><button class="btn" id="prev" ${cur === 0 ? 'disabled' : ''}>◀ ก่อนหน้า</button><div class="grow"></div>
          <button class="btn yellow" id="unsure">ไม่แน่ใจ (บันทึก)</button><button class="btn green" id="confirm">ยืนยันคำตอบ</button>
          <div class="grow"></div><button class="btn" id="next" ${cur === qs.length - 1 ? 'disabled' : ''}>ถัดไป ▶</button></div>`;
      bindZoom($q);
      $q.querySelectorAll('input[name=ch]').forEach(r => r.onchange = () => { pending[q.id] = r.value; show(cur); renderNav(); });
      document.getElementById('flag').onclick = toggleFlag;
      document.getElementById('mark').onclick = () => { toggleMark(user, a, q.id); show(cur); };
      document.getElementById('prev').onclick = () => show(cur - 1);
      document.getElementById('next').onclick = () => show(cur + 1);
      document.getElementById('unsure').onclick = () => save('yellow');
      document.getElementById('confirm').onclick = () => save('green');
      renderNav();
      const nb = $grid.querySelector('.cur'); if (nb) nb.scrollIntoView({ block: 'nearest' });
    }
    function save(kind) {
      const q = qs[cur].q; const choice = pending[q.id] !== undefined ? pending[q.id] : (p.answers[q.id] || {}).choice;
      if (!choice) return toast('กรุณาเลือกคำตอบก่อน', 'bad');
      p.answers[q.id] = { choice, status: kind, at: Date.now() }; delete pending[q.id]; Store.saveAttempt(a);
      if (kind === 'green' && cur < qs.length - 1) show(cur + 1); else show(cur);
    }
    function toggleFlag() { const q = qs[cur].q; if (p.flags[q.id]) delete p.flags[q.id]; else p.flags[q.id] = true; Store.saveAttempt(a); show(cur); }
    function jump(kind) {
      for (let k = 1; k <= qs.length; k++) { const i = (cur + k) % qs.length; const q = qs[i].q; if (kind === 'f' ? p.flags[q.id] : status(q) === kind) return show(i); }
      toast('ไม่พบข้อที่ต้องการ');
    }
    $app.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => jump(b.dataset.jump));

    function finish(auto) {
      stopTick(); document.removeEventListener('keydown', onKey);
      // time up/submit: unsure (yellow) answers are counted as final (green)
      Object.values(p.answers).forEach(x => { if (x.status === 'yellow') x.status = 'green'; });
      p.submittedAt = Date.now(); p.autoSubmitted = !!auto; a.currentPart = pi + 1; Store.saveAttempt(a); Store.flush();
      go('#/partdone/' + a.id);
    }
    document.getElementById('submit').onclick = async () => {
      const c = { r: 0, y: 0, g: 0 }; qs.forEach(x => c[status(x.q)]++);
      const fl = Object.keys(p.flags).length;
      if (await confirmBox('ส่งคำตอบ Part ' + (pi + 1), `<p>ยืนยันแล้ว <b class="tg">${c.g}</b> · ไม่แน่ใจ <b class="ty">${c.y}</b> · ยังไม่บันทึก <b class="tr">${c.r}</b> · ปักธง ${fl}</p><p>เมื่อส่งแล้วจะกลับมาแก้ไม่ได้ ข้อสีเหลืองจะถูกนับเป็นคำตอบ</p>`, 'ส่งคำตอบ', true)) finish(false);
    };
    const $t = document.getElementById('timer'), $w = document.getElementById('warnbar');
    function onTick() {
      const left = p.endAt - Date.now();
      $t.textContent = fmtTime(left);
      const low = left < 5 * 60000;
      $t.classList.toggle('low', low); $w.hidden = !low;
      if (low && !warned5 && left > 0) {
        warned5 = true; p.warned5 = true; Store.saveAttempt(a);
        modal(`<h3>⚠️ เหลือเวลาน้อยกว่า 5 นาที</h3><p>ตรวจสอบข้อสีแดง (ยังไม่บันทึก) ให้เรียบร้อย ข้อสีเหลืองจะถูกนับเป็นคำตอบเมื่อหมดเวลา</p><div class="row end"><button class="btn primary" id="okw">รับทราบ</button></div>`);
        document.getElementById('okw').onclick = closeModal;
        try { const ctx = new (window.AudioContext || window.webkitAudioContext)(); const o = ctx.createOscillator(); o.frequency.value = 880; o.connect(ctx.destination); o.start(); setTimeout(() => o.stop(), 400); } catch (e) {}
      }
      if (left <= 0) { closeModal(); finish(true); }
    }
    function onKey(e) {
      if ($modal.innerHTML || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'radio') return;
      const k = e.key.toLowerCase();
      if (KEYS.includes(k) || ['1', '2', '3', '4', '5'].includes(k)) { const key = KEYS.includes(k) ? k : KEYS[+k - 1]; const q = qs[cur].q; if (q.choices.some(c => c.key === key)) { pending[q.id] = key; show(cur); } }
      else if (e.key === 'ArrowRight') show(cur + 1);
      else if (e.key === 'ArrowLeft') show(cur - 1);
      else if (e.key === 'Enter') { e.preventDefault(); save(e.shiftKey ? 'yellow' : 'green'); }
      else if (k === 'f') toggleFlag();
    }
    document.addEventListener('keydown', onKey);
    window.__examCleanup = () => document.removeEventListener('keydown', onKey);
    show(cur); onTick(); stopTick(); tick = setInterval(onTick, 500);
  }

  /* ---------------- part done ---------------- */
  function viewPartDone(user, id) {
    const a = Store.getAttempt(id); if (!a || a.user !== user.username) return go('#/home');
    const pi = a.currentPart - 1, p = a.parts[pi];
    const s = Store.scorePart(p);
    const more = a.currentPart < a.parts.length;
    $app.innerHTML = header(user) + `<main class="center"><div class="card prep">
      <h1>${p.autoSubmitted ? '⏰ หมดเวลา' : '✅ ส่งคำตอบแล้ว'}</h1><p class="muted">${esc(a.title)} — Part ${pi + 1}</p>
      <p>ตอบไป ${s.answered}/${s.total} ข้อ</p>
      <div id="sc" hidden class="bigscore">${s.correct}<span>/ ${s.keyed}</span></div>
      <p class="tiny muted" id="scn" hidden>${s.keyed < s.total ? `คิดคะแนนจาก ${s.keyed} ข้อที่มีเฉลย (อีก ${s.total - s.keyed} ข้อยังไม่มีเฉลย)` : ''}</p>
      <div class="row center wrapb">
        <button class="btn" id="show">ดูคะแนนเบื้องต้น</button>
        <a class="btn" href="#/result/${a.id}/${pi}">ดูเฉลยและคำอธิบาย</a>
        ${more ? `<a class="btn primary" href="#/prep/${a.id}">ไป Part ${a.currentPart + 1}</a>` : `<a class="btn primary" href="#/result/${a.id}">สรุปผลทั้งชุด</a>`}
      </div></div></main>`;
    bindHeader();
    document.getElementById('show').onclick = () => { document.getElementById('sc').hidden = false; document.getElementById('scn').hidden = false; };
  }

  /* ---------------- results & review ---------------- */
  function viewResult(user, id, partArg) {
    const a = Store.getAttempt(id); if (!a || (a.user !== user.username && user.role !== 'admin')) return go('#/home');
    const done = a.parts.map((p, i) => ({ p, i })).filter(x => x.p.submittedAt);
    if (!done.length) return go('#/home');
    let pi = partArg !== undefined ? +partArg : done[0].i;
    if (!a.parts[pi] || !a.parts[pi].submittedAt) pi = done[0].i;
    const sc = done.map(x => Object.assign({ i: x.i }, Store.scorePart(x.p)));
    const C = sc.reduce((n, s) => n + s.correct, 0), K = sc.reduce((n, s) => n + s.keyed, 0);
    const p = a.parts[pi], qs = Store.partQuestions(p);
    let filter = 'all';
    $app.innerHTML = header(user) + `<main class="wrap">
      <section class="card"><div class="row wrapb"><h2>ผลสอบ: ${esc(a.title)}${a.setId ? ` <span class="muted tiny">ครั้งที่ ${attemptNo(a)} · ${fmtDate(a.createdAt)}</span>` : ''}</h2><div class="grow"></div>
        ${a.user === user.username && a.setId && Store.getSet(a.setId) && isComplete(a) && !Store.myAttempts(user.username).some(x => x.setId === a.setId && !isComplete(x)) ? `<button class="btn small" data-retake="${a.setId}">สอบชุดนี้ใหม่อีกครั้ง</button>` : ''}
        <a class="btn small ghost" href="#/review/results">ผลสอบทั้งหมด</a><a class="btn small ghost" href="#/home">หน้าแรก</a></div>
        <div class="scores">${sc.map(s => `<a class="scorebox ${s.i === pi ? 'on' : ''}" href="#/result/${a.id}/${s.i}"><div>Part ${s.i + 1}</div><b>${s.correct}<small>/${s.keyed}</small></b><div class="muted tiny">${s.keyed ? Math.round(s.correct / s.keyed * 100) : 0}%</div></a>`).join('')}
        <div class="scorebox total"><div>รวม</div><b>${C}<small>/${K}</small></b><div class="muted tiny">${K ? Math.round(C / K * 100) : 0}%</div></div></div>
        <p class="tiny muted">เฉลยส่วนใหญ่สร้างโดย AI และกำลังรอตรวจทาน หากเห็นว่าเฉลยผิดกด "โต้แย้งเฉลย" ได้ในแต่ละข้อ</p>
      </section>
      ${adviceHTML(done.map(x => x.p), isComplete(a))}
      ${breakdownHTML(done.map(x => x.p))}
      <section class="card"><div class="row"><h2>เฉลย Part ${pi + 1}</h2><div class="grow"></div>
        <select id="flt"><option value="all">ทุกข้อ</option><option value="wrong">ตอบผิด/ไม่ได้ตอบ</option><option value="right">ตอบถูก</option><option value="flag">ปักธง</option><option value="mark">Mark จะอ่านเพิ่ม</option></select></div>
        <div id="rv"></div></section></main>`;
    bindHeader();
    const $rv = document.getElementById('rv');
    function render() {
      let lastStem = null; let html = '';
      qs.forEach((x, i) => {
        const ans = (p.answers[x.q.id] || {}).choice; const ok = x.q.answer && ans === x.q.answer;
        if (filter === 'wrong' && (ok || !x.q.answer)) return;
        if (filter === 'right' && !ok) return;
        if (filter === 'flag' && !p.flags[x.q.id]) return;
        if (filter === 'mark' && !isMarked(user, x.q.id)) return;
        if (lastStem !== x.stem.id) {
          if (lastStem) html += '</div>';
          html += `<div class="rstem"><div class="stemhead">STEM ${p.stemIds.indexOf(x.stem.id) + 1} <span class="muted tiny">${esc(x.stem.source)}</span></div><div class="case">${nl(x.stem.case)}</div>${imgsHTML(x.stem.images)}`;
          lastStem = x.stem.id;
        }
        const srcLabel = { ai: 'เฉลยโดย AI', pdf: 'เฉลยจากไฟล์ต้นฉบับ', admin: 'ตรวจโดย admin' }[x.q.answerSource] || '';
        html += `<div class="rq ${!x.q.answer ? 'nokey' : ok ? 'right' : 'wrong'}">
          <div class="qhead"><span class="qno">ข้อ ${i + 1}</span>${p.flags[x.q.id] ? '🚩' : ''}
            <span class="st ${!x.q.answer ? '' : ok ? 'g' : 'r'}">${!x.q.answer ? 'ยังไม่มีเฉลย' : ok ? 'ถูก' : ans ? 'ผิด' : 'ไม่ได้ตอบ'}</span><div class="grow"></div>
            <button class="btn tiny ghost" data-disp="${x.q.id}">โต้แย้งเฉลย</button>${a.user === user.username ? markBtn(user, x.q.id) : ''}</div>
          <div class="qtext">${nl(x.q.text)}</div>${imgsHTML(x.q.images)}
          <div class="choices ro">${x.q.choices.map(c => `<div class="choice ${c.key === x.q.answer ? 'key' : ''} ${c.key === ans && c.key !== x.q.answer ? 'mine' : ''}"><b>${c.key.toUpperCase()}.</b><span>${nl(c.text)}</span>${c.key === ans ? '<em>คำตอบของคุณ</em>' : ''}</div>`).join('')}</div>
          <details class="expl" ${filter !== 'all' ? 'open' : ''}><summary>คำอธิบาย ${srcLabel ? `<span class="tag">${srcLabel}</span>` : ''} ${x.q.confidence && x.q.answerSource === 'ai' ? `<span class="tag ${x.q.confidence === 'low' ? 'r' : x.q.confidence === 'medium' ? 'y' : 'g'}">ความมั่นใจ ${x.q.confidence}</span>` : ''}</summary>
            <div>${x.q.explanation ? nl(x.q.explanation) : '<span class="muted">ยังไม่มีคำอธิบาย</span>'}</div>
            ${x.q.reference ? `<div class="ref">📚 อ้างอิง: ${esc(x.q.reference)}</div>` : ''}
            ${x.q.task ? `<div class="tostag">TOS: ${esc(SUBJ_TH[x.q.subject] || x.q.subject || '')} · ${esc(TASK_TH[x.q.task] || x.q.task)} · ระดับ ${esc(LEVEL_TH[x.q.level] || x.q.level || '')}${x.q.tosTopic ? ' · ' + esc(x.q.tosTopic) : ''}</div>` : ''}</details></div>`;
      });
      if (lastStem) html += '</div>';
      $rv.innerHTML = html || '<p class="muted">ไม่มีข้อที่ตรงกับตัวกรอง</p>';
      bindZoom($rv);
      $rv.querySelectorAll('[data-disp]').forEach(b => b.onclick = () => disputeDialog(user, a, b.dataset.disp));
      $rv.querySelectorAll('[data-mark]').forEach(b => b.onclick = () => { const on = toggleMark(user, a, b.dataset.mark); b.outerHTML = markBtn(user, b.dataset.mark); render(); });
    }
    document.getElementById('flt').onchange = e => { filter = e.target.value; render(); };
    bindRetake(user);
    render();
  }
  function disputeDialog(user, a, qid) {
    const { q } = Store.bank().byQ[qid];
    const d = modal(`<h3>โต้แย้งเฉลย</h3><div class="qtext">${nl(q.text)}</div>
      <p>เฉลยปัจจุบัน: <b>${(q.answer || '-').toUpperCase()}</b></p>
      <label>คำตอบที่คิดว่าถูก<select id="pa">${q.choices.map(c => `<option value="${c.key}">${c.key.toUpperCase()}. ${esc(c.text.slice(0, 80))}</option>`).join('')}</select></label>
      <label>เหตุผล / แหล่งอ้างอิง<textarea id="rs" rows="4" placeholder="เช่น อ้างอิงตำรา ... หน้า ..."></textarea></label>
      <div class="row end"><button class="btn ghost" data-x>ยกเลิก</button><button class="btn primary" data-ok>ส่งถึง admin</button></div>`);
    d.querySelector('[data-x]').onclick = closeModal;
    d.querySelector('[data-ok]').onclick = () => {
      const rs = d.querySelector('#rs').value.trim(); if (!rs) return toast('กรุณาใส่เหตุผล', 'bad');
      Store.addDispute({ user: user.username, attemptId: a.id, qid, proposed: d.querySelector('#pa').value, current: q.answer, reason: rs });
      closeModal(); toast('ส่งคำโต้แย้งแล้ว', 'ok');
    };
  }

  /* ---------------- admin ---------------- */
  function viewAdmin(user, tab = 'bank') {
    if (user.role !== 'admin') return go('#/home');
    const open = Store.disputes().filter(d => d.status === 'open').length;
    const pend = Store.users().filter(u => u.status === 'pending').length;
    const tabs = [['sets', 'ชุดข้อสอบ'], ['bank', 'คลังข้อสอบ'], ['disputes', `คำโต้แย้ง${open ? ` <span class="badge">${open}</span>` : ''}`], ['users', `ผู้ใช้${pend ? ` <span class="badge">${pend}</span>` : ''}`], ['progress', 'ความคืบหน้านักศึกษา'], ['data', 'นำเข้า/สำรองข้อมูล']];
    $app.innerHTML = header(user) + `<main class="wrap"><nav class="tabs big">${tabs.map(([k, l]) => `<a class="tab ${k === tab ? 'on' : ''}" href="#/admin/${k}">${l}</a>`).join('')}</nav><div id="ad"></div></main>`;
    bindHeader();
    const $ad = document.getElementById('ad');
    (({ sets: adminSets, bank: adminBank, disputes: adminDisputes, users: adminUsers, progress: adminProgress, data: adminData })[tab] || adminSets)($ad, user);
  }

  function adminSets($ad, me) {
    const list = Store.sets(); const act = Store.activeSetId(); const b = Store.bank();
    const open = sessionStorage.getItem('nl2_set_open');
    $ad.innerHTML = `<section class="card"><div class="row"><h2>ชุดข้อสอบ (${list.length})</h2><div class="grow"></div>
        <input id="nsname" placeholder="ชื่อชุดใหม่" value="ชุดที่ ${list.length + 1}"><button class="btn primary" id="gen">+ สุ่มสร้างชุดใหม่</button></div>
      <p class="muted tiny">ชุดละ 4 Part × 75 ข้อ สุ่มทั้ง stem โดยเลือก stem ที่ยังไม่อยู่ในชุดอื่นก่อน · นักศึกษาจะเห็นเฉพาะชุดที่ "เปิดสอบ"</p>
      <table class="tbl"><thead><tr><th>เปิดสอบ</th><th>ชื่อชุด</th><th>ข้อ</th><th>มีเฉลย</th><th>AI มั่นใจต่ำ</th><th>คนทำแล้ว</th><th></th></tr></thead><tbody>
      <tr><td><input type="radio" name="act" value="" ${!act ? 'checked' : ''}></td><td class="muted" colspan="6">ปิดการสอบ (ไม่มีชุดที่เปิด)</td></tr>
      ${list.map(st => { const x = Store.setStats(st); const n = Store.attempts().filter(a => a.setId === st.id).length;
        return `<tr class="${st.id === act ? 'actrow' : ''}"><td><input type="radio" name="act" value="${st.id}" ${st.id === act ? 'checked' : ''}></td>
        <td><b>${esc(st.name)}</b>${x.missing ? ` <span class="tag r">stem หาย ${x.missing}</span>` : ''}</td><td>${x.q}</td><td>${x.keyed}</td><td>${x.low}</td><td>${n}</td>
        <td class="row end"><button class="btn tiny" data-open="${st.id}">${open === st.id ? 'ซ่อน' : 'ดู/แก้ไข'}</button><button class="btn tiny" data-ren="${st.id}">เปลี่ยนชื่อ</button><button class="btn tiny danger" data-del="${st.id}">ลบ</button></td></tr>`; }).join('')}
      </tbody></table></section><div id="setdetail"></div>`;
    $ad.querySelectorAll('[name=act]').forEach(r => r.onchange = () => { Store.setActive(r.value); toast(r.value ? 'เปิดสอบชุด "' + Store.getSet(r.value).name + '" แล้ว' : 'ปิดการสอบแล้ว', 'ok'); adminSets($ad, me); });
    document.getElementById('gen').onclick = () => { const st = Store.generateSet(document.getElementById('nsname').value.trim() || 'ชุดใหม่'); const x = Store.setStats(st); toast(`สร้าง "${st.name}" ${x.q} ข้อ`, 'ok'); sessionStorage.setItem('nl2_set_open', st.id); adminSets($ad, me); };
    $ad.querySelectorAll('[data-open]').forEach(bt => bt.onclick = () => { sessionStorage.setItem('nl2_set_open', open === bt.dataset.open ? '' : bt.dataset.open); adminSets($ad, me); });
    $ad.querySelectorAll('[data-ren]').forEach(bt => bt.onclick = () => { const st = Store.getSet(bt.dataset.ren); const n = prompt('ชื่อชุดใหม่', st.name); if (n) { st.name = n; Store.updateSet(st); adminSets($ad, me); } });
    $ad.querySelectorAll('[data-del]').forEach(bt => bt.onclick = async () => { if (await confirmBox('ลบชุดข้อสอบ', 'ลบชุดนี้? (ประวัติการสอบของนักศึกษายังอยู่)', 'ลบ', true)) { Store.deleteSet(bt.dataset.del); adminSets($ad, me); } });
    const st = open && Store.getSet(open); if (!st) return;
    const det = document.getElementById('setdetail');
    det.innerHTML = `<section class="card"><h2>${esc(st.name)}</h2>${st.parts.map((ids, pi) => { const n = ids.reduce((k, id) => k + (b.byStem[id] ? Store.usableQs(b.byStem[id]).length : 0), 0);
      return `<h3>Part ${pi + 1} <span class="muted tiny">${ids.length} stem · ${n} ข้อ</span></h3>${ids.map((id, i) => { const s = b.byStem[id]; if (!s) return `<div class="arow"><div class="asrc">${esc(id)}</div><div class="acase tr">ไม่พบ stem นี้ในคลัง</div><div><button class="btn tiny" data-swap="${pi}|${id}">สุ่มเปลี่ยน</button></div></div>`;
        return `<div class="arow"><div class="asrc">${i + 1}. ${esc(s.source)} · ${esc(s.subject || '')}</div><div class="acase" data-edit="${id}">${esc(s.case.slice(0, 140))}…</div>
        <div class="row"><span class="akeys">${Store.usableQs(s).map(q => `<span class="k ${!q.answer ? 'none' : q.answerSource === 'admin' || q.answerSource === 'pdf' ? 'ok' : q.confidence === 'low' ? 'low' : 'ai'}">${(q.answer || '?').toUpperCase()}</span>`).join('')}</span><button class="btn tiny" data-swap="${pi}|${id}">สุ่มเปลี่ยน</button></div></div>`; }).join('')}`; }).join('')}</section>`;
    det.querySelectorAll('[data-swap]').forEach(bt => bt.onclick = () => { const [pi, id] = bt.dataset.swap.split('|'); const r = Store.replaceStemInSet(st.id, +pi, id); toast(r ? 'เปลี่ยนเป็น ' + r.source : 'ไม่มี stem ให้เปลี่ยน', r ? 'ok' : 'bad'); adminSets($ad, me); });
    det.querySelectorAll('[data-edit]').forEach(el => { el.style.cursor = 'pointer'; el.onclick = () => editStem(b.byStem[el.dataset.edit], () => adminSets($ad, me)); });
  }

  function adminBank($ad) {
    const b = Store.bank();
    const sources = [...new Set(b.stems.map(s => s.source))];
    const st = Object.assign({ q: '', src: '', f: '', sub: '', page: 0 }, JSON.parse(sessionStorage.getItem('nl2_adm_filter') || '{}'));
    $ad.innerHTML = `<section class="card"><div class="row wrapb">
      <input id="aq" placeholder="ค้นหาข้อความ หรือรหัส stem เช่น G3-S01..." value="${esc(st.q)}" class="grow">
      <select id="asrc"><option value="">ทุกแหล่ง</option>${sources.map(s => `<option ${s === st.src ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      <select id="af"><option value="">ทั้งหมด</option><option value="nokey" ${st.f === 'nokey' ? 'selected' : ''}>ยังไม่มีเฉลย</option><option value="low" ${st.f === 'low' ? 'selected' : ''}>AI มั่นใจต่ำ</option><option value="ai" ${st.f === 'ai' ? 'selected' : ''}>เฉลย AI ยังไม่ตรวจ</option><option value="checked" ${st.f === 'checked' ? 'selected' : ''}>ตรวจแล้ว</option><option value="n3" ${st.f === 'n3' ? 'selected' : ''}>stem ที่ไม่ใช่ 3 ข้อ</option><option value="gen" ${st.f === 'gen' ? 'selected' : ''}>สร้างโดย AI</option><option value="unusable" ${st.f === 'unusable' ? 'selected' : ''}>มีข้อที่ไม่ใช้ในข้อสอบ</option><option value="needimg" ${st.f === 'needimg' ? 'selected' : ''}>ควรใส่รูป (ยังไม่มีรูป)</option></select>
      <select id="asub"><option value="">ทุกสาขา</option>${[...new Set(b.stems.map(s => s.subject || 'Other'))].sort().map(x => `<option ${x === st.sub ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <button class="btn primary" id="addstem">+ เพิ่ม stem</button></div>
      <p class="tiny muted" id="acount"></p><div id="alist"></div><div class="row center" id="apager"></div></section>`;
    const PER = 30;
    function filtered() {
      const q = st.q.trim().toLowerCase();
      return b.stems.filter(s => (!st.src || s.source === st.src) && (!st.sub || (s.subject || 'Other') === st.sub)
        && (!q || (s.id + ' ' + s.case + ' ' + s.questions.map(x => x.text + ' ' + x.choices.map(c => c.text).join(' ')).join(' ')).toLowerCase().includes(q))
        && (!st.f || (st.f === 'nokey' ? s.questions.some(x => !x.answer) : st.f === 'low' ? s.questions.some(x => x.confidence === 'low') : st.f === 'ai' ? s.questions.some(x => x.answerSource === 'ai') : st.f === 'checked' ? s.questions.every(x => x.answerSource === 'admin' || x.answerSource === 'pdf') : st.f === 'n3' ? s.questions.length !== 3 : st.f === 'gen' ? s.generated : st.f === 'unusable' ? s.questions.some(x => x.usable === false) : st.f === 'needimg' ? (s.imageNeeded && !(s.images || []).length) : true)));
    }
    function render() {
      sessionStorage.setItem('nl2_adm_filter', JSON.stringify(st));
      const list = filtered(); const pages = Math.ceil(list.length / PER) || 1; st.page = Math.min(st.page, pages - 1);
      document.getElementById('acount').textContent = `${list.length} stem`;
      document.getElementById('alist').innerHTML = list.slice(st.page * PER, st.page * PER + PER).map(s => `<div class="arow" data-id="${s.id}">
        <div class="asrc">${esc(s.source)}${s.generated ? ' · <b>' + esc(s.id) + '</b>' : s.stemNo ? ' · stem ' + s.stemNo : ''}<br>${esc(s.subject || '')}${s.generated ? ` <span class="tag">AI${s.genType ? ' · ' + esc(s.genType) : ''}</span>` : ''}</div>
        <div class="acase">${esc(s.case.slice(0, 180))}${s.case.length > 180 ? '…' : ''}</div>
        <div class="akeys">${s.questions.map(q => `<span class="k ${!q.answer ? 'none' : q.answerSource === 'admin' || q.answerSource === 'pdf' ? 'ok' : q.confidence === 'low' ? 'low' : 'ai'}" title="${esc(q.text)}">${(q.answer || '?').toUpperCase()}</span>`).join('')}</div></div>`).join('') || '<p class="muted">ไม่พบ</p>';
      document.getElementById('alist').querySelectorAll('.arow').forEach(r => r.onclick = () => editStem(b.byStem[r.dataset.id], render));
      document.getElementById('apager').innerHTML = pages > 1 ? `<button class="btn small" ${st.page ? '' : 'disabled'} data-p="-1">◀</button><span>หน้า ${st.page + 1}/${pages}</span><button class="btn small" ${st.page < pages - 1 ? '' : 'disabled'} data-p="1">▶</button>` : '';
      document.getElementById('apager').querySelectorAll('[data-p]').forEach(x => x.onclick = () => { st.page += +x.dataset.p; render(); window.scrollTo(0, 0); });
    }
    let t; document.getElementById('aq').oninput = e => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value; st.page = 0; render(); }, 250); };
    document.getElementById('asrc').onchange = e => { st.src = e.target.value; st.page = 0; render(); };
    document.getElementById('af').onchange = e => { st.f = e.target.value; st.page = 0; render(); };
    document.getElementById('asub').onchange = e => { st.sub = e.target.value; st.page = 0; render(); };
    document.getElementById('addstem').onclick = () => editStem({ id: Store.uid('s'), source: 'เพิ่มโดย admin', case: '', images: [], questions: [0, 1, 2].map(i => ({ id: Store.uid('q'), text: '', choices: KEYS.map(k => ({ key: k, text: '' })), answer: '', explanation: '' })) }, () => { viewAdmin(Store.current(), 'bank'); }, true);
    render();
  }

  function editStem(stem, after, isNew) {
    const s = JSON.parse(JSON.stringify(stem));
    const d = modal(`<h3>${isNew ? 'เพิ่ม' : 'แก้ไข'} stem <span class="muted tiny">${esc(s.id)}</span></h3>
      <div class="grid2"><label>แหล่งที่มา<input id="e-src" value="${esc(s.source)}"></label><label>วิชา/หัวข้อ<input id="e-sub" value="${esc(s.subject || '')}"></label></div>
      ${s.imageNeeded ? `<div class="notice">🖼️ <b>รูปที่ควรใส่:</b> ${esc(s.imageNeeded)}</div>` : ''}
      <label>ข้อมูลเคส (stem)<textarea id="e-case" rows="5">${esc(s.case)}</textarea></label>
      <label>รูปประกอบ stem (บรรทัดละ 1 รูป: img/… ในฐานข้อมูล หรือ URL)<textarea id="e-img" rows="2">${esc((s.images || []).join('\n'))}</textarea></label>
      <div class="row"><label class="btn small">อัปโหลดรูปใหม่<input type="file" accept="image/*" id="e-up" hidden multiple></label><span class="tiny muted" id="e-upmsg"></span></div>
      <div id="e-prev"></div>
      <div id="e-qs"></div>
      <div class="row"><button class="btn small" id="e-addq">+ เพิ่มคำถาม</button><div class="grow"></div>
        ${isNew ? '' : '<button class="btn danger small" id="e-del">ลบ stem</button>'}
        <button class="btn ghost" data-x>ยกเลิก</button><button class="btn primary" id="e-save">บันทึก</button></div>`, { wide: true });
    const $qs = d.querySelector('#e-qs');
    function drawQs() {
      $qs.innerHTML = s.questions.map((q, i) => `<fieldset class="eq" data-i="${i}"><legend>คำถามที่ ${i + 1} <label class="chk inl"><input type="checkbox" data-f="usable" ${q.usable !== false ? 'checked' : ''}> ใช้ในข้อสอบ</label>${q.choicesAdded ? ' <span class="tag y">AI เติมตัวเลือก</span>' : ''} <button class="btn tiny ghost" data-rmq="${i}">ลบ</button></legend>
        <textarea data-f="text" rows="2" placeholder="คำถาม">${esc(q.text)}</textarea>
        ${q.choices.map((c, j) => `<div class="row"><b>${c.key.toUpperCase()}</b><input data-c="${j}" value="${esc(c.text)}" class="grow"></div>`).join('')}
        <div class="grid2"><label>เฉลย<select data-f="answer"><option value="">— ยังไม่มี —</option>${q.choices.map(c => `<option ${q.answer === c.key ? 'selected' : ''}>${c.key}</option>`).join('')}</select></label>
        <label>สถานะเฉลย<select data-f="answerSource"><option value="ai" ${q.answerSource === 'ai' ? 'selected' : ''}>AI (ยังไม่ตรวจ)</option><option value="admin" ${q.answerSource === 'admin' || !q.answerSource ? 'selected' : ''}>ตรวจแล้วโดย admin</option><option value="pdf" ${q.answerSource === 'pdf' ? 'selected' : ''}>จากไฟล์ต้นฉบับ</option></select></label></div>
        <textarea data-f="explanation" rows="3" placeholder="คำอธิบาย">${esc(q.explanation || '')}</textarea>
        <input data-f="reference" placeholder="อ้างอิง (เช่น IADT guidelines 2020)" value="${esc(q.reference || '')}">
        <input data-f="images" placeholder="รูปของคำถาม (คั่นด้วย ,)" value="${esc((q.images || []).join(','))}"></fieldset>`).join('');
      $qs.querySelectorAll('[data-rmq]').forEach(bt => bt.onclick = e => { e.preventDefault(); collect(); s.questions.splice(+bt.dataset.rmq, 1); drawQs(); });
    }
    function collect() {
      s.source = d.querySelector('#e-src').value.trim(); s.subject = d.querySelector('#e-sub').value.trim();
      s.case = d.querySelector('#e-case').value; s.images = d.querySelector('#e-img').value.split('\n').map(x => x.trim()).filter(Boolean);
      $qs.querySelectorAll('.eq').forEach(fs => {
        const q = s.questions[+fs.dataset.i];
        const prevAns = q.answer;
        q.text = fs.querySelector('[data-f=text]').value; q.usable = fs.querySelector('[data-f=usable]').checked; q.answer = fs.querySelector('[data-f=answer]').value;
        q.answerSource = fs.querySelector('[data-f=answerSource]').value;
        if (prevAns !== q.answer && q.answerSource === 'ai') q.answerSource = 'admin';
        q.explanation = fs.querySelector('[data-f=explanation]').value; q.reference = fs.querySelector('[data-f=reference]').value.trim(); if (!q.reference) delete q.reference;
        q.images = fs.querySelector('[data-f=images]').value.split(',').map(x => x.trim()).filter(Boolean);
        fs.querySelectorAll('[data-c]').forEach(inp => q.choices[+inp.dataset.c].text = inp.value);
        if (q.answerSource !== 'ai') delete q.confidence;
      });
    }
    drawQs();
    const prev = () => { const box = d.querySelector('#e-prev'); box.innerHTML = imgsHTML(d.querySelector('#e-img').value.split('\n').map(x => x.trim()).filter(Boolean)); bindZoom(box); };
    prev(); d.querySelector('#e-img').onchange = prev;
    d.querySelector('#e-up').onchange = async e => {
      const msg = d.querySelector('#e-upmsg'); const ta = d.querySelector('#e-img');
      for (const f of e.target.files) {
        msg.textContent = 'กำลังอัปโหลด ' + f.name + '…';
        try { const src = await Store.uploadImage(f); ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + src; } catch (x) { toast('อัปโหลดไม่สำเร็จ: ' + x.message, 'bad'); }
      }
      msg.textContent = ''; prev();
    };
    d.querySelector('#e-addq').onclick = () => { collect(); s.questions.push({ id: Store.uid('q'), text: '', choices: KEYS.map(k => ({ key: k, text: '' })), answer: '', explanation: '' }); drawQs(); };
    d.querySelector('[data-x]').onclick = closeModal;
    d.querySelector('#e-save').onclick = () => { collect(); Store.saveStem(s); closeModal(); toast('บันทึกแล้ว', 'ok'); after && after(); };
    const del = d.querySelector('#e-del'); if (del) del.onclick = async () => { if (await confirmBox('ลบ stem', 'ลบ stem นี้ออกจากคลัง?', 'ลบ', true)) { Store.removeStem(s.id); after && after(); } };
  }

  function adminDisputes($ad) {
    const b = Store.bank();
    const ds = Store.disputes().sort((x, y) => (x.status === 'open' ? 0 : 1) - (y.status === 'open' ? 0 : 1) || y.createdAt - x.createdAt);
    $ad.innerHTML = `<section class="card"><h2>คำโต้แย้งเฉลย</h2>${ds.length ? ds.map(d => {
      const r = b.byQ[d.qid]; if (!r) return '';
      const { q, stem } = r;
      return `<div class="disp ${d.status}"><div class="row"><b>${esc(Store.userName(d.user))}</b><span class="muted tiny">${fmtDate(d.createdAt)} · ${esc(stem.source)}</span><div class="grow"></div><span class="tag ${d.status === 'open' ? 'y' : d.status === 'accepted' ? 'g' : 'r'}">${{ open: 'รอพิจารณา', accepted: 'ยอมรับ', rejected: 'ไม่ยอมรับ' }[d.status]}</span></div>
        <details><summary>ดูเคส</summary><div class="case">${nl(stem.case)}</div></details>
        <div class="qtext">${nl(q.text)}</div>
        <div class="choices ro">${q.choices.map(c => `<div class="choice ${c.key === q.answer ? 'key' : ''} ${c.key === d.proposed ? 'prop' : ''}"><b>${c.key.toUpperCase()}.</b><span>${nl(c.text)}</span>${c.key === d.proposed ? '<em>นักศึกษาเสนอ</em>' : ''}${c.key === q.answer ? '<em>เฉลยปัจจุบัน</em>' : ''}</div>`).join('')}</div>
        <p><b>เหตุผล:</b> ${nl(d.reason)}</p>
        ${d.status === 'open' ? `<div class="row wrapb"><input class="grow" placeholder="หมายเหตุถึงนักศึกษา" data-note="${d.id}">
          <button class="btn green small" data-acc="${d.id}">ยอมรับ → เปลี่ยนเฉลยเป็น ${d.proposed.toUpperCase()}</button>
          <button class="btn small" data-edit="${d.id}">แก้ไขข้อนี้</button><button class="btn danger small" data-rej="${d.id}">ไม่ยอมรับ</button></div>` : d.adminNote ? `<p class="muted">หมายเหตุ: ${esc(d.adminNote)}</p>` : ''}</div>`;
    }).join('') : '<p class="muted">ยังไม่มีคำโต้แย้ง</p>'}</section>`;
    const note = id => ($ad.querySelector(`[data-note="${id}"]`) || {}).value || '';
    $ad.querySelectorAll('[data-acc]').forEach(bt => bt.onclick = () => {
      const d = Store.disputes().find(x => x.id === bt.dataset.acc); const { stem, q } = Store.bank().byQ[d.qid];
      const s = JSON.parse(JSON.stringify(stem)); const qq = s.questions.find(x => x.id === q.id);
      qq.answer = d.proposed; qq.answerSource = 'admin'; delete qq.confidence;
      qq.explanation = (qq.explanation ? qq.explanation + '\n\n' : '') + `[แก้เฉลยจากคำโต้แย้ง ${new Date().toLocaleDateString('th-TH')}] ${d.reason}`;
      Store.saveStem(s); Store.updateDispute(d.id, { status: 'accepted', adminNote: note(d.id), resolvedAt: Date.now() });
      toast('เปลี่ยนเฉลยแล้ว', 'ok'); viewAdmin(Store.current(), 'disputes');
    });
    $ad.querySelectorAll('[data-rej]').forEach(bt => bt.onclick = () => { Store.updateDispute(bt.dataset.rej, { status: 'rejected', adminNote: note(bt.dataset.rej), resolvedAt: Date.now() }); viewAdmin(Store.current(), 'disputes'); });
    $ad.querySelectorAll('[data-edit]').forEach(bt => bt.onclick = () => { const d = Store.disputes().find(x => x.id === bt.dataset.edit); editStem(Store.bank().byQ[d.qid].stem, () => viewAdmin(Store.current(), 'disputes')); });
  }

  function adminUsers($ad, me) {
    const us = Store.users().slice().sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || (b.createdAt || 0) - (a.createdAt || 0));
    const st = { pending: '<span class="tag y">รออนุมัติ</span>', approved: '<span class="tag g">อนุมัติแล้ว</span>', rejected: '<span class="tag r">ไม่อนุมัติ/ระงับ</span>' };
    const approved = us.filter(u => u.status === 'approved').length;
    $ad.innerHTML = `<section class="card"><h2>ผู้ใช้ (${us.length}) <span class="muted tiny">อนุมัติแล้ว ${approved} คน</span></h2>
      <p class="muted tiny">คนที่สมัครเข้ามาจะอยู่สถานะ "รออนุมัติ" และยังเปิดข้อสอบไม่ได้จนกว่าคุณจะกดอนุมัติ · กด "ระงับ" เพื่อตัดสิทธิ์คนที่อนุมัติไปแล้ว</p>
      <table class="tbl"><thead><tr><th>ชื่อ</th><th>อีเมล</th><th>สมัครเมื่อ</th><th>สถานะ</th><th>บทบาท</th><th>ชุดสอบ</th><th></th></tr></thead><tbody>
      ${us.map(u => `<tr class="${u.status === 'pending' ? 'actrow' : ''}"><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td class="tiny">${u.createdAt ? fmtDate(u.createdAt) : '-'}</td><td>${st[u.status] || esc(u.status)}</td>
      <td><select data-role="${esc(u.uid)}" ${u.uid === me.uid ? 'disabled' : ''}><option ${u.role === 'student' ? 'selected' : ''} value="student">student</option><option ${u.role === 'admin' ? 'selected' : ''} value="admin">admin</option></select></td>
      <td>${Store.myAttempts(u.uid).length}</td><td class="row end">
        ${u.uid === me.uid ? '<span class="muted tiny">บัญชีของคุณ</span>' : `
        ${u.status !== 'approved' ? `<button class="btn tiny green" data-st="${esc(u.uid)}|approved">อนุมัติ</button>` : ''}
        ${u.status === 'pending' ? `<button class="btn tiny danger" data-st="${esc(u.uid)}|rejected">ไม่อนุมัติ</button>` : ''}
        ${u.status === 'approved' ? `<button class="btn tiny danger" data-st="${esc(u.uid)}|rejected">ระงับ</button>` : ''}
        <button class="btn tiny" data-reset="${esc(u.email)}">ส่งลิงก์ตั้งรหัสใหม่</button>`}</td></tr>`).join('')}
      </tbody></table></section>`;
    $ad.querySelectorAll('[data-role]').forEach(s => s.onchange = async () => {
      if (s.value === 'admin' && !await confirmBox('ให้สิทธิ์ admin', 'admin แก้ไขข้อสอบ เฉลย และอนุมัติผู้ใช้ได้ทั้งหมด ยืนยัน?', 'ยืนยัน')) { s.value = 'student'; return; }
      await Store.setRole(s.dataset.role, s.value); toast('อัปเดตแล้ว', 'ok'); adminUsers($ad, me);
    });
    $ad.querySelectorAll('[data-st]').forEach(bt => bt.onclick = async () => {
      const [u, status] = bt.dataset.st.split('|'); bt.disabled = true;
      await Store.setStatus(u, status); toast(status === 'approved' ? 'อนุมัติแล้ว' : 'อัปเดตแล้ว', 'ok'); viewAdmin(me, 'users');
    });
    $ad.querySelectorAll('[data-reset]').forEach(bt => bt.onclick = async () => { try { await Store.resetPassword(bt.dataset.reset); toast('ส่งอีเมลตั้งรหัสผ่านใหม่แล้ว', 'ok'); } catch (e) { toast(e.message, 'bad'); } });
  }

  function adminData($ad) {
    const b = Store.bank();
    const imgCount = new Set(b.stems.flatMap(s => (s.images || []).concat(...s.questions.map(q => q.images || [])))).size;
    $ad.innerHTML = `<section class="card"><h2>คลังข้อสอบในฐานข้อมูล</h2>
      <p>${b.stems.length} stem · ${b.stems.reduce((n, s) => n + s.questions.length, 0)} ข้อ · ${imgCount} รูป · ${Store.sets().length} ชุดข้อสอบ</p>
      <p class="muted tiny">การแก้ไขข้อสอบ เฉลย และชุดข้อสอบ บันทึกลงฐานข้อมูลทันที นักศึกษาเห็นการเปลี่ยนแปลงเมื่อเข้าเว็บครั้งถัดไป</p>
      <div class="row wrapb"><button class="btn" id="exb">ดาวน์โหลดสำรองคลังข้อสอบ (.json)</button><button class="btn" id="clc">ล้างแคชในเครื่องนี้</button></div></section>
      <section class="card"><h2>เพิ่มข้อสอบชุดใหม่ (ไม่ลบของเดิม)</h2>
      <p class="muted tiny">ใช้กับไฟล์ข้อสอบเพิ่มเติม เช่น <code>nl2-special-set-1.json</code> ที่ AI สร้างให้ ข้อสอบจะถูกเพิ่มเข้าคลัง และชุดข้อสอบในไฟล์จะไปอยู่ในแท็บ "ชุดข้อสอบ" ข้อสอบและการแก้ไขเดิมยังอยู่ครบ</p>
      <div class="row wrapb"><button class="btn primary" id="apb">เลือกไฟล์และเพิ่มข้อสอบ</button></div><pre class="log" id="alog" hidden></pre></section>
      <section class="card"><h2>นำเข้าคลังข้อสอบ (แทนที่ทั้งหมด)</h2>
      <p class="muted tiny">ใช้ครั้งแรกเพื่ออัปโหลดไฟล์ <code>nl2-seed.json</code> (ข้อสอบ + เฉลย + รูป + ชุดข้อสอบ) ขึ้นฐานข้อมูล หรือใช้กู้คืนจากไฟล์สำรอง · <b>ข้อสอบเดิมในฐานข้อมูลจะถูกแทนที่ทั้งหมด</b> (ประวัติสอบและผู้ใช้ไม่หาย)</p>
      <div class="row wrapb"><button class="btn primary" id="imb">เลือกไฟล์และนำเข้า</button></div><pre class="log" id="ilog" hidden></pre></section>`;
    document.getElementById('exb').onclick = () => download('nl2-bank-backup-' + new Date().toISOString().slice(0, 10) + '.json', Store.exportBank());
    document.getElementById('clc').onclick = async () => { await Store.clearCache(); toast('ล้างแคชแล้ว จะโหลดใหม่ครั้งถัดไป', 'ok'); };
    document.getElementById('apb').onclick = async () => {
      const t = await pickFile(); if (!t) return;
      let json; try { json = JSON.parse(t); if (!json.stems) json.stems = []; if (!Array.isArray(json.stems) || (!json.stems.length && !json.topics)) throw 0; } catch (e) { return toast('ไฟล์ไม่ถูกต้อง', 'bad'); }
      const nq = json.stems.reduce((n, s) => n + s.questions.length, 0);
      const nt = Object.keys(json.topics || {}).length;
      if (!await confirmBox('เพิ่ม/อัปเดตคลังข้อสอบ', `${json.stems.length ? `${json.stems.length} stem (${nq} ข้อ) — stem ที่ id ซ้ำจะถูกแทนที่ด้วยเวอร์ชันใหม่` : ''}${nt ? `${json.stems.length ? '<br>' : ''}ป้ายหัวข้อ (เรื่อง) ${nt} stem` : ''}${(json.sets || []).length ? `, ชุดข้อสอบใหม่ ${json.sets.length} ชุด: ${json.sets.map(x => esc(x.name)).join(', ')}` : ''} — เพิ่มเข้าคลังโดยไม่ลบของเดิม?`, 'เพิ่ม')) return;
      const log = document.getElementById('alog'); log.hidden = false; log.textContent = '';
      try { const r = await Store.appendBank(json, m => { log.textContent += m + '\n'; }); log.textContent += `เสร็จ: เพิ่ม ${r.added} stem, แทนที่ ${r.replaced}, ติดป้ายหัวข้อ ${r.patched} stem, ชุดใหม่ ${r.sets} ชุด\n`; toast('เพิ่มข้อสอบเรียบร้อย', 'ok'); }
      catch (e) { log.textContent += 'ผิดพลาด: ' + e.message + '\n'; }
    };
    document.getElementById('imb').onclick = async () => {
      const t = await pickFile(); if (!t) return;
      let json; try { json = JSON.parse(t); if (!Array.isArray(json.stems)) throw 0; } catch (e) { return toast('ไฟล์ไม่ถูกต้อง', 'bad'); }
      if (!await confirmBox('นำเข้าคลังข้อสอบ', `${json.stems.length} stem, ${Object.keys(json.images || {}).length} รูป, ${(json.sets || []).length} ชุด — แทนที่คลังเดิมทั้งหมด?`, 'นำเข้า', true)) return;
      const log = document.getElementById('ilog'); log.hidden = false; log.textContent = '';
      try { const r = await Store.importBank(json, m => { log.textContent += m + '\n'; log.scrollTop = 1e9; }); log.textContent += `เสร็จ: ${r.stems} stem, ${r.chunks} ส่วน, ${r.images} รูป\n`; toast('นำเข้าเรียบร้อย', 'ok'); }
      catch (e) { log.textContent += 'ผิดพลาด: ' + e.message + '\n'; }
    };
  }

  /* ---------------- router ---------------- */
  let loaded = false;
  function viewLoading(msg) { $app.innerHTML = header(Store.current()) + `<main class="center"><div class="card auth center-text"><div class="spinner"></div><p id="lmsg">${esc(msg || 'กำลังโหลด…')}</p></div></main>`; }
  async function onAuth(user) {
    loaded = false;
    if (!user) return route();
    if (user.status !== 'approved') return route();
    viewLoading('กำลังโหลดข้อมูล…');
    try { await Store.loadAll(m => { const el = document.getElementById('lmsg'); if (el) el.textContent = m; }); loaded = true; }
    catch (e) { console.error(e); $app.innerHTML = header(user) + `<main class="center"><div class="card auth"><h2>โหลดข้อมูลไม่ได้</h2><p class="err">${esc(e.message)}</p><button class="btn primary" onclick="location.reload()">ลองใหม่</button></div></main>`; bindHeader(); return; }
    route();
  }
  async function route() {
    stopTick(); closeModal(); if (window.__examCleanup) { window.__examCleanup(); window.__examCleanup = null; }
    const user = Store.current();
    const [, view, a1, a2] = (location.hash || '#/home').split('/');
    if (!user) return viewLogin();
    if (user.status !== 'approved') return viewWaiting(user);
    if (!loaded) return viewLoading();
    switch (view) {
      case 'prep': return viewPrep(user, a1);
      case 'exam': return viewExam(user, a1);
      case 'partdone': return viewPartDone(user, a1);
      case 'result': return viewResult(user, a1, a2);
      case 'admin': return viewAdmin(user, a1 || 'sets');
      case 'test': return viewHome(user);
      case 'review': return a1 === 'results' ? viewReviewResults(user) : a1 === 'marks' ? viewMarks(user) : viewReview(user);
      default: return viewStart(user);
    }
  }
  window.addEventListener('hashchange', route);
  if (!Store.configured()) {
    $app.innerHTML = header(null) + `<main class="center"><div class="card auth"><h2>ยังไม่ได้ตั้งค่า Firebase</h2><p>ใส่ค่า firebaseConfig ในไฟล์ <code>js/firebase-config.js</code> ตามคู่มือใน README</p></div></main>`;
  } else {
    let lastErr = 0;
    Store.onError(e => { if (Date.now() - lastErr > 4000) { lastErr = Date.now(); toast(e && e.code === 'permission-denied' ? 'ไม่มีสิทธิ์บันทึกข้อมูลนี้' : 'บันทึกขึ้นเซิร์ฟเวอร์ไม่สำเร็จ — ตรวจสอบอินเทอร์เน็ต', 'bad'); } });
    viewLoading('กำลังเชื่อมต่อ…');
    Store.init(onAuth);
  }
})();
