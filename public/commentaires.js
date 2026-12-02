/* Barre « Commentaires » en bas de l'écran (format Heyfuture, 25/11) : hors du site, au style de l'outil.
   L'interrupteur Activés / Désactivés pilote crm.heyfuture.fr/retours.js (chargé par apercu.js, sur l aperçu seulement) (data-barre="0") : allumé, chaque clic sur un
   élément ouvre la fenêtre « Faire une demande » ; l'état est retenu de page en page ; Échap éteint. */
(() => {
  const barre = document.createElement('div');
  barre.className = 'hf-barre'; barre.setAttribute('data-hf-ignorer', '');
  barre.setAttribute('role', 'region'); barre.setAttribute('aria-label', 'Commentaires pour Heyfuture');
  barre.innerHTML = `<span class="hf-barre__nom"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16v10.5H9.5L5 20v-4H4z"/><path d="M12 8.2v5.2M9.4 10.8h5.2"/></svg>Commentaires</span>
    <span class="hf-barre__aide">Touchez un élément pour faire une demande</span>
    <button type="button" class="hf-barre__inter" aria-pressed="false"><span class="hf-barre__piste"><span></span></span><em>Désactivés</em></button>`;
  document.body.appendChild(barre);
  document.documentElement.classList.add('a-barre-hf');
  const b = barre.querySelector('button'), api = () => window.hfRetours;
  const peindre = (on) => {
    b.setAttribute('aria-pressed', String(on)); barre.classList.toggle('is-on', on);
    b.querySelector('em').textContent = on ? 'Activés' : 'Désactivés';
  };
  b.addEventListener('click', () => api()?.allumer(!(api()?.actif())));
  addEventListener('hf-retours-etat', (e) => peindre(!!e.detail));
  const lire = () => peindre(!!api()?.actif());
  lire(); setTimeout(lire, 1500); addEventListener('load', lire);
})();
