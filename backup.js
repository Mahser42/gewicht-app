// Gemeinsame Sicherung für Gewicht und Training.
// Beide Apps liegen auf derselben Domain und teilen sich den Gerätespeicher,
// darum kann jede App beide Datenbestände in eine Datei sichern und laden.
window.Fitness = (() => {
  const KG = 'gewicht.v1', KT = 'training.v1', KLAST = 'sicherung.last', KSNOOZE = 'sicherung.snooze';
  const DAY = 864e5, WEEK = 7 * DAY;
  const ISO = /^\d{4}-\d\d-\d\d$/;
  const read = k => { try { return JSON.parse(localStorage.getItem(k)) } catch (e) { return null } };
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) };
  const dms = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));

  // Ältestes Datum aller Einträge (ms) oder null, wenn es keine Daten gibt
  function oldest() {
    const g = read(KG), t = read(KT), d = [];
    for (const e of g?.entries || []) if (ISO.test(e?.date)) d.push(e.date);
    for (const w of t?.workouts || []) if (ISO.test(w?.date)) d.push(w.date);
    return d.length ? dms(d.sort()[0]) : null;
  }

  function mark() { localStorage.setItem(KLAST, String(Date.now())); localStorage.removeItem(KSNOOZE); refresh() }

  async function backup() {
    const name = 'fitness-sicherung-' + today() + '.json';
    const json = JSON.stringify({
      app: 'fitness-sicherung', version: 1, erstellt: new Date().toISOString(),
      gewicht: read(KG) || { entries: [], settings: {} },
      training: read(KT) || { workouts: [] }
    }, null, 1);
    const file = new File([json], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Fitness-Sicherung' });
        mark(); return 'Sicherung geteilt (Gewicht und Training).';
      }
    } catch (e) { if (e.name === 'AbortError') return null }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    mark(); return 'Sicherung „' + name + '“ heruntergeladen (Gewicht und Training).';
  }

  // Lädt eine Sicherung – auch die alten getrennten Dateien beider Apps.
  // Vorhandenes bleibt erhalten, Einträge aus der Datei kommen dazu.
  async function restore(file) {
    let d; try { d = JSON.parse(await file.text()) } catch (e) { d = null }
    if (!d || typeof d !== 'object') throw new Error('ungültig');
    let g = null, t = null;
    if (d.app === 'fitness-sicherung') { g = d.gewicht; t = d.training }
    else if (d.app === 'trainings-tagebuch' || Array.isArray(d.workouts)) t = d;
    else if (d.app === 'gewichtsverlauf' || Array.isArray(d.entries)) g = d;
    const out = { kg: 0, tr: 0 };
    if (g && Array.isArray(g.entries)) {
      const cur = read(KG) || { entries: [], settings: {} }, list = cur.entries || [];
      for (const e of g.entries) {
        if (!ISO.test(e?.date) || !(+e.kg > 0)) continue;
        const x = list.find(y => y.date === e.date);
        if (x) x.kg = +e.kg; else list.push({ id: e.date, date: e.date, kg: +e.kg });
        out.kg++;
      }
      write(KG, { entries: list, settings: { ...(cur.settings || {}), ...(g.settings || {}) } });
    }
    if (t && Array.isArray(t.workouts)) {
      const cur = read(KT) || { workouts: [], active: null }, list = cur.workouts || [];
      const have = new Set(list.map(w => w.id));
      for (const w of t.workouts) {
        if (!w?.id || !ISO.test(w.date) || !Array.isArray(w.ex)) continue;
        if (!have.has(w.id)) { list.push(w); have.add(w.id) }
        out.tr++;
      }
      const next = { ...cur, workouts: list };
      if (Array.isArray(t.plan) && t.plan.length) next.plan = t.plan;
      write(KT, next);
    }
    if (!out.kg && !out.tr) throw new Error('leer');
    refresh();
    const parts = [];
    if (out.kg) parts.push(out.kg + (out.kg === 1 ? ' Messung' : ' Messungen'));
    if (out.tr) parts.push(out.tr + (out.tr === 1 ? ' Training' : ' Trainings'));
    return 'Geladen: ' + parts.join(' und ') + '.';
  }

  // Tage seit der letzten Sicherung, wenn eine Erinnerung fällig ist, sonst null
  function due() {
    const now = Date.now(), last = +localStorage.getItem(KLAST) || 0, snooze = +localStorage.getItem(KSNOOZE) || 0;
    const ref = last || oldest();
    if (!ref || now - ref < WEEK || now < snooze) return null;
    return last ? Math.floor((now - last) / DAY) : -1;
  }

  // Hinweis oben in der App
  let box = null;
  function banner(parent) {
    if (!document.getElementById('fitness-css')) {
      const st = document.createElement('style'); st.id = 'fitness-css';
      st.textContent = '.remind{background:var(--card);border-left:4px solid var(--acc);border-radius:12px;padding:12px 14px;margin:0 0 20px}' +
        '.remind p{margin:0 0 4px}.remind .note{margin:0 0 10px}.remind .btns{margin:0}' +
        '.remind button.acc2{background:var(--acc);color:#141a33}';
      document.head.append(st);
    }
    box = document.createElement('div'); box.className = 'remind'; box.setAttribute('role', 'status'); box.hidden = true;
    parent.prepend(box); refresh();
  }
  function refresh() {
    if (!box) return;
    const n = due(); box.hidden = n === null; box.textContent = ''; if (n === null) return;
    const p = document.createElement('p'); const b = document.createElement('b');
    b.textContent = n < 0 ? 'Du hast noch keine Sicherung gemacht.' : 'Deine letzte Sicherung ist ' + n + ' Tage her.';
    p.append(b);
    const s = document.createElement('p'); s.className = 'note';
    s.textContent = 'Eine Datei sichert Gewicht und Training zusammen – speichere sie z. B. in Google Drive.';
    const bt = document.createElement('div'); bt.className = 'btns';
    const go = document.createElement('button'); go.type = 'button'; go.className = 'acc2'; go.textContent = 'Jetzt sichern';
    const later = document.createElement('button'); later.type = 'button'; later.className = 'ghost'; later.textContent = 'Morgen erinnern';
    go.addEventListener('click', () => backup().catch(() => {}));
    later.addEventListener('click', () => { localStorage.setItem(KSNOOZE, String(Date.now() + DAY)); refresh() });
    bt.append(go, later); box.append(p, s, bt);
  }

  return { backup, restore, banner, refresh };
})();
