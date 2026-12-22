// Materialliste und Abschluss-Checkliste der Baustelle – reine Regeln, ohne
// Bildschirm und ohne Datenbank (wie logik.js). Deshalb laeuft auch diese
// Datei ausserhalb des Browsers und wird automatisch getestet:
//   node --test
//
// Die Positionen stammen vom bisherigen Papierzettel "Materialliste Monteur /
// Checkliste". Die Schluessel (z. B. "pv_kabel") bleiben fuer immer gleich,
// damit sich der Verbrauch ueber alle Baustellen auswerten laesst.
// Bezeichnung, Gruppe und Reihenfolge duerfen sich aendern, Schluessel nie.
//
// Gespeichert wird im Projekt selbst (pv_projects.config), keine eigene Tabelle:
//   _material  = { werte: { schluessel: Zahl }, texte: { schluessel: Text },
//                  notiz: { schluessel: Text },         // Kommentar je Position
//                  wp: { schluessel: Zahl }, fullblack: { schluessel: true | false },   // nur Module
//                  nicht: { gruppe: true },            // "Nicht benoetigt"
//                  frei:  { id: { name, menge, einheit, notiz } },
//                  plan:  { schluessel: Zahl },        // geplant (kommt spaeter vom Anlagenbuch-Programm)
//                  fertig: { von, am }, am, von }
//   _abschluss = { punkte: { schluessel: true }, wie_geplant: true | false,
//                  abweichung: Text, fertig: { von, am }, am, von }

