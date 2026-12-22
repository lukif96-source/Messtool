// ══════════════════════════════════════════════════════════════════════════
//   MATERIALLISTE UND ABSCHLUSS (Baustellenansicht)
//   Ersetzt den Papierzettel "Materialliste Monteur / Checkliste": Was
//   verbaut wurde, Gruppen "Nicht benoetigt", weitere Positionen und die
//   Checkliste von der Rueckseite. Die Regeln stehen in material-logik.js.
//
//   Gespeichert wird im Projekt (config._material / config._abschluss), und
//   zwar gezielt nur diese beiden Eintraege. Jedes Handy schickt nur die
//   Stellen, die es selbst geaendert hat – so koennen zwei Monteure
//   gleichzeitig eintragen, und niemand ueberschreibt Messwerte.
//   Ohne Netz bleiben die Eingaben am Geraet und gehen spaeter raus.
//
//   Freigabe: Funktion "material" (Seitenleiste > Funktionen freigeben).
//   Solange sie "In Arbeit" ist, sehen das nur Admins.
//
//   Direktlink (fuer den QR-Code auf dem Baustellenblatt):
//     <Adresse des Messtools>?p=<Projekt-ID>&s=material   (oder s=abschluss)
// ══════════════════════════════════════════════════════════════════════════
const MAT_ART = { material: '_material', abschluss: '_abschluss' };
const MAT_WARTE_SPEICHER = 'pv_material_warte_v1';
const MAT_SYNC_TEXT = {
  ok: 'Gespeichert', wartet: 'Wird gespeichert …', laeuft: 'Wird gespeichert …',
  offline: 'Offline – geht raus, sobald Netz da ist', fehler: 'Noch nicht gespeichert – neuer Versuch läuft'
};
let matSeite = null;            // 'material' | 'abschluss' | null
let matPid = null;              // Projekt der offenen Seite
let matSuchtext = '';
let matHerkunft = null;         // 'matrix', wenn am PC aus der Matrix geoeffnet
const matAuf = new Set();       // aufgeklappte Gruppen
let matTimer = null;
let matSyncStand = 'ok';
let matFehlerGemeldet = false;
// Noch nicht gesendete Aenderungen: { projektId: { material: { pfade, wert, v }, abschluss: {…} } }
let matWarte = (() => { try { return JSON.parse(localStorage.getItem(MAT_WARTE_SPEICHER)) || {}; } catch(_){ return {}; } })();
const MAT_LINK = (() => {
  try { const q = new URLSearchParams(location.search); return { p: q.get('p'), s: q.get('s') }; }
  catch(_){ return {}; }
})();

