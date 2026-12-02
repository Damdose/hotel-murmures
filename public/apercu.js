/* Heyfuture · « Modifier les textes » sur l'aperçu d'un site (02/12/2026). Doc : docs/apercu.md.
   Pas un écran d'administration : la barre du bas de l'aperçu gagne un interrupteur « Textes ». Allumé, on clique un texte de
   la page et on le réécrit sur place. « Enregistrer » l'écrit dans l'APERÇU (le site public ne bouge pas) ; « Mettre en ligne »
   pousse l'aperçu sur le site. Sur le site public, ce fichier ne montre rien : /api/apercu/etat y répond « inactif ».

   Le même fichier sert à plusieurs sites : il ne sait rien de la façon dont les textes sont rangés. Le serveur lui donne la
   liste des textes de la page ([{ id, html | texte, zone? }]) ; il les retrouve dans la page PAR LEUR VALEUR, puis par leur rang
   quand un texte revient plusieurs fois. Dans le doute, le texte n'est pas rendu modifiable : mieux vaut un texte à demander
   en commentaire qu'une correction écrite au mauvais endroit. */
(() => {
  if (window.__hfApercu) return;
  window.__hfApercu = true;

  const API = '/api/apercu';
  const CLE_BROUILLON = 'hfa-brouillon', CLE_MODE = 'hfa-textes';
  const VERT = '#3FA37B';
  const lire = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
  const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* navigation privée : on fait sans */ } };
  const norm = (s) => String(s).replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
  const pageCourante = () => location.pathname;

  /* Le texte saisi, rangé comme le serveur le rangera (apercu-noyau.js, ranger) : une ligne, sans blanc au bord, l'espace
     insécable gardé là où la typographie le veut. */
  const ranger = (t) => String(t).replace(/[\r\n\t]+/g, ' ')
    .replace(/\u00A0(?![?!:;»%€])/g, (m, i, tout) => (i > 0 && tout.charAt(i - 1) === '«' ? m : ' '))
    .replace(/ {2,}/g, ' ').trim();

  const decodeur = document.createElement('textarea');
  const decoder = (html) => { decodeur.innerHTML = html; return decodeur.value; };

  async function appel(route, init) {
    const r = await fetch(API + route, { cache: 'no-store', credentials: 'same-origin', ...(init || {}),
      headers: init && init.body ? { 'Content-Type': 'application/json' } : undefined });
    let d = null;
    try { d = await r.json(); } catch { d = null; }
    return { statut: r.status, ...(d || { ok: false }) };
  }

  let etat = null;            // { actif, connecte, attente, version, local }
  let allume = false;         // l'interrupteur « Textes »
  let occupe = false;         // un enregistrement ou une mise en ligne est en cours
  let segments = new Map();   // id → { id, source, valeur, zone }
  let envelopper = true;      // peut-on glisser un <span> autour d'un texte mêlé à d'autres balises ? (non sur un site React)
  let avecZones = false;
  let pageBranchee = null;
  let barre, bInter, bEnregistrer, bLigne, bulle;

  /* ── le brouillon : [{ page, id, avant, apres }] ── */
  const brouillon = () => lire(CLE_BROUILLON, []);
  const duBrouillon = (id) => brouillon().find((b) => b.page === pageCourante() && String(b.id) === String(id));
  function noter(id, avant, apres) {
    const reste = brouillon().filter((b) => !(b.page === pageCourante() && String(b.id) === String(id)));
    if (apres !== null) reste.push({ page: pageCourante(), id, avant, apres });
    ecrire(CLE_BROUILLON, reste);
    peindre();
  }

  /* ── la barre ── */
  const CRAYON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';

  function construire() {
    const lien = document.createElement('link');
    lien.rel = 'stylesheet'; lien.href = '/apercu.css?v=1';
    document.head.appendChild(lien);

    barre = document.querySelector('.hf-barre');
    if (!barre) {                                   // un site sans barre de commentaires : la nôtre, au même dessin
      barre = document.createElement('div');
      barre.className = 'hf-barre hf-barre--seule';
      barre.setAttribute('data-hf-ignorer', '');
      barre.setAttribute('role', 'region');
      barre.setAttribute('aria-label', 'Aperçu du site');
      document.body.appendChild(barre);
    } else {
      barre.insertAdjacentHTML('beforeend', '<span class="hfa-sep" aria-hidden="true"></span>');
    }
    barre.classList.add('hf-barre--apercu');
    document.documentElement.classList.add('a-barre-apercu');
    barre.insertAdjacentHTML('beforeend',
      `<span class="hf-barre__nom hfa-nom">${CRAYON}Textes</span>
       <button type="button" class="hf-barre__inter hfa-inter" aria-pressed="false" aria-label="Modifier les textes"><span class="hf-barre__piste"><span></span></span><em>Désactivés</em></button>
       <button type="button" class="hfa-action hfa-enregistrer" hidden></button>
       <button type="button" class="hfa-action hfa-ligne" hidden>Mettre en ligne</button>
       <div class="hfa-bulle" hidden></div>`);
    bInter = barre.querySelector('.hfa-inter');
    bEnregistrer = barre.querySelector('.hfa-enregistrer');
    bLigne = barre.querySelector('.hfa-ligne');
    bulle = barre.querySelector('.hfa-bulle');

    bInter.addEventListener('click', () => (allume ? eteindre() : allumer()));
    bEnregistrer.addEventListener('click', enregistrer);
    bLigne.addEventListener('click', mettreEnLigne);
    // Les commentaires et les textes se partagent le clic : l'un allumé éteint l'autre.
    addEventListener('hf-retours-etat', (e) => { if (e.detail && allume) eteindre(); });
    addEventListener('resize', mesurer);
    peindre();
  }

  const mesurer = () => document.documentElement.style.setProperty('--hfa-h', `${Math.round(barre.getBoundingClientRect().height)}px`);

  function peindre() {
    if (!barre) return;
    const n = brouillon().length;
    bInter.setAttribute('aria-pressed', String(allume));
    bInter.querySelector('em').textContent = allume ? 'Activés' : 'Désactivés';
    bEnregistrer.hidden = !n;
    bEnregistrer.textContent = occupe ? 'Un instant…' : `Enregistrer · ${n}`;
    bEnregistrer.disabled = occupe;
    bLigne.hidden = !(etat && etat.connecte && etat.attente > 0 && !n);
    bLigne.disabled = occupe;
    mesurer();
  }

  /* ── la bulle : un message, ou le mot de passe ── */
  let minuterie = null;
  function dire(texte, genre, tient) {
    clearTimeout(minuterie);
    bulle.className = `hfa-bulle${genre ? ` hfa-bulle--${genre}` : ''}`;
    bulle.setAttribute('role', 'status');
    bulle.textContent = texte;
    bulle.hidden = false;
    if (!tient) minuterie = setTimeout(() => { bulle.hidden = true; }, 6000);
  }

  function demanderMotDePasse() {
    clearTimeout(minuterie);
    bulle.className = 'hfa-bulle hfa-bulle--porte';
    bulle.removeAttribute('role');
    bulle.innerHTML = `<form><label for="hfa-mdp">Mot de passe de l’équipe</label>
      <span class="hfa-ligne-saisie"><input id="hfa-mdp" type="password" autocomplete="current-password" required>
      <button type="submit">Entrer</button></span><p class="hfa-erreur" role="alert" hidden></p></form>`;
    bulle.hidden = false;
    const formulaire = bulle.querySelector('form'), champ = bulle.querySelector('input'), erreur = bulle.querySelector('.hfa-erreur');
    champ.focus();
    formulaire.addEventListener('submit', async (e) => {
      e.preventDefault();
      formulaire.querySelector('button').disabled = true;
      const r = await appel('/session', { method: 'POST', body: JSON.stringify({ motDePasse: champ.value }) });
      if (r.ok) { etat.connecte = true; bulle.hidden = true; await rafraichirEtat(); allumer(); return; }
      formulaire.querySelector('button').disabled = false;
      erreur.textContent = r.message || 'Mot de passe incorrect.';
      erreur.hidden = false;
      champ.select();
    });
    addEventListener('keydown', function fermer(e) {
      if (e.key !== 'Escape') return;
      bulle.hidden = true; removeEventListener('keydown', fermer);
    });
  }

  async function rafraichirEtat() {
    const r = await appel('/etat');
    if (r.ok && r.actif) etat = r;
    peindre();
  }

  /* ── retrouver les textes dans la page ── */
  const IGNORES = '[data-hf-ignorer], [data-hf-retours], script, style, svg, noscript, textarea, select, option';

  function zoneDe(el) {
    if (el.closest('footer')) return 'pied';
    if (el.closest('nav, header')) return 'navigation';
    for (let a = el; a; a = a.parentElement) if (getComputedStyle(a).position === 'fixed') return 'navigation';
    return 'page';
  }

  function brancher() {
    // 1. ce que la page affiche : chaque texte, avec l'élément qui le porterait
    const vus = new Set(), trouves = [];
    const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
      const parent = n.parentElement;
      if (!parent || parent.closest(IGNORES)) continue;
      const deja = parent.closest('[data-hfa]');
      if (deja) {                                             // déjà reconnu : il garde sa place dans le compte
        if (!vus.has(deja)) { vus.add(deja); trouves.push({ el: deja, valeur: deja.getAttribute('data-hfa-v'), deja: true }); }
        continue;
      }
      if (parent.closest('[contenteditable]')) continue;
      const valeur = norm(n.data);
      if (!valeur) continue;
      const seul = parent.childElementCount === 0 && norm(parent.textContent) === valeur;
      if (!seul && !envelopper) continue;
      trouves.push({ noeud: n, parent, seul, valeur });
    }

    // 2. à chaque texte son identifiant : par sa valeur, sa zone s'il y en a, puis son rang
    const candidats = new Map();
    for (const s of segments.values()) {
      const liste = candidats.get(s.valeur);
      if (liste) liste.push(s); else candidats.set(s.valeur, [s]);
    }
    const groupes = new Map();
    for (const t of trouves) {
      if (!candidats.has(t.valeur)) continue;
      const zone = avecZones ? zoneDe(t.el || t.parent) : '';
      const cle = `${zone}\u0000${t.valeur}`;
      const g = groupes.get(cle);
      if (g) g.push(t); else groupes.set(cle, [t]);
    }
    for (const [cle, groupe] of groupes) {
      const [zone, valeur] = cle.split('\u0000');
      const tous = candidats.get(valeur);
      let retenus = avecZones ? tous.filter((s) => s.zone === zone) : tous;
      if (avecZones && !retenus.length) retenus = tous.filter((s) => !s.zone);
      if (avecZones && !retenus.length && tous.length === 1) retenus = tous;
      let choisir;
      if (retenus.length === 1) choisir = () => retenus[0];
      else if (retenus.length > 1 && retenus.length === groupe.length) choisir = (rang) => retenus[rang];
      else continue;
      groupe.forEach((t, rang) => { if (!t.deja) marquer(t, choisir(rang)); });
    }
    pageBranchee = pageCourante();
  }

  function marquer(t, segment) {
    let el = t.parent;
    if (!t.seul) {                                             // un texte mêlé à d'autres balises : un <span> rien que pour lui
      el = document.createElement('span');
      t.noeud.parentNode.insertBefore(el, t.noeud);
      el.appendChild(t.noeud);
    }
    el.setAttribute('data-hfa', segment.id);
    el.setAttribute('data-hfa-v', segment.valeur);
    el.setAttribute('spellcheck', 'true');
    const garde = duBrouillon(segment.id);
    if (garde) { el.textContent = garde.apres; el.setAttribute('data-hfa-modifie', ''); }
    rendreEditable(el, allume && !occupe);
  }

  function rendreEditable(el, oui) {
    if (!oui) { el.removeAttribute('contenteditable'); return; }
    el.setAttribute('contenteditable', 'plaintext-only');
    if (el.contentEditable !== 'plaintext-only') el.setAttribute('contenteditable', 'true');   // navigateurs sans « plaintext-only »
  }
  const tousLesTextes = () => document.querySelectorAll('[data-hfa]');
  const zoneCliquee = (cible) => (cible && cible.closest ? cible.closest('[data-hfa]') : null);

  /* ── les gestes dans la page ── */
  function ecouter() {
    document.addEventListener('input', (e) => {
      const el = zoneCliquee(e.target);
      if (!el || !allume) return;
      const id = el.getAttribute('data-hfa'), segment = segments.get(String(id));
      if (!segment) return;
      const apres = ranger(el.textContent || '');
      if (!apres) return;                                      // vide : on attend la suite, ou on remettra le texte en sortant
      const identique = norm(apres) === segment.valeur;
      noter(segment.id, segment.source, identique ? null : apres);
      el.toggleAttribute('data-hfa-modifie', !identique);
      tousLesTextes().forEach((autre) => {                     // le même texte affiché deux fois (menu du téléphone)
        if (autre !== el && autre.getAttribute('data-hfa') === id) { autre.textContent = apres; autre.toggleAttribute('data-hfa-modifie', !identique); }
      });
    });
    document.addEventListener('focusout', (e) => {
      const el = zoneCliquee(e.target);
      if (!el || ranger(el.textContent || '')) return;
      const segment = segments.get(String(el.getAttribute('data-hfa')));
      const garde = segment && duBrouillon(segment.id);
      if (segment) el.textContent = garde ? garde.apres : decoder(segment.source).replace(/\s+/g, ' ').trim();
    });
    document.addEventListener('keydown', (e) => {
      const el = zoneCliquee(e.target);
      if (!el || !allume) return;
      if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); el.blur(); }
    }, true);
    // dans un bouton, l'espace relâché l'actionnerait : on le garde pour le texte
    document.addEventListener('keyup', (e) => {
      const el = zoneCliquee(e.target);
      if (allume && el && e.key === ' ' && el.closest('button, summary')) e.preventDefault();
    }, true);
    // un texte posé sur un lien ou un bouton : le clic sert à écrire, pas à quitter la page ni à déplier
    document.addEventListener('click', (e) => {
      const el = zoneCliquee(e.target);
      if (!allume || occupe || !el) return;
      if (el.closest('a[href], button, summary, label')) {
        e.preventDefault();
        e.stopPropagation();
        if (document.activeElement !== el) el.focus();
      }
    }, true);
    // un site qui change de page sans recharger (React) : on reprend les textes de la nouvelle page
    if (!envelopper) {
      let attente = null;
      new MutationObserver(() => {
        clearTimeout(attente);
        attente = setTimeout(async () => {
          if (!allume || occupe) return;
          if (pageBranchee !== pageCourante()) { await charger(); }
          brancher();
        }, 150);
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  async function charger() {
    const r = await appel(`/textes?page=${encodeURIComponent(pageCourante())}`);
    if (r.statut === 401) { etat.connecte = false; return false; }
    if (!r.ok) { dire(r.message || 'Impossible de lire les textes de cette page.', 'alerte'); return false; }
    if (pageBranchee !== null && pageBranchee !== pageCourante()) {
      tousLesTextes().forEach((el) => { el.removeAttribute('data-hfa'); el.removeAttribute('data-hfa-v'); el.removeAttribute('contenteditable'); });
    }
    envelopper = r.envelopper !== false;
    segments = new Map();
    avecZones = false;
    for (const s of r.segments) {
      const source = s.html !== undefined ? s.html : s.texte;
      const valeur = norm(s.html !== undefined ? decoder(s.html) : s.texte);
      if (!valeur) continue;
      if (s.zone) avecZones = true;
      segments.set(String(s.id), { id: s.id, source, valeur, zone: s.zone || '' });
    }
    return true;
  }

  let ecoute = false;
  async function allumer() {
    if (!etat.connecte) { demanderMotDePasse(); return; }
    if (window.hfRetours && window.hfRetours.actif && window.hfRetours.actif()) window.hfRetours.allumer(false);
    if (!(await charger())) { if (!etat.connecte) demanderMotDePasse(); return; }
    allume = true;
    if (!ecoute) { ecouter(); ecoute = true; }
    document.documentElement.classList.add('hfa-textes');
    brancher();
    tousLesTextes().forEach((el) => rendreEditable(el, true));
    try { sessionStorage.setItem(CLE_MODE, '1'); } catch { /* sans stockage, le mode ne suit pas d'une page à l'autre */ }
    peindre();
    const n = tousLesTextes().length;
    dire(n ? 'Cliquez un texte de la page pour le réécrire.' : 'Aucun texte modifiable sur cette page.');
  }

  function eteindre() {
    allume = false;
    document.documentElement.classList.remove('hfa-textes');
    tousLesTextes().forEach((el) => rendreEditable(el, false));
    try { sessionStorage.removeItem(CLE_MODE); } catch { /* idem */ }
    bulle.hidden = true;
    peindre();
  }

  /* ── enregistrer dans l'aperçu, puis mettre en ligne ── */
  function figer(oui) {
    occupe = oui;
    tousLesTextes().forEach((el) => rendreEditable(el, allume && !oui));
    peindre();
  }

  /** L'aperçu se reconstruit après un enregistrement : on attend sa nouvelle version, puis on recharge la page. */
  async function attendreLApercu(commit) {
    if (etat.local || !commit) { setTimeout(() => location.reload(), 700); return; }
    for (let i = 0; i < 45; i++) {
      await new Promise((r) => setTimeout(r, 4000));
      const r = await appel('/etat');
      if (r.ok && r.version && commit && r.version.indexOf(commit) === 0) { location.reload(); return; }
    }
    figer(false);
    dire('L’aperçu met plus de temps que prévu : rechargez la page dans un instant.', 'alerte', true);
  }

  async function enregistrer() {
    const modifs = brouillon();
    if (!modifs.length || occupe) return;
    figer(true);
    dire('Enregistrement…', '', true);
    const r = await appel('/enregistrer', { method: 'POST', body: JSON.stringify({ modifs }) });
    if (r.ok) {
      ecrire(CLE_BROUILLON, []);
      peindre();
      dire(etat.local ? r.message : 'Enregistré dans l’aperçu. La page se recharge dès qu’il est à jour…', 'ok', true);
      attendreLApercu(r.commit);
      return;
    }
    figer(false);
    if (r.statut === 401) { etat.connecte = false; demanderMotDePasse(); return; }
    dire(r.message || 'L’enregistrement a échoué. Vos textes sont conservés : réessayez.', 'alerte', true);
  }

  async function mettreEnLigne() {
    if (occupe) return;
    if (!confirm('Mettre en ligne les textes de l’aperçu ? Le site public sera mis à jour dans une minute.')) return;
    figer(true);
    dire('Mise en ligne…', '', true);
    const r = await appel('/mettre-en-ligne', { method: 'POST', body: JSON.stringify({ oui: true }) });
    figer(false);
    if (r.ok) { etat.attente = 0; peindre(); dire(r.message || 'C’est en ligne dans une minute.', 'ok', true); return; }
    if (r.statut === 401) { etat.connecte = false; demanderMotDePasse(); return; }
    dire(r.message || 'La mise en ligne a échoué. Réessayez.', 'alerte', true);
  }

  /* ── départ ── */
  /* Les commentaires, sur l'aperçu seulement : data-retours="<jeton de la porte>" sur la balise de ce fichier charge la barre
     « Commentaires » (commentaires.js) et crm.heyfuture.fr/retours.js. Le site public n'en voit rien. */
  const charger1 = (src, attributs) => new Promise((ok) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = ok;
    Object.entries(attributs || {}).forEach(([k, v]) => s.setAttribute(k, v));
    document.body.appendChild(s);
  });
  async function commentaires() {
    const moi = document.querySelector('script[src*="apercu.js"][data-retours]');
    const jeton = moi && moi.getAttribute('data-retours');
    if (!jeton || window.hfRetours || document.querySelector('.hf-barre')) return;
    const lien = document.createElement('link');
    lien.rel = 'stylesheet'; lien.href = '/commentaires.css?v=1';
    document.head.appendChild(lien);
    await charger1('https://crm.heyfuture.fr/retours.js', { 'data-jeton': jeton, 'data-toujours': '1', 'data-guide': '1', 'data-barre': '0' });
    await charger1('/commentaires.js?v=1');
  }

  async function demarrer() {
    if (location.pathname.indexOf('/admin') === 0) return;   // l'ancien éditeur a sa propre page
    const r = await appel('/etat').catch(() => null);
    if (!r || !r.ok || !r.actif) return;                       // le site public : rien ne s'affiche
    etat = r;
    await commentaires();
    construire();
    let reprise = false;
    try { reprise = sessionStorage.getItem(CLE_MODE) === '1'; } catch { reprise = false; }
    if (reprise && etat.connecte) allumer();
  }
  if (document.readyState === 'complete') demarrer(); else addEventListener('load', demarrer);
})();