const MAT_GRUPPEN = [
  { k: 'geraete', t: 'Module und Geräte', p: [
    ['jasolar', 'Ja Solar', 'Stk', true], ['tenka', 'Tenka', 'Stk', true], ['optimierer', 'Optimierer', 'Stk'],
    ['gak', 'GAK 1MPPT/2MPPT', 'Stk'], ['smartmeter', 'Smartmeter', 'Stk'], ['rdd', 'RDD', 'Stk'],
    ['wechselrichter', 'Wechselrichter', 'text'] ] },
  { k: 'steildach', t: 'Steildach: Haken und Klemmen', p: [
    ['dachhaken_ziegel', 'Dachhaken Ziegel', 'Stk'], ['alphaplatte_rot', 'Alphaplatte rot', 'Stk'],
    ['alphaplatte_anthrazit', 'Alphaplatte anthrazit', 'Stk'], ['kurzschiene', 'Kurzschiene', 'Stk'],
    ['falzklemme_slama', 'Falzklemme Slama', 'Stk'], ['falzklemme_schletter', 'Falzklemme Schletter', 'Stk'],
    ['prefalzklemme', 'Prefalzklemme', 'Stk'], ['prefahalter', 'Prefahalter', 'Stk'],
    ['stockschraube', 'Stockschraube', 'Stk'], ['klick_top', 'Klick Top', 'Stk'],
    ['unterlegsplatte', 'Unterlegsplatte', 'Stk'], ['blindsparren', 'Blindsparren', 'Stk'] ] },
  { k: 'schienen', t: 'Schienen und Klemmen', p: [
    ['rail40', 'Rail 40', 'Stk'], ['rail60', 'Rail 60', 'Stk'], ['schienenverbinder', 'Schienenverbinder', 'Stk'],
    ['endkappe40', 'Endkappe 40', 'Stk'], ['endkappe60', 'Endkappe 60', 'Stk'], ['kreuzverbinder', 'Kreuzverbinder', 'Stk'],
    ['sperrzahnmutter', 'Sperrzahnmutter', 'Stk'], ['vierkantschraube', 'Vierkantschraube', 'Stk'],
    ['schletter_mittelklemme', 'Schletter Mittelklemme', 'Stk'], ['schletter_endklemme', 'Schletter Endklemme', 'Stk'] ] },
  { k: 'flachdach', t: 'Flachdach K2 und Ballast', p: [
    ['k2_schiene', 'K2 Schiene', 'Stk'], ['k2_tuerme', 'K2 Türme (Dome Peak)', 'Stk'], ['k2_verbinder', 'K2 Verbinder', 'Stk'],
    ['k2_speed_porter', 'K2 Speed Porter', 'Stk'], ['k2_mittelklemme', 'K2 Mittelklemme', 'Stk'],
    ['k2_endklemme', 'K2 Endklemme', 'Stk'], ['k2_blitzschutzklemme', 'K2 Blitzschutzklemme', 'Stk'],
    ['filzunterleger', 'Filzunterleger', 'Stk'], ['ballaststeine', 'Ballastierungssteine', 'Stk'] ] },
  { k: 'schrauben', t: 'Schrauben', p: [
    ['tk_8x80', 'TK-Schraube 8x80', 'Stk'], ['tk_8x100', 'TK-Schraube 8x100', 'Stk'],
    ['tk_8x120', 'TK-Schraube 8x120', 'Stk'], ['selbstschneider', 'Selbstschneider', 'Stk'] ] },
  { k: 'blitzschutz', t: 'Blitzschutz und Erdung', p: [
    ['bs_klemme_unten', 'Blitzschutzklemme unten', 'Stk'], ['bs_klemme_hammerkopf', 'Blitzschutzklemme Hammerkopf', 'Stk'],
    ['bs_draht', 'Blitzschutzdraht', 'lfm'], ['erdungskabel', 'Erdungskabel', 'lfm'],
    ['erdungsbandschelle', 'Erdungsbandschelle kurz/lang', 'Stk'], ['pa_schiene', 'Potenzialausgleichsschiene', 'Stk'] ] },
  { k: 'kabel', t: 'Kabel und Kleinmaterial', p: [
    ['pv_kabel', 'PV-Kabel', 'lfm'], ['mc4', 'MC4-Stecker', 'Stk'], ['kabelbinder', 'Kabelbinder', 'Stk'],
    ['kabelbinder_clip', 'Kabelbinder mit Clip', 'Stk'], ['silikon', 'Silikon neutral/schwarz', 'Stk'] ] },
  { k: 'dacheintritt', t: 'Dacheintritt', p: [
    ['prefa_dacheintrittsluke', 'Prefa Dacheintrittsluke', 'Stk'], ['wuerth_dacheintrittshut', 'Würth Dacheintrittshut', 'Stk'] ] },
  { k: 'rohre', t: 'Rohre und Schläuche', p: [
    ['metallschlauch32', 'Metallschlauch 32', 'lfm'], ['metallschlauch40', 'Metallschlauch 40', 'lfm'],
    ['panzerschlauch32', 'Panzerschlauch 32', 'lfm'], ['panzerschlauch40', 'Panzerschlauch 40', 'lfm'],
    ['alurohr32', 'Alurohr DN 32', 'lfm'], ['alurohr40', 'Alurohr DN 40', 'lfm'],
    ['rohrschelle32', 'Rohrschellen DN 32', 'Stk'], ['rohrschelle40', 'Rohrschellen DN 40', 'Stk'],
    ['klemmschelle32', 'Klemmschelle DN 32', 'Stk'], ['klemmschelle40', 'Klemmschelle DN 40', 'Stk'],
    ['alubogen32', 'Alubogen DN 32', 'Stk'], ['alubogen40', 'Alubogen DN 40', 'Stk'],
    ['alumuffe32', 'Alumuffe DN 32', 'Stk'], ['alumuffe40', 'Alumuffe DN 40', 'Stk'],
    ['endtuelle32', 'Endtülle DN 32', 'Stk'], ['endtuelle40', 'Endtülle DN 40', 'Stk'] ] },
  { k: 'trassen', t: 'Kabeltrassen', p: [
    ['kabeltrasse100', 'Kabeltrasse 100', 'Stk'], ['kabeltrasse200', 'Kabeltrasse 200', 'Stk'] ] }
].map(gr => ({ k: gr.k, t: gr.t, p: gr.p.map(([k, t, e, modul]) => ({ k, t, e, g: gr.k, modul: !!modul })) }));
// Module (mit Wp und Fullblack ja/nein)
const MAT_MODUL_FELDER = ['wp', 'fullblack'];

