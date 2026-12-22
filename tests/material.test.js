// Automatische Tests fuer js/material-logik.js – ausfuehren mit:  node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAT_GRUPPEN, MAT_POS, MAT_ABSCHLUSS, matZahl, matZahlText, matStand, abschlussStand,
  matMischen, matAuswertungZeilen, matSummen, matFreiListe, matHatEtwas, matKwp, matKwpText
} = require('../js/material-logik.js');

test('alle 73 Positionen vom Zettel, jeder Schluessel nur einmal', () => {
  const alle = MAT_GRUPPEN.flatMap(gr => gr.p);
  assert.equal(alle.length, 73);
  assert.equal(new Set(alle.map(p => p.k)).size, 73);
  assert.equal(Object.keys(MAT_POS).length, 73);
  // Einheiten wie auf dem Zettel
  assert.equal(MAT_POS.pv_kabel.e, 'lfm');
  assert.equal(MAT_POS.metallschlauch32.e, 'lfm');
  assert.equal(MAT_POS.alurohr40.e, 'lfm');
  assert.equal(MAT_POS.bs_draht.e, 'lfm');
  assert.equal(MAT_POS.rohrschelle32.e, 'Stk');
  assert.equal(MAT_POS.wechselrichter.e, 'text');
  // Schluessel nur aus Kleinbuchstaben, Ziffern und _ (gehen in Pfade wie "werte.pv_kabel")
  alle.forEach(p => assert.match(p.k, /^[a-z0-9_]+$/));
  assert.equal(MAT_ABSCHLUSS.length, 7);
});

test('Zahlen: Komma, Punkt, Tausenderpunkt, Unsinn', () => {
  assert.equal(matZahl('12'), 12);
  assert.equal(matZahl('12,5'), 12.5);
  assert.equal(matZahl('12.5'), 12.5);
  assert.equal(matZahl('1.690'), 1690);
  assert.equal(matZahl('1.690,5'), 1690.5);
  assert.equal(matZahl(' 7 '), 7);
  assert.equal(matZahl(''), null);
  assert.equal(matZahl('abc'), null);
  assert.equal(matZahl('-3'), null);
  assert.equal(matZahl('1,2,3'), null);
  assert.equal(matZahl(3.14159), 3.14);
  assert.equal(matZahl(-1), null);
  assert.equal(matZahlText(1690), '1690');
  assert.equal(matZahlText(12.5), '12,5');
  assert.equal(matZahlText(null), '');
});

test('Stand: leer, angefangen, Gruppen nicht benoetigt, fertig', () => {
  assert.equal(matStand(null).status, 'offen');
  assert.equal(matStand({}).info, 'noch nichts eingetragen');
  assert.equal(matStand({}).offen.length, MAT_GRUPPEN.length);

  const m = { werte: { pv_kabel: 120, mc4: 28, jasolar: 0 }, texte: { wechselrichter: 'Sigen 100' }, nicht: { flachdach: true, rohre: true } };
  const st = matStand(m);
  assert.equal(st.status, 'arbeit');
  assert.equal(st.eingetragen, 3);              // 0 zaehlt nicht
  assert.equal(st.nicht, 2);
  assert.equal(st.info, '3 Positionen eingetragen · 2 Gruppen nicht benötigt');
  assert.ok(!st.offen.includes('kabel') && !st.offen.includes('flachdach') && !st.offen.includes('geraete'));
  assert.ok(st.offen.includes('schrauben'));

  const fertig = matStand({ ...m, fertig: { von: 'Lukas', am: '2026-12-22T10:00:00Z' } });
  assert.equal(fertig.status, 'fertig');
  assert.equal(fertig.info, 'fertig gemeldet von Lukas');
});

test('weitere Positionen zaehlen nur mit Name und Menge', () => {
  const m = { frei: { f2: { name: 'Dachpappe', menge: '3', einheit: 'm²' }, f1: { name: '', menge: 5 }, f3: null } };
  const liste = matFreiListe(m);
  assert.deepEqual(liste.map(f => f.id), ['f1', 'f2']);
  assert.equal(liste[1].menge, 3);
  assert.equal(matStand(m).eingetragen, 1);
});

test('Abschluss: erst bereit, wenn alles erledigt und die Frage beantwortet ist', () => {
  assert.equal(abschlussStand(null).status, 'offen');
  assert.equal(abschlussStand({}).fehlt, 'Noch 7 Punkte offen');
  const alle = Object.fromEntries(MAT_ABSCHLUSS.map(x => [x.k, true]));
  assert.equal(abschlussStand({ punkte: alle }).fehlt, 'Noch offen: Wie geplant ausgeführt?');
  assert.equal(abschlussStand({ punkte: alle, wie_geplant: false }).fehlt, 'Bitte die Abweichung kurz beschreiben');
  assert.equal(abschlussStand({ punkte: alle, wie_geplant: false, abweichung: 'Trasse 6 m länger' }).bereit, true);
  assert.equal(abschlussStand({ punkte: alle, wie_geplant: true }).bereit, true);
  const { sauber, ...ohne } = alle;
  assert.equal(abschlussStand({ punkte: ohne, wie_geplant: true }).fehlt, 'Noch 1 Punkt offen');
  const f = abschlussStand({ punkte: alle, wie_geplant: false, abweichung: 'x', fertig: { von: 'Max', am: '2026-12-22' } });
  assert.equal(f.info, 'gemeldet von Max · mit Abweichung');
});