function matSichtbar(){ return currentUserRole === 'admin' || funktionFrei('material'); }
function matDarf(){ return darf('material'); }
function matBuero(){ return currentUserRole === 'admin' || currentUserRole === 'planner'; }
function matName(){ return (typeof anzeigeName === 'function' && anzeigeName()) || (currentUser && currentUser.email) || ''; }
function matProjekt(){ const p = getCurrentProject(); return p && p.id === matPid ? p : null; }
function matDatum(iso){
  try { return new Date(iso).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' }); } catch(_){ return ''; }
}

// ── Schritte auf der Baustellen-Seite ───────────────────────────────────
function matSchritte(p){
  if(!matSichtbar()) return [];
  const m = matStand(p.material), a = abschlussStand(p.abschluss);
  const meins = matDarf();
  return [
    { id: 'material', name: 'Materialliste', status: m.status, info: m.info, meins, kann: true, wer: 'die Monteure', knopf: 'Material eintragen' },
    { id: 'abschluss', name: 'Abschluss-Checkliste', status: a.status, info: a.info, meins, kann: true, wer: 'die Monteure', knopf: 'Abschluss machen' }
  ];
}
function matZuruecksetzen(){ matSeite = null; matPid = null; matSuchtext = ''; matHerkunft = null; document.body.classList.remove('mat-offen'); }

// Am PC: Knoepfe neben "Pflichtfotos" ueber der Matrix – ein Klick, und die Liste ist offen
function matInfoKnoepfe(p){
  if(!p || !matSichtbar()) return '';
  const m = matStand(p.material), a = abschlussStand(p.abschluss);
  const mText = m.fertig ? 'fertig' : (m.eingetragen ? `${m.eingetragen} eingetragen` : 'offen');
  return `<button type="button" class="btn btn-ghost pf-knopf${m.fertig ? ' pf-komplett' : ''}" onclick="matVonMatrix('material')">${ICON.box} Materialliste · ${esc(mText)}</button>
    <button type="button" class="btn btn-ghost pf-knopf${a.fertig ? ' pf-komplett' : ''}" onclick="matVonMatrix('abschluss')">${ICON.checkCircle} Abschluss ${a.fertig ? '✓' : `${a.erledigt}/${a.gesamt}`}</button>`;
}
async function matVonMatrix(art){
  const p = getCurrentProject();
  if(!p || !MAT_ART[art]) return;
  bsProjektId = p.id;
  await matOeffnen(art, 'matrix');
}

async function matOeffnen(art, herkunft){
  const p = getCurrentProject();
  if(!p || !MAT_ART[art]) return;
  matSeite = art; matPid = p.id; matSuchtext = ''; matHerkunft = herkunft || null;
  matWarteAnwenden(p);
  if(!document.body.classList.contains('tab-baustelle')) switchMainTab('baustelle');
  else baustelleZeichnen();
  window.scrollTo(0, 0);
  await matFrischLaden(p.id);
  if(matSeite === art && matPid === p.id) matNeu();
  if(matWarte[p.id]) matHochladenBald(p.id, 0);
}
async function matSchliessen(){
  const pid = matPid, herkunft = matHerkunft;
  matZuruecksetzen();
  if(herkunft === 'matrix'){ switchMainTab('matrix'); if(typeof projektInfoZeigen === 'function') projektInfoZeigen(); }
  else baustelleZeichnen();
  window.scrollTo(0, 0);
  if(pid && matWarte[pid]){ clearTimeout(matTimer); await matHochladen(pid); bsAktualisieren(); }
}
// Seite neu zeichnen – aber nicht, waehrend jemand gerade tippt
function matNeu(erzwingen){
  if(!matSeite) return;
  const a = document.activeElement;
  if(!erzwingen && a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') && a.closest && a.closest('#baustelle-view')) return;
  const y = window.scrollY;
  baustelleZeichnen();
  window.scrollTo(0, y);
}
function matSeiteHtml(p){
  const offen = !!(matSeite && p && matPid === p.id);
  document.body.classList.toggle('mat-offen', offen);
  if(!offen) return '';
  return matSeite === 'abschluss' ? matAbschlussHtml(p) : matMaterialHtml(p);
}

// ── Speichern ─────────────────────────────────────────────────────────────
function matWarteSichern(){ try { localStorage.setItem(MAT_WARTE_SPEICHER, JSON.stringify(matWarte)); } catch(_){} }
function matGeaendert(p, art, pfad){
  const w = matWarte[p.id] = matWarte[p.id] || {};
  const e = w[art] = w[art] || { pfade: [], v: 0 };
  const s = matPfad(pfad).join('.');
  if(!e.pfade.includes(s)) e.pfade.push(s);
  e.v = (e.v || 0) + 1;
  e.wert = p[art] || {};
  matWarteSichern();
  matSyncZeigen('wartet');
  matHochladenBald(p.id);
}
// Nach einem Neustart: noch nicht gesendete Eingaben von diesem Geraet wieder einspielen
function matWarteAnwenden(p){
  const w = matWarte[p.id];
  if(!w) return;
  Object.keys(MAT_ART).forEach(art => { const e = w[art]; if(e && e.pfade && e.pfade.length) p[art] = matMischen(p[art], e.wert, e.pfade); });
}
function matHochladenBald(pid, ms = 2500){ clearTimeout(matTimer); matTimer = setTimeout(() => matHochladen(pid), ms); }
function matAllesSenden(){ clearTimeout(matTimer); Object.keys(matWarte).forEach(pid => matHochladen(pid)); }

async function matHochladen(pid){
  const w = matWarte[pid];
  if(!w) return true;
  if(!Object.keys(MAT_ART).some(art => w[art] && w[art].pfade && w[art].pfade.length)){
    delete matWarte[pid]; matWarteSichern(); return true;
  }
  if(!supabaseClient || !currentUser){ matSyncZeigen('offline'); return false; }
  matSyncZeigen('laeuft');
  try {
    const { data: zeile, error: e1 } = await supabaseClient.from('pv_projects').select('config').eq('id', pid).single();
    if(e1) throw e1;
    const cfg = { ...((zeile && zeile.config) || {}) };
    const jetzt = new Date().toISOString(), wer = matName();
    const gesendet = {};
    Object.keys(MAT_ART).forEach(art => {
      const e = w[art];
      if(!e || !e.pfade || !e.pfade.length) return;
      const neu = matMischen(cfg[MAT_ART[art]], e.wert, e.pfade);
      neu.am = jetzt; neu.von = wer;
      cfg[MAT_ART[art]] = neu;
      gesendet[art] = { neu, v: e.v };
    });
    const { data, error } = await supabaseClient.from('pv_projects').update({ config: cfg }).eq('id', pid).select('id');
    if(error) throw error;
    if(!data || !data.length) throw new Error('Keine Berechtigung für dieses Projekt');
    const p = PROJECTS[pid];
    Object.keys(gesendet).forEach(art => {
      const e = w[art];
      // Waehrend des Sendens weiter getippt? Dann bleibt das offen und geht gleich hinterher.
      if(e && e.v !== gesendet[art].v){ if(p){ p[art] = matMischen(gesendet[art].neu, p[art], e.pfade); e.wert = p[art]; } }
      else { delete w[art]; if(p) p[art] = gesendet[art].neu; }
    });
    if(!Object.keys(w).length) delete matWarte[pid];
    matWarteSichern();
    matFehlerGemeldet = false;
    if(matWarte[pid]) matHochladenBald(pid, 300);
    else matSyncZeigen('ok');
    if(matPid === pid) matNeu();
    return true;
  } catch(e){
    matWarteSichern();
    const offline = navigator.onLine === false || /fetch|network|Failed/i.test(String(e && e.message || e));
    matSyncZeigen(offline ? 'offline' : 'fehler');
    if(!offline && !matFehlerGemeldet){ matFehlerGemeldet = true; toastError('Materialliste noch nicht gespeichert', e); }
    if(!offline) matHochladenBald(pid, 20000);
    return false;
  }
}

// Vor dem normalen Speichern (Messwerte, Projektdaten): Material und Abschluss
// aus der Datenbank nehmen, damit ein Geraet mit altem Stand sie nicht ueberschreibt.
async function matVorSpeichern(pid, proj){
  if(!supabaseClient || !proj || !matSichtbar()) return;
  try {
    const { data, error } = await supabaseClient.from('pv_projects')
      .select('material:config->_material, abschluss:config->_abschluss').eq('id', pid).maybeSingle();
    if(error || !data) return;
    const w = matWarte[pid] || {};
    Object.keys(MAT_ART).forEach(art => {
      const e = w[art];
      proj[art] = e && e.pfade && e.pfade.length ? matMischen(data[art], proj[art], e.pfade) : (data[art] || null);
    });
  } catch(_){}
}
// Beim Oeffnen den neuesten Stand holen (ein Kollege hat vielleicht schon eingetragen)
async function matFrischLaden(pid){
  if(!supabaseClient || !currentUser) return;
  try {
    const { data, error } = await supabaseClient.from('pv_projects')
      .select('material:config->_material, abschluss:config->_abschluss').eq('id', pid).maybeSingle();
    if(error || !data) return;
    const p = PROJECTS[pid];
    if(!p) return;
    const w = matWarte[pid] || {};
    Object.keys(MAT_ART).forEach(art => {
      const e = w[art];
      p[art] = e && e.pfade && e.pfade.length ? matMischen(data[art], p[art], e.pfade) : (data[art] || null);
    });
  } catch(_){}
}
function matSyncHtml(){ return `<span id="mat-sync" class="mat-sync ${matSyncStand}" role="status">${esc(MAT_SYNC_TEXT[matSyncStand] || '')}</span>`; }
function matSyncZeigen(stand){
  matSyncStand = stand;
  const el = document.getElementById('mat-sync');
  if(el){ el.className = 'mat-sync ' + stand; el.textContent = MAT_SYNC_TEXT[stand] || ''; }
}
window.addEventListener('online', () => matAllesSenden());
document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden') matAllesSenden(); });

// ── Materialliste ─────────────────────────────────────────────────────────
function matStandText(st){
  return [`${st.eingetragen} eingetragen`, st.nicht ? `${st.nicht} nicht benötigt` : '', st.offen.length ? `${st.offen.length} offen` : '']
    .filter(Boolean).join(' · ');
}
function matKopfHtml(p, titel, unter){
  const adr = [(p.stamm || {}).kunde, typeof stammAdresse === 'function' ? stammAdresse(p.stamm || {}) : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="bs-zurueck" onclick="matSchliessen()">${ICON.chevL} ${matHerkunft === 'matrix' ? 'Zurück zur Matrix' : 'Zurück zur Baustelle'}</button>
    <div class="bs-kopf"><h1>${esc(titel)}</h1><p>${esc((unter ? [unter, p.name] : [p.name, adr]).filter(Boolean).join(' · '))}</p></div>`;
}
function matMaterialHtml(p){
  const m = p.material || {};
  const st = matStand(m);
  const bearbeiten = matDarf();
  return `<div class="bs-seite mat-seite">
    ${matKopfHtml(p, 'Materialliste', '')}
    ${st.fertig ? `<div class="mat-fertig">${ICON.check} Fertig gemeldet${m.fertig.von ? ' von ' + esc(m.fertig.von) : ''} · ${esc(matDatum(m.fertig.am))}</div>` : ''}
    <p class="mat-hilfe">${bearbeiten
      ? 'Trag ein, was verbaut wurde. Was es auf dieser Baustelle nicht gibt, stellst du auf „Nicht benötigt“.'
      : 'Nur zum Ansehen – Eintragen ist für dich nicht freigegeben.'}</p>
    <div class="mat-leiste"><span id="mat-stand">${esc(matStandText(st))}</span>${matSyncHtml()}</div>
    <input type="search" id="mat-suche" class="sp-inp mat-suche" placeholder="Position suchen, z. B. Endklemme" value="${esc(matSuchtext)}"
      oninput="matSuchen(this.value)" autocomplete="off" enterkeyhint="search" aria-label="Position suchen">
    <div id="mat-liste">${matListeHtml(p)}</div>
    ${bearbeiten ? `<div class="mat-weiter"><button type="button" class="btn btn-primary bs-gross" onclick="matFertig()">${st.fertig ? 'Änderungen fertig' : 'Materialliste fertig'} ${ICON.check}</button></div>` : ''}
    ${matBueroHtml()}
  </div>`;
}
function matListeHtml(p){
  const m = p.material || {}, bearbeiten = matDarf();
  const t = matSuchtext.trim().toLowerCase();
  if(t){
    const treffer = MAT_GRUPPEN.flatMap(gr => gr.p.filter(pos => (pos.t + ' ' + gr.t).toLowerCase().includes(t)));
    if(!treffer.length) return `<div class="bs-status">Nichts gefunden. Unten bei „Weitere Positionen“ kannst du es selbst eintragen.</div>${matFreiHtml(m, bearbeiten)}`;
    return `<section class="mat-gruppe auf"><div class="mat-zeilen">${treffer.map(pos => matZeileHtml(m, pos, bearbeiten, true)).join('')}</div></section>`;
  }
  return MAT_GRUPPEN.map(gr => matGruppeHtml(m, gr, bearbeiten)).join('') + matFreiHtml(m, bearbeiten);
}
function matGruppeInfo(m, gr){
  if(m.nicht && m.nicht[gr.k]) return { text: 'nicht benötigt', hat: false };
  const n = matGruppeAnzahl(m, gr);
  return { text: n ? `${n} von ${gr.p.length} eingetragen` : `${gr.p.length} Positionen`, hat: !!n };
}
function matGruppeHtml(m, gr, bearbeiten){
  const nicht = !!(m.nicht && m.nicht[gr.k]);
  const auf = matAuf.has(gr.k) && !nicht;
  const info = matGruppeInfo(m, gr);
  return `<section class="mat-gruppe${auf ? ' auf' : ''}${nicht ? ' nicht' : ''}" id="matg-${gr.k}">
    <div class="mat-kopf">
      <button type="button" class="mat-kopf-knopf" onclick="matAufZu('${gr.k}')" aria-expanded="${auf}"${nicht ? ' disabled' : ''}>
        <span class="mat-titel">${esc(gr.t)}</span><span class="mat-info${info.hat ? ' hat' : ''}" id="matg-${gr.k}-info">${esc(info.text)}</span></button>
      ${bearbeiten ? `<button type="button" class="mat-nicht-knopf${nicht ? ' an' : ''}" onclick="matNicht('${gr.k}')" aria-pressed="${nicht}">${nicht ? 'Doch benötigt' : 'Nicht benötigt'}</button>` : ''}
    </div>
    ${auf ? `<div class="mat-zeilen">${gr.p.map(pos => matZeileHtml(m, pos, bearbeiten)).join('')}</div>` : ''}
  </section>`;
}
// Kleine Zeile unter dem Namen: Gruppe (bei der Suche), geplant, bei Modulen die kWp
function matUnterText(m, pos, mitGruppe){
  const plan = matZahl(m.plan && m.plan[pos.k]);
  const kwp = pos.modul ? matKwp(m.werte && m.werte[pos.k], m.wp && m.wp[pos.k]) : null;
  return [mitGruppe ? (matGruppe(pos.g) || {}).t : '', plan !== null ? `geplant ${matZahlText(plan)} ${pos.e}` : '',
    kwp ? `= ${matKwpText(kwp)} kWp` : ''].filter(Boolean).join(' · ');
}
function matNotizKnopf(notiz, bearbeiten, klick, titel){
  if(!bearbeiten) return notiz ? `<span class="mat-notiz-knopf hat">${ICON.pencil}<span>${esc(notiz)}</span></span>` : '';
  return `<button type="button" class="mat-notiz-knopf${notiz ? ' hat' : ''}" onclick="${klick}" aria-label="Kommentar zu ${esc(titel)}">
    ${ICON.pencil}<span>${notiz ? esc(notiz) : 'Kommentar'}</span></button>`;
}
function matZeileHtml(m, pos, bearbeiten, mitGruppe){
  const unter = matUnterText(m, pos, mitGruppe);
  const notiz = String((m.notiz && m.notiz[pos.k]) || '');
  const name = `<div class="mat-name"><label for="mat-in-${pos.k}">${esc(pos.t)}</label>
    <small id="mat-unter-${pos.k}">${esc(unter)}</small>${matNotizKnopf(notiz, bearbeiten, `matNotiz('${pos.k}')`, pos.t)}</div>`;
  const dis = bearbeiten ? '' : ' disabled';
  if(pos.e === 'text'){
    const t = (m.texte && m.texte[pos.k]) || '';
    return `<div class="mat-zeile text">${name}
      <input type="text" id="mat-in-${pos.k}" class="mat-in text${t ? ' voll' : ''}" value="${esc(t)}" placeholder="Typ und Anzahl" maxlength="200"
        autocomplete="off" enterkeyhint="done" onchange="matWert('${pos.k}', this.value)"${dis}></div>`;
  }
  const w = matZahl(m.werte && m.werte[pos.k]);
  let modul = '';
  if(pos.modul){
    const wp = matZahl(m.wp && m.wp[pos.k]);
    const fb = typeof (m.fullblack || {})[pos.k] === 'boolean' ? m.fullblack[pos.k] : null;
    modul = `<div class="mat-modul">
      <label class="mat-wp"><input id="mat-wp-${pos.k}" class="mat-in${wp ? ' voll' : ''}" inputmode="numeric" autocomplete="off" enterkeyhint="done" placeholder="460"
        value="${wp ? esc(matZahlText(wp)) : ''}" aria-label="${esc(pos.t)}: Leistung je Modul in Wp" onfocus="this.select()"
        onchange="matWp('${pos.k}', this.value)" onkeydown="if(event.key === 'Enter') this.blur()"${dis}><span>Wp</span></label>
      <div class="mat-fb" role="group" aria-label="${esc(pos.t)}: Fullblack"><span>Fullblack</span>
        <button type="button" class="${fb === true ? 'an' : ''}" aria-pressed="${fb === true}" onclick="matFullblack('${pos.k}', true)"${dis}>Ja</button>
        <button type="button" class="${fb === false ? 'an' : ''}" aria-pressed="${fb === false}" onclick="matFullblack('${pos.k}', false)"${dis}>Nein</button></div>
    </div>`;
  }
  return `<div class="mat-zeile${pos.modul ? ' modul' : ''}">${name}
    <div class="mat-menge">
      ${bearbeiten ? `<button type="button" class="mat-pm" onclick="matSchritt('${pos.k}', -1)" aria-label="${esc(pos.t)}: 1 weniger">−</button>` : ''}
      <input id="mat-in-${pos.k}" class="mat-in${w ? ' voll' : ''}" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="0"
        value="${w ? esc(matZahlText(w)) : ''}" onfocus="this.select()" onchange="matWert('${pos.k}', this.value)"
        onkeydown="if(event.key === 'Enter') this.blur()"${dis}>
      ${bearbeiten ? `<button type="button" class="mat-pm plus" onclick="matSchritt('${pos.k}', 1)" aria-label="${esc(pos.t)}: 1 mehr">+</button>` : ''}
      <span class="mat-einheit">${esc(pos.e)}</span>
    </div>${modul}</div>`;
}
function matFreiHtml(m, bearbeiten){
  const liste = matFreiListe(m);
  if(!liste.length && !bearbeiten) return '';
  const dis = bearbeiten ? '' : ' disabled';
  return `<section class="mat-gruppe auf mat-frei" id="matg-_frei">
    <div class="mat-kopf"><div class="mat-kopf-knopf statisch"><span class="mat-titel">Weitere Positionen</span>
      <span class="mat-info">Was nicht auf der Liste steht</span></div></div>
    <div class="mat-zeilen">
      ${liste.map(f => `<div class="mat-zeile frei">
        <input type="text" id="mat-frei-${f.id}" class="mat-in text${f.name ? ' voll' : ''}" value="${esc(f.name)}" placeholder="Bezeichnung" maxlength="120"
          aria-label="Bezeichnung" autocomplete="off" onchange="matFrei('${f.id}', 'name', this.value)"${dis}>
        ${matNotizKnopf(f.notiz, bearbeiten, `matFreiNotiz('${f.id}')`, f.name || 'weitere Position')}
        <div class="mat-menge">
          <input class="mat-in${f.menge ? ' voll' : ''}" inputmode="decimal" placeholder="0" aria-label="Menge" autocomplete="off"
            value="${f.menge ? esc(matZahlText(f.menge)) : ''}" onfocus="this.select()" onchange="matFrei('${f.id}', 'menge', this.value)"${dis}>
          <select class="mat-einheit-wahl" aria-label="Einheit" onchange="matFrei('${f.id}', 'einheit', this.value)"${dis}>
            ${MAT_EINHEITEN.map(e => `<option${e === f.einheit ? ' selected' : ''}>${e}</option>`).join('')}</select>
          ${bearbeiten ? `<button type="button" class="mat-pm weg" onclick="matFreiWeg('${f.id}')" aria-label="Position entfernen">${ICON.x}</button>` : ''}
        </div></div>`).join('')}
      ${bearbeiten ? `<button type="button" class="mat-neu" onclick="matFreiNeu()">${ICON.plus} Position hinzufügen</button>` : ''}
    </div></section>`;
}

function matSuchen(q){
  matSuchtext = String(q || '');
  const p = matProjekt(), el = document.getElementById('mat-liste');
  if(p && el) el.innerHTML = matListeHtml(p);
}
function matGruppeNeu(p, gk){
  const sec = document.getElementById('matg-' + gk), gr = matGruppe(gk);
  if(sec && gr && !matSuchtext.trim()) sec.outerHTML = matGruppeHtml(p.material || {}, gr, matDarf());
  else matNeu(true);
  matZaehlerZeigen(p);
}
function matZaehlerZeigen(p, gk){
  const m = p.material || {};
  const gr = gk && matGruppe(gk), info = gk && document.getElementById(`matg-${gk}-info`);
  if(gr && info){ const i = matGruppeInfo(m, gr); info.textContent = i.text; info.classList.toggle('hat', i.hat); }
  const st = document.getElementById('mat-stand');
  if(st) st.textContent = matStandText(matStand(m));
}
function matAufZu(gk){
  const p = matProjekt();
  if(!p) return;
  if(matAuf.has(gk)) matAuf.delete(gk); else matAuf.add(gk);
  matGruppeNeu(p, gk);
}

// Menge oder Text einer Position
function matWert(k, roh){
  const p = matProjekt(), pos = MAT_POS[k];
  if(!p || !pos || !matDarf()) return;
  const m = p.material = p.material || {};
  const inp = document.getElementById('mat-in-' + k);
  if(pos.e === 'text'){
    const t = String(roh ?? '').trim().slice(0, 200);
    m.texte = m.texte || {};
    if(t) m.texte[k] = t; else delete m.texte[k];
    if(inp) inp.classList.toggle('voll', !!t);
    matGeaendert(p, 'material', ['texte', k]);
  } else {
    const n = matZahl(roh);
    if(String(roh ?? '').trim() !== '' && n === null){
      toast('Bitte nur eine Zahl eintragen, z. B. 12 oder 12,5');
      const alt = matZahl(m.werte && m.werte[k]);
      if(inp) inp.value = alt ? matZahlText(alt) : '';
      return;
    }
    m.werte = m.werte || {};
    if(n) m.werte[k] = n; else delete m.werte[k];
    if(inp){ inp.value = n ? matZahlText(n) : ''; inp.classList.toggle('voll', !!n); }
    matGeaendert(p, 'material', ['werte', k]);
  }
  matUnterZeigen(m, pos);
  // Etwas eingetragen? Dann ist die Gruppe nicht mehr "nicht benoetigt".
  if(m.nicht && m.nicht[pos.g] && matHatWert(m, pos)){
    delete m.nicht[pos.g];
    matGeaendert(p, 'material', ['nicht', pos.g]);
    matAuf.add(pos.g);
    matGruppeNeu(p, pos.g);
    return;
  }
  matZaehlerZeigen(p, pos.g);
}
function matSchritt(k, d){
  const p = matProjekt();
  if(!p) return;
  const alt = matZahl(p.material && p.material.werte && p.material.werte[k]) || 0;
  matWert(k, Math.max(0, Math.round((alt + d) * 100) / 100));
}
function matUnterZeigen(m, pos){
  const el = document.getElementById('mat-unter-' + pos.k);
  if(el) el.textContent = matUnterText(m, pos, !!matSuchtext.trim());
}
// Kommentar zu einer Position (Restmenge, Lagerort, warum mehr als geplant …)
async function matNotiz(k){
  const p = matProjekt(), pos = MAT_POS[k];
  if(!p || !pos || !matDarf()) return;
  const m = p.material = p.material || {};
  const alt = String((m.notiz && m.notiz[k]) || '');
  const neu = await appEingabe(`Kommentar: ${pos.t}\n\nZ. B. Rest zurück ins Lager, fehlt noch, anderer Typ verbaut.`, alt, { ok: 'Speichern' });
  if(neu === null || neu === undefined) return;
  const t = String(neu).trim().slice(0, 300);
  if(t === alt) return;
  m.notiz = m.notiz || {};
  if(t) m.notiz[k] = t; else delete m.notiz[k];
  matGeaendert(p, 'material', ['notiz', k]);
  matGruppeNeu(p, pos.g);
}
async function matFreiNotiz(id){
  const p = matProjekt();
  if(!p || !matDarf() || !p.material || !p.material.frei || !p.material.frei[id]) return;
  const f = p.material.frei[id];
  const neu = await appEingabe(`Kommentar: ${f.name || 'weitere Position'}`, String(f.notiz || ''), { ok: 'Speichern' });
  if(neu === null || neu === undefined) return;
  f.notiz = String(neu).trim().slice(0, 300);
  if(!f.notiz) delete f.notiz;
  matGeaendert(p, 'material', ['frei', id]);
  matNeu(true);
}
// Module: Leistung je Modul in Wp
function matWp(k, roh){
  const p = matProjekt(), pos = MAT_POS[k];
  if(!p || !pos || !pos.modul || !matDarf()) return;
  const m = p.material = p.material || {};
  const inp = document.getElementById('mat-wp-' + k);
  const n = matZahl(roh);
  if(String(roh ?? '').trim() !== '' && (n === null || n < 50 || n > 1500)){
    toast('Bitte die Leistung je Modul in Wp eintragen, z. B. 460');
    const alt = matZahl(m.wp && m.wp[k]);
    if(inp) inp.value = alt ? matZahlText(alt) : '';
    return;
  }
  m.wp = m.wp || {};
  if(n) m.wp[k] = n; else delete m.wp[k];
  if(inp){ inp.value = n ? matZahlText(n) : ''; inp.classList.toggle('voll', !!n); }
  matGeaendert(p, 'material', ['wp', k]);
  matUnterZeigen(m, pos);
  matZaehlerZeigen(p, pos.g);
}
// Module: Fullblack ja/nein – nochmal tippen nimmt die Wahl zurueck
function matFullblack(k, v){
  const p = matProjekt(), pos = MAT_POS[k];
  if(!p || !pos || !pos.modul || !matDarf()) return;
  const m = p.material = p.material || {};
  m.fullblack = m.fullblack || {};
  if(m.fullblack[k] === v) delete m.fullblack[k]; else m.fullblack[k] = !!v;
  matGeaendert(p, 'material', ['fullblack', k]);
  document.querySelectorAll(`#mat-liste .mat-fb[aria-label^="${pos.t}"] button`).forEach((b, i) => {
    const an = m.fullblack[k] === (i === 0);
    b.classList.toggle('an', an); b.setAttribute('aria-pressed', String(an));
  });
  matZaehlerZeigen(p, pos.g);
}
async function matNicht(gk){
  const p = matProjekt(), gr = matGruppe(gk);
  if(!p || !gr || !matDarf()) return;
  const m = p.material = p.material || {};
  m.nicht = m.nicht || {};
  if(m.nicht[gk]){
    delete m.nicht[gk];
    matAuf.add(gk);
  } else {
    const voll = gr.p.filter(pos => matHatEtwas(m, pos));
    if(voll.length && !await appDialog({ titel: `„${gr.t}“ ist schon ausgefüllt`, gefahr: true, ok: 'Ja, nicht benötigt', abbrechen: 'Abbrechen',
      text: `${voll.length === 1 ? '1 Position ist' : `${voll.length} Positionen sind`} eingetragen. Trotzdem auf „Nicht benötigt“ stellen? Die Einträge werden gelöscht.` })) return;
    voll.forEach(pos => ['werte', 'texte', 'notiz', 'wp', 'fullblack'].forEach(teil => {
      if(m[teil] && pos.k in m[teil]){ delete m[teil][pos.k]; matGeaendert(p, 'material', [teil, pos.k]); }
    }));
    m.nicht[gk] = true;
    matAuf.delete(gk);
  }
  matGeaendert(p, 'material', ['nicht', gk]);
  matGruppeNeu(p, gk);
}
function matFreiNeu(){
  const p = matProjekt();
  if(!p || !matDarf()) return;
  const m = p.material = p.material || {};
  m.frei = m.frei || {};
  const id = 'f' + Date.now().toString(36);
  m.frei[id] = { name: '', menge: null, einheit: 'Stk' };
  matGeaendert(p, 'material', ['frei', id]);
  matNeu(true);
  const el = document.getElementById('mat-frei-' + id);
  if(el) el.focus();
}
function matFrei(id, feld, wert){
  const p = matProjekt();
  if(!p || !matDarf() || !p.material || !p.material.frei || !p.material.frei[id]) return;
  const f = p.material.frei[id];
  if(feld === 'menge'){
    const n = matZahl(wert);
    if(String(wert ?? '').trim() !== '' && n === null){ toast('Bitte nur eine Zahl eintragen, z. B. 12 oder 12,5'); matNeu(true); return; }
    f.menge = n;
  } else if(feld === 'einheit') f.einheit = MAT_EINHEITEN.includes(wert) ? wert : 'Stk';
  else f.name = String(wert ?? '').trim().slice(0, 120);
  matGeaendert(p, 'material', ['frei', id]);
  matZaehlerZeigen(p);
}
function matFreiWeg(id){
  const p = matProjekt();
  if(!p || !matDarf() || !p.material || !p.material.frei) return;
  delete p.material.frei[id];
  matGeaendert(p, 'material', ['frei', id]);
  matNeu(true);
}
async function matFertig(){
  const p = matProjekt();
  if(!p || !matDarf()) return;
  const m = p.material = p.material || {};
  const st = matStand(m);
  if(st.offen.length){
    const namen = st.offen.map(k => '• ' + matGruppe(k).t).join('\n');
    if(!await appDialog({ titel: st.offen.length === 1 ? '1 Gruppe ohne Eintrag' : `${st.offen.length} Gruppen ohne Eintrag`, ok: 'Ja, fertig melden', abbrechen: 'Zurück',
      text: `${namen}\n\nDiese auf „Nicht benötigt“ stellen und die Materialliste fertig melden?` })) return;
    m.nicht = m.nicht || {};
    st.offen.forEach(gk => { m.nicht[gk] = true; matGeaendert(p, 'material', ['nicht', gk]); });
  }
  m.fertig = { von: matName(), am: new Date().toISOString() };
  matGeaendert(p, 'material', ['fertig']);
  clearTimeout(matTimer);
  const ok = await matHochladen(p.id);
  toast(ok ? 'Materialliste fertig gemeldet – danke!' : 'Fertig gemeldet – geht raus, sobald Netz da ist');
  await matSchliessen();
}

// ── Abschluss-Checkliste ─────────────────────────────────────────────────
function matAbschlussHtml(p){
  const a = p.abschluss || {};
  const st = abschlussStand(a);
  const bearbeiten = matDarf();
  const dis = bearbeiten ? '' : ' disabled';
  return `<div class="bs-seite mat-seite">
    ${matKopfHtml(p, 'Abschluss', 'Vor dem Verlassen der Baustelle')}
    ${st.fertig ? `<div class="mat-fertig">${ICON.check} Gemeldet${a.fertig.von ? ' von ' + esc(a.fertig.von) : ''} · ${esc(matDatum(a.fertig.am))}</div>` : ''}
    <div class="mat-leiste"><span id="mab-stand">${st.erledigt} von ${st.gesamt} erledigt</span>${matSyncHtml()}</div>
    <div class="mat-gruppe auf"><div class="mab-liste" role="group" aria-label="Checkliste">
      ${MAT_ABSCHLUSS.map(x => { const an = !!(a.punkte && a.punkte[x.k]);
        return `<button type="button" class="mab-punkt${an ? ' an' : ''}" role="checkbox" aria-checked="${an}" onclick="matPunkt('${x.k}')"${dis}>
          <span class="mab-haken" aria-hidden="true">${an ? ICON.check : ''}</span><span>${esc(x.t)}</span></button>`; }).join('')}
    </div></div>
    <h2 class="mab-frage">Wie geplant ausgeführt?</h2>
    <div class="mab-wahl">
      <button type="button" class="${st.geplant === true ? 'an' : ''}" aria-pressed="${st.geplant === true}" onclick="matGeplant(true)"${dis}>Ja, wie geplant</button>
      <button type="button" class="${st.geplant === false ? 'an' : ''}" aria-pressed="${st.geplant === false}" onclick="matGeplant(false)"${dis}>Nein, Abweichung</button>
    </div>
    <label class="mab-text" for="mab-abweichung">${st.geplant === false ? 'Was war anders?' : 'Anmerkungen fürs Büro (freiwillig)'}</label>
    <textarea id="mab-abweichung" class="sp-inp mab-feld" rows="4" maxlength="2000" placeholder="z. B. Trasse 6 m länger, 2 Module versetzt, Material fehlt …"
      oninput="matAbweichung(this.value)"${dis}>${esc(a.abweichung || '')}</textarea>
    ${bearbeiten ? `<div class="mat-weiter"><button type="button" id="mab-melden" class="btn btn-primary bs-gross${st.bereit ? '' : ' mab-gesperrt'}"
      onclick="matAbschlussMelden()" aria-disabled="${!st.bereit}">${esc(st.bereit ? (st.fertig ? 'Änderungen melden' : 'Abschluss melden') : st.fehlt)}</button></div>` : ''}
  </div>`;
}
function matAbschlussObjekt(){
  const p = matProjekt();
  if(!p || !matDarf()) return null;
  p.abschluss = p.abschluss || {};
  return p;
}
function matPunkt(k){
  const p = matAbschlussObjekt();
  if(!p) return;
  const a = p.abschluss;
  a.punkte = a.punkte || {};
  if(a.punkte[k]) delete a.punkte[k]; else a.punkte[k] = true;
  matGeaendert(p, 'abschluss', ['punkte', k]);
  matNeu(true);
}
function matGeplant(v){
  const p = matAbschlussObjekt();
  if(!p) return;
  p.abschluss.wie_geplant = !!v;
  matGeaendert(p, 'abschluss', ['wie_geplant']);
  matNeu(true);
  if(!v){ const t = document.getElementById('mab-abweichung'); if(t) t.focus(); }
}
function matAbweichung(text){
  const p = matAbschlussObjekt();
  if(!p) return;
  p.abschluss.abweichung = String(text || '').slice(0, 2000);
  matGeaendert(p, 'abschluss', ['abweichung']);
  const st = abschlussStand(p.abschluss), knopf = document.getElementById('mab-melden');
  if(knopf){
    knopf.textContent = st.bereit ? (st.fertig ? 'Änderungen melden' : 'Abschluss melden') : st.fehlt;
    knopf.setAttribute('aria-disabled', String(!st.bereit));
    knopf.classList.toggle('mab-gesperrt', !st.bereit);
  }
}
async function matAbschlussMelden(){
  const p = matAbschlussObjekt();
  if(!p) return;
  const st = abschlussStand(p.abschluss);
  if(!st.bereit) return toast(st.fehlt);
  p.abschluss.fertig = { von: matName(), am: new Date().toISOString() };
  matGeaendert(p, 'abschluss', ['fertig']);
  clearTimeout(matTimer);
  const ok = await matHochladen(p.id);
  toast(ok ? 'Abschluss gemeldet – danke!' : 'Gemeldet – geht raus, sobald Netz da ist');
  await matSchliessen();
}

// ── Buero: Excel, Auswertung, Link fuer den QR-Code ────────────────────────
function matBueroHtml(){
  if(!matBuero()) return '';
  return `<div class="bs-mehr">
    <button type="button" class="btn btn-ghost" onclick="matExcel()">Als Excel herunterladen</button>
    <button type="button" class="btn btn-ghost" onclick="matLinkKopieren()">Link für den QR-Code kopieren</button></div>`;
}
// Auf "Meine Baustellen": Auswertung ueber alle Baustellen
function matListeExtra(){
  if(!matBuero() || !matSichtbar()) return '';
  return `<div class="bs-mehr"><button type="button" class="btn btn-ghost" onclick="matAuswertung()">Materialauswertung aller Baustellen (Excel)</button></div>`;
}
function matDateiname(t){ return String(t || '').replace(/[^\wäöüÄÖÜß.-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'Projekt'; }
function matXlsx(){
  if(typeof XLSX === 'undefined'){ toast('Excel-Export gerade nicht verfügbar – bitte mit Internet neu laden'); return null; }
  return XLSX;
}
function matExcel(){
  const X = matXlsx(), p = matProjekt() || getCurrentProject();
  if(!X || !p) return;
  const m = p.material || {}, a = p.abschluss || {};
  const zeilen = [['Baustelle', p.name || ''], ['Kunde', (p.stamm || {}).kunde || ''],
    ['Materialliste', m.fertig ? `fertig gemeldet von ${m.fertig.von || ''}, ${matDatum(m.fertig.am)}` : 'noch nicht fertig gemeldet'], [],
    ['Gruppe', 'Position', 'Menge', 'Einheit', 'Geplant', 'Wp', 'Fullblack', 'kWp', 'Kommentar']];
  const jaNein = v => v === true ? 'ja' : (v === false ? 'nein' : '');
  MAT_GRUPPEN.forEach(gr => {
    if(m.nicht && m.nicht[gr.k]){ zeilen.push([gr.t, 'nicht benötigt']); return; }
    gr.p.forEach(pos => {
      const notiz = (m.notiz && m.notiz[pos.k]) || '';
      if(pos.e === 'text'){ const t = m.texte && m.texte[pos.k]; if(t || notiz) zeilen.push([gr.t, pos.t, t || '', '', '', '', '', '', notiz]); return; }
      const w = matZahl(m.werte && m.werte[pos.k]), pl = matZahl(m.plan && m.plan[pos.k]);
      const wp = pos.modul ? matZahl(m.wp && m.wp[pos.k]) : null, fb = pos.modul ? (m.fullblack || {})[pos.k] : null;
      if(w || pl !== null || notiz || wp || typeof fb === 'boolean')
        zeilen.push([gr.t, pos.t, w || 0, pos.e, pl === null ? '' : pl, wp || '', jaNein(fb), pos.modul ? (matKwp(w, wp) ?? '') : '', notiz]);
    });
  });
  matFreiListe(m).forEach(f => { if(f.name) zeilen.push(['Weitere Positionen', f.name, f.menge || 0, f.einheit, '', '', '', '', f.notiz]); });
  const ab = [['Punkt', 'Erledigt']].concat(MAT_ABSCHLUSS.map(x => [x.t, a.punkte && a.punkte[x.k] ? 'ja' : 'nein']));
  ab.push([], ['Wie geplant ausgeführt?', a.wie_geplant === true ? 'ja' : (a.wie_geplant === false ? 'nein, Abweichung' : 'offen')],
    ['Anmerkungen', a.abweichung || ''], ['Gemeldet', a.fertig ? `${a.fertig.von || ''}, ${matDatum(a.fertig.am)}` : 'nein']);
  const wb = X.utils.book_new();
  const ws1 = X.utils.aoa_to_sheet(zeilen);
  ws1['!cols'] = [{ wch: 28 }, { wch: 34 }, { wch: 12 }, { wch: 8 }, { wch: 10 }, { wch: 7 }, { wch: 10 }, { wch: 9 }, { wch: 50 }];
  const ws2 = X.utils.aoa_to_sheet(ab); ws2['!cols'] = [{ wch: 40 }, { wch: 60 }];
  X.utils.book_append_sheet(wb, ws1, 'Material');
  X.utils.book_append_sheet(wb, ws2, 'Abschluss');
  X.writeFile(wb, `Material_${matDateiname(p.name)}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
async function matAuswertung(){
  const X = matXlsx();
  if(!X) return;
  toast('Auswertung wird erstellt …');
  try { await fetchProjectsFromCloud(); } catch(_){}
  const zeilen = matAuswertungZeilen(Object.values(PROJECTS).filter(p => p && p.material));
  if(!zeilen.length) return toast('Es ist noch keine Materialliste eingetragen');
  const jaNein = v => v === true ? 'ja' : (v === false ? 'nein' : '');
  const ws1 = X.utils.aoa_to_sheet([['Baustelle', 'Nr.', 'Kunde', 'Ort', 'Bereich', 'Fertig gemeldet', 'Gruppe', 'Position', 'Schlüssel', 'Menge', 'Einheit', 'Geplant', 'Wp', 'Fullblack', 'kWp', 'Kommentar']]
    .concat(zeilen.map(z => [z.baustelle, z.nr, z.kunde, z.ort, z.bereich, z.fertig, z.gruppe, z.position, z.schluessel, z.menge, z.einheit,
      z.geplant === null ? '' : z.geplant, z.wp || '', jaNein(z.fullblack), z.kwp ?? '', z.notiz || ''])));
  ws1['!cols'] = [{ wch: 28 }, { wch: 10 }, { wch: 24 }, { wch: 16 }, { wch: 10 }, { wch: 12 }, { wch: 26 }, { wch: 30 }, { wch: 22 }, { wch: 10 }, { wch: 8 }, { wch: 10 },
    { wch: 7 }, { wch: 10 }, { wch: 9 }, { wch: 50 }];
  ws1['!autofilter'] = { ref: ws1['!ref'] };
  const ws2 = X.utils.aoa_to_sheet([['Gruppe', 'Position', 'Einheit', 'Summe', 'Baustellen']]
    .concat(matSummen(zeilen).map(s => [s.gruppe, s.position, s.einheit, s.summe, s.baustellen])));
  ws2['!cols'] = [{ wch: 28 }, { wch: 32 }, { wch: 8 }, { wch: 12 }, { wch: 12 }];
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws2, 'Summen');
  X.utils.book_append_sheet(wb, ws1, 'Je Baustelle');
  X.writeFile(wb, `Materialauswertung_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
async function matLinkKopieren(){
  const p = matProjekt() || getCurrentProject();
  if(!p) return;
  const url = `${location.origin}${location.pathname}?p=${encodeURIComponent(p.id)}&s=material`;
  try { await navigator.clipboard.writeText(url); toast('Link kopiert – daraus wird der QR-Code für die Baustelle'); }
  catch(_){ await appEingabe('Link zur Materialliste\n\nKopieren und daraus den QR-Code für die Baustelle machen.', url, { ok: 'Fertig' }); }
}

// ── Nach der Anmeldung: offene Eingaben senden, Direktlink oeffnen ───────
async function matNachAnmeldung(){
  matAllesSenden();
  const pid = MAT_LINK.p, s = MAT_LINK.s;
  if(!pid) return;
  MAT_LINK.p = null;
  try { history.replaceState(null, '', location.pathname + location.hash); } catch(_){}
  if(!PROJECTS[pid]){ toast('Diese Baustelle ist für dich nicht freigegeben'); return; }
  const gate = g('bereich-gate');
  if(gate) gate.hidden = true;
  document.body.classList.remove('bereich-offen');
  await bsProjektOeffnen(pid);
  if((s === 'material' || s === 'abschluss') && matSichtbar()) await matOeffnen(s);
}