// Alle Positionen nach Schluessel, dazu die feste Reihenfolge fuer Listen und Summen
const MAT_POS = {};
const MAT_REIHE = {};
MAT_GRUPPEN.forEach(gr => gr.p.forEach(pos => { MAT_REIHE[pos.k] = Object.keys(MAT_POS).length; MAT_POS[pos.k] = pos; }));

const MAT_EINHEITEN = ['Stk', 'lfm', 'm²', 'kg', 'Pkg'];

// Rueckseite des Zettels
const MAT_ABSCHLUSS = [
  { k: 'sauber', t: 'Baustelle sauber' },
  { k: 'kabel_aufgehaengt', t: 'Kabel aufgehängt (unter den Modulen)' },
  { k: 'stringpickerl', t: 'Stringpickerl angebracht' },
  { k: 'erdungspickerl', t: 'Erdungspickerl angebracht' },
  { k: 'bautagebuch', t: 'Bautagebuch eingetragen' },
  { k: 'sicherheitscheck', t: 'Sicherheitscheck gemacht' },
  { k: 'stunden', t: 'Stunden eingetragen' }
];

function matGruppe(k){ return MAT_GRUPPEN.find(gr => gr.k === k) || null; }

// Eingabe in eine Zahl: "12", "12,5", "12.5", "1.690" (Tausenderpunkt) oder
// schon eine Zahl. Leer oder ungueltig gibt null, negativ gibt es nicht.
function matZahl(wert){
  if(typeof wert === 'number') return Number.isFinite(wert) && wert >= 0 ? Math.round(wert * 100) / 100 : null;
  let s = String(wert ?? '').trim().replace(/\s+/g, '');
  if(!s) return null;
  if(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
  s = s.replace(',', '.');
  if(!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
// Fuer die Eingabefelder: 1690 bzw. 12,5 (ohne Tausenderpunkt, sonst verwechselt man ihn mit dem Komma)
function matZahlText(n){
  if(n === null || n === undefined || !Number.isFinite(n)) return '';
  return Number.isInteger(n) ? String(n) : String(n).replace('.', ',');
}

function matHatWert(m, pos){
  if(!m || !pos) return false;
  if(pos.e === 'text') return !!String((m.texte && m.texte[pos.k]) || '').trim();
  return (matZahl(m.werte && m.werte[pos.k]) || 0) > 0;
}
// Menge, Text, Kommentar, Wp oder Fullblack – irgendetwas eingetragen?
function matHatEtwas(m, pos){
  if(matHatWert(m, pos)) return true;
  if(!m || !pos) return false;
  if(String((m.notiz && m.notiz[pos.k]) || '').trim()) return true;
  return !!pos.modul && ((matZahl(m.wp && m.wp[pos.k]) || 0) > 0 || typeof (m.fullblack || {})[pos.k] === 'boolean');
}
// Module: Leistung in kWp aus Stueckzahl und Wp
function matKwp(menge, wp){
  const n = matZahl(menge), w = matZahl(wp);
  return n && w ? Math.round(n * w / 10) / 100 : null;
}
function matKwpText(kwp){ return kwp === null || kwp === undefined ? '' : kwp.toFixed(2).replace('.', ','); }
function matFreiListe(m){
  return Object.keys((m && m.frei) || {}).sort().filter(id => m.frei[id]).map(id => {
    const f = m.frei[id];
    return { id, name: String(f.name || '').trim(), menge: matZahl(f.menge), einheit: MAT_EINHEITEN.includes(f.einheit) ? f.einheit : 'Stk',
      notiz: String(f.notiz || '').trim() };
  });
}
function matGruppeAnzahl(m, gr){ return gr ? gr.p.filter(pos => matHatWert(m, pos)).length : 0; }

// Stand der Materialliste fuer die Schritte-Seite
function matStand(m){
  m = m || {};
  let eingetragen = 0, nicht = 0;
  const offen = [];
  MAT_GRUPPEN.forEach(gr => {
    const n = matGruppeAnzahl(m, gr);
    eingetragen += n;
    if(m.nicht && m.nicht[gr.k]) nicht++;
    else if(!n && !gr.p.some(pos => matHatEtwas(m, pos))) offen.push(gr.k);
  });
  eingetragen += matFreiListe(m).filter(f => f.name && f.menge).length;
  const fertig = !!(m.fertig && m.fertig.am);
  const status = fertig ? 'fertig' : (eingetragen || nicht ? 'arbeit' : 'offen');
  const teile = [];
  if(eingetragen) teile.push(eingetragen === 1 ? '1 Position eingetragen' : `${eingetragen} Positionen eingetragen`);
  if(nicht) teile.push(nicht === 1 ? '1 Gruppe nicht benötigt' : `${nicht} Gruppen nicht benötigt`);
  const info = fertig
    ? `fertig gemeldet${m.fertig.von ? ' von ' + m.fertig.von : ''}`
    : (teile.length ? teile.join(' · ') : 'noch nichts eingetragen');
  return { eingetragen, nicht, offen, fertig, status, info };
}

// Stand der Abschluss-Checkliste
function abschlussStand(a){
  a = a || {};
  const gesamt = MAT_ABSCHLUSS.length;
  const erledigt = MAT_ABSCHLUSS.filter(x => a.punkte && a.punkte[x.k]).length;
  const geplant = a.wie_geplant === true ? true : (a.wie_geplant === false ? false : null);
  const text = String(a.abweichung || '').trim();
  let fehlt = '';
  if(erledigt < gesamt) fehlt = gesamt - erledigt === 1 ? 'Noch 1 Punkt offen' : `Noch ${gesamt - erledigt} Punkte offen`;
  else if(geplant === null) fehlt = 'Noch offen: Wie geplant ausgeführt?';
  else if(geplant === false && !text) fehlt = 'Bitte die Abweichung kurz beschreiben';
  const fertig = !!(a.fertig && a.fertig.am);
  const status = fertig ? 'fertig' : (erledigt || geplant !== null || text ? 'arbeit' : 'offen');
  const info = fertig
    ? `gemeldet${a.fertig.von ? ' von ' + a.fertig.von : ''}${geplant === false ? ' · mit Abweichung' : ''}`
    : `${erledigt} von ${gesamt} erledigt`;
  return { erledigt, gesamt, geplant, text, bereit: !fehlt, fehlt, fertig, status, info };
}

// ── Zusammenfuehren ─────────────────────────────────────────────────────────
// Zwei Monteure tragen gleichzeitig ein: Jedes Handy schickt nur die Stellen,
// die es selbst geaendert hat ("werte.pv_kabel", "nicht.flachdach" …), und legt
// sie auf den neuesten Stand aus der Datenbank. So geht nichts verloren.
function matPfad(p){ return Array.isArray(p) ? p.map(String) : String(p).split('.'); }
function matLesen(obj, pfad){
  return matPfad(pfad).reduce((o, k) => (o && typeof o === 'object') ? o[k] : undefined, obj);
}
function matKopie(v){ return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
function matSchreiben(obj, pfad, wert){
  const teile = matPfad(pfad);
  let o = obj;
  for(let i = 0; i < teile.length - 1; i++){
    if(!o[teile[i]] || typeof o[teile[i]] !== 'object') o[teile[i]] = {};
    o = o[teile[i]];
  }
  const letzter = teile[teile.length - 1];
  if(wert === undefined || wert === null) delete o[letzter];
  else o[letzter] = matKopie(wert);
  return obj;
}
function matMischen(server, lokal, pfade){
  const neu = matKopie(server && typeof server === 'object' ? server : {}) || {};
  (pfade || []).forEach(pf => matSchreiben(neu, pf, matLesen(lokal || {}, pf)));
  return neu;
}

// ── Auswertung ──────────────────────────────────────────────────────────────
// Eine Zeile je Baustelle und Position (gut fuer Filter und Pivot in Excel)
function matAuswertungZeilen(projekte){
  const zeilen = [];
  (projekte || []).forEach(p => {
    const m = p && p.material;
    if(!m) return;
    const st = p.stamm || {};
    const kopf = { baustelle: p.name || '', nr: st.nr || '', kunde: st.kunde || '', ort: st.ort || '', bereich: p.bereich || '',
      fertig: m.fertig && m.fertig.am ? String(m.fertig.am).slice(0, 10) : '' };
    MAT_GRUPPEN.forEach(gr => gr.p.forEach(pos => {
      if(pos.e === 'text') return;
      const menge = matZahl(m.werte && m.werte[pos.k]);
      if(!menge) return;
      const wp = pos.modul ? matZahl(m.wp && m.wp[pos.k]) : null;
      const fb = pos.modul && typeof (m.fullblack || {})[pos.k] === 'boolean' ? m.fullblack[pos.k] : null;
      zeilen.push({ ...kopf, gruppe: gr.t, schluessel: pos.k, position: pos.t, menge, einheit: pos.e,
        geplant: matZahl(m.plan && m.plan[pos.k]), wp, fullblack: fb, kwp: pos.modul ? matKwp(menge, wp) : null,
        notiz: String((m.notiz && m.notiz[pos.k]) || '').trim() });
    }));
    matFreiListe(m).forEach(f => {
      if(f.name && f.menge) zeilen.push({ ...kopf, gruppe: 'Weitere Positionen', schluessel: '', position: f.name, menge: f.menge, einheit: f.einheit,
        geplant: null, wp: null, fullblack: null, kwp: null, notiz: f.notiz });
    });
  });
  return zeilen;
}
// Summe je Position ueber alle Baustellen, in der Reihenfolge der Liste.
// Module getrennt nach Wp und Fullblack (z. B. "Ja Solar · 460 Wp · Fullblack").
function matSummen(zeilen){
  const s = new Map();
  (zeilen || []).forEach(z => {
    const art = [z.wp ? `${matZahlText(z.wp)} Wp` : '', z.fullblack === true ? 'Fullblack' : (z.fullblack === false ? 'nicht Fullblack' : '')].filter(Boolean);
    const k = (z.schluessel || 'frei:' + z.position.toLowerCase()) + '|' + z.einheit + '|' + art.join('|');
    const name = [z.position].concat(art).join(' · ');
    const e = s.get(k) || { schluessel: z.schluessel, gruppe: z.gruppe, position: name, einheit: z.einheit, summe: 0, baustellen: new Set() };
    e.summe = Math.round((e.summe + z.menge) * 100) / 100;
    e.baustellen.add(z.baustelle);
    s.set(k, e);
  });
  const rang = e => e.schluessel in MAT_REIHE ? MAT_REIHE[e.schluessel] : 1e6;
  return [...s.values()]
    .sort((a, b) => rang(a) - rang(b) || a.position.localeCompare(b.position, 'de'))
    .map(e => ({ gruppe: e.gruppe, position: e.position, einheit: e.einheit, summe: e.summe, baustellen: e.baustellen.size }));
}

// Fuer die automatischen Tests (Node); im Browser gibt es kein "module"
if(typeof module !== 'undefined' && module.exports){
  module.exports = {
    MAT_GRUPPEN, MAT_POS, MAT_ABSCHLUSS, MAT_EINHEITEN, matGruppe, matZahl, matZahlText, matHatWert, matHatEtwas, matKwp, matKwpText, matFreiListe,
    matStand, abschlussStand, matLesen, matSchreiben, matMischen, matAuswertungZeilen, matSummen
  };
}