test('Zusammenfuehren: zwei Handys, verschiedene Positionen – nichts geht verloren', () => {
  const server = { werte: { pv_kabel: 100, mc4: 20 }, nicht: { flachdach: true }, plan: { pv_kabel: 110 }, am: 'A' };
  // Handy 2 hat einen alten Stand, aendert nur MC4 und stellt Rohre auf "nicht benoetigt"
  const lokal = { werte: { pv_kabel: 50, mc4: 24 }, nicht: { rohre: true } };
  const neu = matMischen(server, lokal, ['werte.mc4', 'nicht.rohre']);
  assert.deepEqual(neu.werte, { pv_kabel: 100, mc4: 24 });      // PV-Kabel vom anderen Handy bleibt
  assert.deepEqual(neu.nicht, { flachdach: true, rohre: true });
  assert.deepEqual(neu.plan, { pv_kabel: 110 });                 // geplante Mengen bleiben unberuehrt
  assert.deepEqual(server.werte, { pv_kabel: 100, mc4: 20 });    // Eingabe wird nicht veraendert
  // Geloeschtes (leer) wird auch geloescht
  const weg = matMischen(neu, { werte: {} }, ['werte.mc4', 'nicht.flachdach']);
  assert.deepEqual(weg.werte, { pv_kabel: 100 });
  assert.deepEqual(weg.nicht, { rohre: true });
  // ohne Stand in der Datenbank
  assert.deepEqual(matMischen(null, { werte: { mc4: 2 } }, ['werte.mc4']), { werte: { mc4: 2 } });
});

test('Auswertung ueber mehrere Baustellen', () => {
  const projekte = [
    { name: 'Auto Huber', bereich: 'gewerbe', stamm: { kunde: 'Auto Huber GmbH', ort: 'Mittersill' },
      material: { werte: { pv_kabel: 1690, mc4: 30, jasolar: 214 }, texte: { wechselrichter: 'Sigen' }, plan: { pv_kabel: 1731 },
        frei: { f1: { name: 'Dachpappe', menge: 2, einheit: 'm²' } }, fertig: { am: '2026-12-22T09:00:00Z' } } },
    { name: 'EFH Muster', bereich: 'privat', material: { werte: { pv_kabel: 80, mc4: 4 } } },
    { name: 'Ohne Liste' }
  ];
  const z = matAuswertungZeilen(projekte);
  assert.equal(z.length, 6);
  const huberKabel = z.find(x => x.baustelle === 'Auto Huber' && x.schluessel === 'pv_kabel');
  assert.equal(huberKabel.menge, 1690);
  assert.equal(huberKabel.geplant, 1731);
  assert.equal(huberKabel.fertig, '2026-12-22');
  const s = matSummen(z);
  assert.deepEqual(s.map(x => x.position), ['Ja Solar', 'PV-Kabel', 'MC4-Stecker', 'Dachpappe']);
  const kabel = s.find(x => x.position === 'PV-Kabel');
  assert.equal(kabel.summe, 1770);
  assert.equal(kabel.baustellen, 2);
});

test('Module: Wp, Fullblack, kWp und Kommentare', () => {
  assert.equal(MAT_POS.jasolar.modul, true);
  assert.equal(MAT_POS.tenka.modul, true);
  assert.equal(MAT_POS.optimierer.modul, false);
  assert.equal(matKwp(214, 460), 98.44);
  assert.equal(matKwpText(matKwp(214, 460)), '98,44');
  assert.equal(matKwp(0, 460), null);
  assert.equal(matKwp(10, null), null);
  // Kommentar, Wp oder Fullblack allein zaehlen nicht als Menge, halten die Gruppe aber aus "offen" heraus
  const m = { notiz: { k2_schiene: 'Rest bleibt beim Kunden' }, wp: { jasolar: 460 }, fullblack: { tenka: false } };
  assert.equal(matHatEtwas(m, MAT_POS.k2_schiene), true);
  assert.equal(matHatEtwas(m, MAT_POS.jasolar), true);
  assert.equal(matHatEtwas(m, MAT_POS.tenka), true);
  assert.equal(matHatEtwas(m, MAT_POS.mc4), false);
  const st = matStand(m);
  assert.equal(st.eingetragen, 0);
  assert.ok(!st.offen.includes('flachdach') && !st.offen.includes('geraete'));
  // Auswertung: Module getrennt nach Wp und Fullblack
  const projekte = [
    { name: 'A', material: { werte: { jasolar: 214, pv_kabel: 100 }, wp: { jasolar: 460 }, fullblack: { jasolar: true }, notiz: { pv_kabel: '20 m zurück ins Lager' } } },
    { name: 'B', material: { werte: { jasolar: 20 }, wp: { jasolar: 460 }, fullblack: { jasolar: true } } },
    { name: 'C', material: { werte: { jasolar: 30 }, wp: { jasolar: 430 } } }
  ];
  const z = matAuswertungZeilen(projekte);
  const a = z.find(x => x.baustelle === 'A' && x.schluessel === 'jasolar');
  assert.deepEqual([a.wp, a.fullblack, a.kwp], [460, true, 98.44]);
  assert.equal(z.find(x => x.schluessel === 'pv_kabel').notiz, '20 m zurück ins Lager');
  assert.equal(z.find(x => x.schluessel === 'pv_kabel').wp, null);
  const s = matSummen(z);
  assert.deepEqual(s.filter(x => x.position.startsWith('Ja Solar')).map(x => [x.position, x.summe, x.baustellen]),
    [['Ja Solar · 430 Wp', 30, 1], ['Ja Solar · 460 Wp · Fullblack', 234, 2]]);
  assert.equal(matFreiListe({ frei: { f1: { name: 'Dachpappe', menge: 2, notiz: ' für Dach 2 ' } } })[0].notiz, 'für Dach 2');
});
