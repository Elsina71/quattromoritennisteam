// Punteggio del tennis per il referto elettronico: si ricalcola sempre da capo dall'elenco delle azioni.
// Azioni: 'S0' / 'S1' = chi serve per primo (inizio partita), 'A' / 'B' = punto al giocatore (o coppia) 1 o 2,
// 'R0' / 'R1' = ritiro del giocatore 1 o 2 (vince l'altro). L'annullamento toglie l'ultima azione.
// Formato (cfg): sets 1 | 3 | 5; games 6 (o 4, set brevi); tb = tie-break sul pari (6-6 o 4-4) ai 7;
// last = ultimo set: 'tb' (come gli altri), 'super' (super tie-break ai 10 al posto del set), 'adv' (senza tie-break);
// noAd = punto decisivo sul 40-40 (niente vantaggi).
const Tennis = (() => {
  const LABEL = ['0', '15', '30', '40'];
  const norm = c => ({
    sets: [1, 3, 5].includes(Number(c && c.sets)) ? Number(c.sets) : 3,
    games: Number(c && c.games) === 4 ? 4 : 6,
    tb: !(c && c.tb === false),
    last: ['tb', 'super', 'adv'].includes(c && c.last) ? c.last : 'tb',
    noAd: !!(c && c.noAd),
    doppio: !!(c && c.doppio)
  });
  const need = c => Math.ceil(norm(c).sets / 2);

  function replay(cfg0, ev) {
    const c = norm(cfg0), toWin = need(c);
    const st = {
      cfg: c, phase: 'setup', server: null, sets: [], won: [0, 0], winner: null, retired: null,
      g: [0, 0], p: [0, 0], tb: false, superTb: false, tbFirst: null, change: false, ends: 0, points: 0, lastSet: false
    };
    const isLastSet = () => st.sets.length === c.sets - 1;
    const startSet = () => {
      st.g = [0, 0]; st.p = [0, 0]; st.lastSet = isLastSet();
      // super tie-break al posto dell'ultimo set
      st.superTb = st.lastSet && c.sets > 1 && c.last === 'super';
      st.tb = st.superTb;
      if (st.tb) st.tbFirst = st.server;
    };
    const endSet = (w, tbPts) => {
      st.sets.push({ g: st.superTb ? [w === 0 ? 1 : 0, w === 1 ? 1 : 0] : st.g.slice(), tb: tbPts || null, superTb: st.superTb, w });
      st.won[w]++;
      // cambio di campo a fine set se i game giocati nel set sono dispari (il tie-break conta come un game)
      const played = st.superTb ? 1 : st.g[0] + st.g[1];
      st.change = played % 2 === 1;
      if (st.won[w] >= toWin) { st.winner = w; st.phase = 'end'; return; }
      startSet();
    };
    const endGame = w => {
      const wasTb = st.tb;
      // dopo il tie-break serve chi ha ricevuto il primo punto del tie-break
      st.server = wasTb ? 1 - st.tbFirst : 1 - st.server;
      const tbPts = wasTb ? st.p.slice() : null;
      if (st.superTb) { st.tb = false; endSet(w, tbPts); return; }
      st.g[w]++;
      st.p = [0, 0];
      const [a, b] = st.g, G = c.games, lead = Math.abs(a - b), top = Math.max(a, b);
      if (wasTb) { st.tb = false; endSet(w, tbPts); return; }
      if (top >= G && lead >= 2) { endSet(w); return; }
      st.change = (a + b) % 2 === 1;
      const tbHere = c.tb && a === G && b === G && !(st.lastSet && c.last === 'adv');
      if (tbHere) { st.tb = true; st.tbFirst = st.server; }
    };
    const point = w => {
      st.points++;
      st.change = false;
      st.p[w]++;
      const [a, b] = st.p, mine = st.p[w], other = st.p[1 - w];
      if (st.tb) {
        const to = st.superTb ? 10 : 7;
        // nel tie-break si cambia campo ogni 6 punti
        if (mine >= to && mine - other >= 2) { endGame(w); return; }
        st.change = (a + b) % 6 === 0;
        return;
      }
      if (c.noAd ? mine >= 4 : mine >= 4 && mine - other >= 2) endGame(w);
    };

    for (const e of ev || []) {
      if (st.phase === 'end') break;
      if (e === 'S0' || e === 'S1') {
        if (st.phase !== 'setup') continue;
        st.server = Number(e[1]); st.phase = 'play'; startSet();
      } else if (e === 'A' || e === 'B') {
        if (st.phase !== 'play') continue;
        point(e === 'A' ? 0 : 1);
        if (st.change && st.phase === 'play') st.ends++;
      } else if (e === 'R0' || e === 'R1') {
        if (st.phase !== 'play') continue;
        st.retired = Number(e[1]); st.winner = 1 - st.retired; st.phase = 'end';
      }
    }
    // chi serve adesso (nel tie-break si alterna: 1 punto, poi 2 a testa)
    if (st.phase === 'play' && st.tb) {
      const k = st.p[0] + st.p[1];
      st.server = k === 0 ? st.tbFirst : (Math.floor((k - 1) / 2) % 2 === 0 ? 1 - st.tbFirst : st.tbFirst);
    }
    st.label = labels(st);
    return st;
  }

  // punti del game da mostrare: 0 / 15 / 30 / 40 / AD, oppure i numeri del tie-break
  function labels(st) {
    if (st.phase !== 'play') return ['', ''];
    const [a, b] = st.p;
    if (st.tb) return [String(a), String(b)];
    if (a >= 3 && b >= 3 && !st.cfg.noAd) {
      if (a === b) return ['40', '40'];
      return a > b ? ['AD', '40'] : ['40', 'AD'];
    }
    return [LABEL[Math.min(a, 3)], LABEL[Math.min(b, 3)]];
  }
  // situazione del game: 'deuce' (parità), 'adv0'/'adv1' (vantaggio), 'decisive' (punto decisivo), '' altrimenti
  function gameCall(st) {
    if (st.phase !== 'play' || st.tb) return '';
    const [a, b] = st.p;
    if (a >= 3 && b >= 3) {
      if (st.cfg.noAd) return 'decisive';
      return a === b ? 'deuce' : a > b ? 'adv0' : 'adv1';
    }
    return '';
  }
  // risultato in breve, set per set: "6-4 3-6 7-6(5)"
  function scoreLine(st) {
    return st.sets.map(s => (s.superTb ? `${s.tb[0]}-${s.tb[1]}` : `${s.g[0]}-${s.g[1]}${s.tb ? `(${Math.min(s.tb[0], s.tb[1])})` : ''}`)).join(' ');
  }
  // sintesi per la diretta (il database non accetta liste dentro liste)
  function summary(st) {
    return { sets: st.sets.map(s => (s.superTb ? `${s.tb[0]}-${s.tb[1]}` : `${s.g[0]}-${s.g[1]}${s.tb ? `(${Math.min(s.tb[0], s.tb[1])})` : ''}`)),
      g: st.g.slice(), p: st.label.slice(), tb: st.tb, server: st.server, winner: st.winner, phase: st.phase };
  }

  return { replay, labels, gameCall, scoreLine, summary, norm, need };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Tennis;
