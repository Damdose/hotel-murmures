"use client";

// L'aperçu : la vraie page, dans un cadre, où l'on écrit directement.
//
// La page est chargée telle qu'elle est servie, dans une iframe de même
// origine. Ce composant parcourt son document, reconnaît chaque texte qui vient
// de `textes.json` et le rend éditable sur place. Rien n'est ajouté aux
// composants du site : la correspondance se fait par la VALEUR du texte, donc
// une page qui change de mise en page reste éditable sans toucher à l'éditeur.
//
// Ce qui n'est pas reconnu (un texte découpé par la mise en page, le titre
// Google, une liste à allonger) reste modifiable dans « Tous les champs » : les
// deux vues écrivent dans le même brouillon.
//
// Deux textes identiques (« Café » dans le menu et dans le pied de page) sont
// départagés par l'endroit où ils sont affichés, puis par leur ordre. Quand le
// doute subsiste, le texte n'est pas rendu éditable ici : mieux vaut un champ à
// aller chercher qu'une correction écrite au mauvais endroit.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Noeud = string | Noeud[] | { [cle: string]: Noeud };
type Textes = Record<string, Noeud>;

/** Les rubriques présentes sur toutes les pages, et la zone qui les porte. */
const CLES_COMMUNES = ["global", "navigation", "pied"];

const STYLE_ID = "murmures-apercu-style";

/* Le contour reprend le brun de la charte. Une teinte de fond aurait rendu
   illisibles les textes blancs posés sur les photos. */
const STYLE = `
[data-mm] {
  cursor: text;
  outline: 1px dashed transparent;
  outline-offset: 4px;
  border-radius: 2px;
  transition: outline-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
[data-mm]:hover { outline-color: rgba(155, 116, 74, 0.85); }
[data-mm][data-mm-modifie] { outline: 1px solid rgba(155, 116, 74, 0.85); }
[data-mm]:focus { outline: 2px solid #9B744A; }
[data-mm]:empty::before { content: "\\200B"; }
[data-mm]::selection, [data-mm] *::selection { background: #F7E8D9; color: #322016; }
`;

const normaliser = (s: string) =>
  s.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();

function feuilles(
  noeud: Noeud | undefined,
  chemin: string,
  sortie: [string, string][],
) {
  if (typeof noeud === "string") sortie.push([chemin, noeud]);
  else if (Array.isArray(noeud))
    noeud.forEach((n, i) => feuilles(n, chemin ? `${chemin}.${i}` : String(i), sortie));
  else if (noeud && typeof noeud === "object")
    for (const [cle, n] of Object.entries(noeud))
      feuilles(n, chemin ? `${chemin}.${cle}` : cle, sortie);
  return sortie;
}

function lireChemin(racine: Textes | null, chemin: string): string | undefined {
  let noeud: unknown = racine;
  for (const segment of chemin.split(".")) {
    if (noeud == null || typeof noeud !== "object") return undefined;
    noeud = (noeud as Record<string, unknown>)[segment];
  }
  return typeof noeud === "string" ? noeud : undefined;
}

/** La rubrique que porte la zone de la page où se trouve l'élément. */
function zoneDe(el: Element, clePage: string): string {
  if (el.closest("footer")) return "pied";
  if (el.closest("nav, header")) return "navigation";
  // La barre du haut et le menu coulissant sont de simples blocs fixes : c'est
  // leur position, pas leur balise, qui les distingue du corps de la page.
  const vue = el.ownerDocument.defaultView;
  for (let a: Element | null = el; a && vue; a = a.parentElement) {
    if (vue.getComputedStyle(a).position === "fixed") return "navigation";
  }
  return clePage;
}

/**
 * Vrai quand React a repris la page servie. Toucher au document avant — poser
 * un attribut, reporter un brouillon — lui ferait constater un écart avec ce que
 * le serveur a rendu, et il reconstruirait l'arbre entier en effaçant nos marques.
 * Le pied de page est le dernier bloc repris : c'est lui qu'on interroge.
 */
function estReprise(doc: Document): boolean {
  const temoin = doc.querySelector("footer") || doc.body.lastElementChild;
  return !!temoin && Object.keys(temoin).some((cle) => cle.startsWith("__reactFiber$"));
}

export function Apercu({
  url,
  cle,
  clePourChemin,
  affiches,
  publies,
  brouillon,
  modifier,
  surNavigation,
}: {
  /** L'adresse de la page à montrer. */
  url: string;
  /** La rubrique choisie dans le sommaire. */
  cle: string;
  /** La rubrique « de page » qui correspond à une adresse (`/hotel` → `hotel`). */
  clePourChemin: (chemin: string) => string | null;
  /** Les textes que les pages servies affichent réellement. */
  affiches: Textes;
  publies: Textes;
  brouillon: Textes;
  modifier: (chemin: string, valeur: Noeud) => void;
  /** La personne a suivi un lien dans l'aperçu. */
  surNavigation: (chemin: string) => void;
}) {
  const cadre = useRef<HTMLIFrameElement>(null);
  const [charge, setCharge] = useState(false);
  const [adresseInitiale] = useState(url);
  const installes = useRef(new WeakSet<Document>());

  // Les écouteurs posés dans l'iframe vivent plus longtemps qu'un rendu : ils
  // lisent l'état courant par ces références plutôt que par leur fermeture.
  const brouillonRef = useRef(brouillon);
  const publiesRef = useRef(publies);
  const modifierRef = useRef(modifier);
  const navigationRef = useRef(surNavigation);
  const clePourCheminRef = useRef(clePourChemin);
  const cleRef = useRef(cle);
  useEffect(() => {
    cleRef.current = cle;
    brouillonRef.current = brouillon;
    publiesRef.current = publies;
    modifierRef.current = modifier;
    navigationRef.current = surNavigation;
    clePourCheminRef.current = clePourChemin;
  });

  // Valeur affichée → chemins possibles. On indexe la version servie ET la
  // version publiée : pendant la minute où le site se reconstruit, la page
  // montre encore l'ancienne, puis la nouvelle, sans que l'éditeur soit rechargé.
  const index = useMemo(() => {
    const carte = new Map<string, string[]>();
    for (const source of [affiches, publies]) {
      for (const [chemin, valeur] of feuilles(source as Noeud, "", [])) {
        const v = normaliser(valeur);
        if (!v) continue;
        const liste = carte.get(v);
        if (!liste) carte.set(v, [chemin]);
        else if (!liste.includes(chemin)) liste.push(chemin);
      }
    }
    return carte;
  }, [affiches, publies]);
  const indexRef = useRef(index);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  /** Reporte le brouillon dans la page, et signale ce qui diffère du site. */
  const synchroniser = useCallback((doc: Document) => {
    doc.querySelectorAll<HTMLElement>("[data-mm]").forEach((el) => {
      const chemin = el.getAttribute("data-mm")!;
      const voulu = lireChemin(brouillonRef.current, chemin);
      if (voulu === undefined) return;
      if (el !== doc.activeElement && normaliser(el.textContent || "") !== normaliser(voulu)) {
        el.textContent = voulu;
      }
      el.toggleAttribute("data-mm-modifie", voulu !== lireChemin(publiesRef.current, chemin));
    });
  }, []);

  /** Reconnaît les textes de la page et les rend éditables. Rejouable sans effet de bord. */
  const brancher = useCallback(
    (doc: Document) => {
      // Un document sans fenêtre : l'aperçu vient d'être fermé (changement de
      // vue) alors qu'un minuteur courait encore. Il n'y a plus rien à brancher.
      if (!doc.body || !doc.defaultView) return;
      if (!doc.getElementById(STYLE_ID)) {
        const style = doc.createElement("style");
        style.id = STYLE_ID;
        style.textContent = STYLE;
        doc.head.appendChild(style);
      }

      const clePage = clePourCheminRef.current(doc.location.pathname) || "";
      const carte = indexRef.current;

      // 1. Les éléments dont le seul contenu est un texte du fichier.
      const trouves: { el: HTMLElement; valeur: string }[] = [];
      const marcheur = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
        const el = n.parentElement;
        if (!el || el.hasAttribute("data-mm")) continue;
        if (el.childElementCount > 0) continue;
        if (el.closest("script, style, noscript, select, textarea, [contenteditable]")) continue;
        const valeur = normaliser(el.textContent || "");
        if (valeur && carte.has(valeur)) trouves.push({ el, valeur });
      }

      // 2. À chaque élément son chemin. Un texte en double se départage par sa
      //    zone, puis par son rang ; sinon on s'abstient.
      const groupes = new Map<string, HTMLElement[]>();
      for (const { el, valeur } of trouves) {
        const zone = zoneDe(el, clePage);
        const cleGroupe = `${zone}\u0000${valeur}`;
        const groupe = groupes.get(cleGroupe);
        if (groupe) groupe.push(el);
        else groupes.set(cleGroupe, [el]);
      }

      for (const [cleGroupe, elements] of groupes) {
        const [zone, valeur] = cleGroupe.split("\u0000");
        const candidats = carte.get(valeur)!;
        let retenus = candidats.filter((c) => c.startsWith(`${zone}.`));
        // Les coordonnées (`global`) s'affichent partout : elles passent après
        // la rubrique de la zone, avant tout le reste.
        if (!retenus.length) retenus = candidats.filter((c) => c.startsWith("global."));
        if (!retenus.length && candidats.length === 1) retenus = candidats;

        let attribution: (el: HTMLElement, rang: number) => string | null;
        if (retenus.length === 1) attribution = () => retenus[0];
        else if (retenus.length > 1 && retenus.length === elements.length)
          attribution = (_el, rang) => retenus[rang];
        else continue;

        elements.forEach((el, rang) => {
          const chemin = attribution(el, rang);
          if (!chemin) return;
          el.setAttribute("data-mm", chemin);
          el.setAttribute("spellcheck", "true");
          el.setAttribute("contenteditable", "plaintext-only");
          // Les navigateurs qui ignorent `plaintext-only` retombent sur l'édition
          // ordinaire ; on ne relit de toute façon que le texte.
          const texteSeul = el.contentEditable === "plaintext-only";
          if (!texteSeul) el.setAttribute("contenteditable", "true");
          // Le retour à la ligne n'est permis que là où le texte en contient déjà,
          // et seulement si le navigateur l'écrit comme un caractère.
          if (texteSeul && (lireChemin(publiesRef.current, chemin) || "").includes("\n")) {
            el.setAttribute("data-mm-lignes", "");
          }
        });
      }

      synchroniser(doc);
    },
    [synchroniser],
  );

  /** Pose les écouteurs d'un document fraîchement chargé. */
  const installer = useCallback(() => {
    const doc = cadre.current?.contentDocument;
    const fenetre = cadre.current?.contentWindow;
    if (!doc || !fenetre || !doc.body) return;
    // `onLoad` et le rattrapage ci-dessous peuvent viser le même document.
    // (Un registre, pas un attribut : rien ne doit toucher au document avant
    // que React l'ait repris.)
    if (installes.current.has(doc)) return;
    installes.current.add(doc);

    const zone = (cible: EventTarget | null) =>
      (cible as HTMLElement | null)?.closest?.("[data-mm]") as HTMLElement | null;

    doc.addEventListener("input", (e) => {
      const el = zone(e.target);
      if (!el) return;
      const chemin = el.getAttribute("data-mm")!;
      // `textContent`, pas `innerText` : ce dernier rend le texte tel qu'il est
      // AFFICHÉ, donc en capitales là où la mise en page les impose, et l'on
      // enregistrerait des majuscules que personne n'a tapées.
      let valeur = (el.textContent || "").replace(/\u00A0/g, " ").replace(/\n+$/, "");
      if (!el.hasAttribute("data-mm-lignes")) valeur = valeur.replace(/\s*\n\s*/g, " ");
      modifierRef.current(chemin, valeur);
    });

    doc.addEventListener(
      "keydown",
      (e) => {
        const el = zone(e.target);
        if (!el) return;
        if (e.key === "Escape") el.blur();
        if (e.key === "Enter" && !el.hasAttribute("data-mm-lignes")) {
          e.preventDefault();
          el.blur();
        }
      },
      true,
    );

    // Dans un bouton, l'espace relâché l'actionnerait : on le garde pour le texte.
    doc.addEventListener(
      "keyup",
      (e) => {
        if (e.key === " " && zone(e.target)?.closest("button")) e.preventDefault();
      },
      true,
    );

    // Un texte posé sur un lien : le clic sert à écrire, pas à quitter la page.
    // Les liens vers l'extérieur ne s'ouvrent pas dans le cadre.
    doc.addEventListener(
      "click",
      (e) => {
        const lien = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
        const texte = zone(e.target);
        if (texte) {
          if (lien) e.preventDefault();
          // Une question de la FAQ est un bouton : le clic sur son texte sert à
          // écrire, pas à la déplier (on la déplie en cliquant à côté), et le
          // navigateur ne place pas seul le curseur dans un bouton.
          if (texte.closest("button")) {
            e.preventDefault();
            e.stopPropagation();
            if (doc.activeElement !== texte) texte.focus();
          }
          return;
        }
        if (lien && (lien.origin !== fenetre.location.origin || lien.pathname.startsWith("/admin"))) {
          e.preventDefault();
        }
      },
      true,
    );

    // Le menu qui s'ouvre, un carrousel qui tourne, un lien interne suivi sans
    // rechargement : la page change sous nos pieds, on rebranche.
    let attente: ReturnType<typeof setTimeout> | null = null;
    let chemin = fenetre.location.pathname;
    const observateur = new MutationObserver(() => {
      if (attente) clearTimeout(attente);
      attente = setTimeout(() => {
        if (!doc.defaultView) return;
        if (fenetre.location.pathname !== chemin) {
          chemin = fenetre.location.pathname;
          navigationRef.current(chemin);
        }
        brancher(doc);
      }, 120);
    });

    let essais = 0;
    const demarrer = () => {
      if (!doc.defaultView) return;
      if (!estReprise(doc) && essais++ < 50) {
        setTimeout(demarrer, 100);
        return;
      }
      // Un dernier souffle : la reprise se termine dans la tâche en cours.
      setTimeout(() => {
        if (!doc.defaultView) return;
        observateur.observe(doc.body, { childList: true, subtree: true });
        navigationRef.current(chemin);
        brancher(doc);
        if (cleRef.current === "pied") doc.querySelector("footer")?.scrollIntoView({ block: "start" });
        setCharge(true);
      }, 150);
    };
    demarrer();
  }, [brancher]);

  // L'iframe peut avoir fini de charger avant que React ne pose `onLoad`.
  useEffect(() => {
    const doc = cadre.current?.contentDocument;
    if (doc && doc.readyState === "complete" && doc.location.href !== "about:blank") installer();
  }, [installer]);

  // Le brouillon ou la version publiée change (saisie dans un champ, « Tout
  // annuler », publication) : la page suit.
  useEffect(() => {
    const doc = cadre.current?.contentDocument;
    if (doc && charge) brancher(doc);
  }, [brouillon, publies, index, charge, brancher]);

  // Changement de rubrique dans le sommaire : on change de page si besoin, et
  // le pied de page se met sous les yeux quand c'est lui qu'on vient modifier.
  useEffect(() => {
    const fenetre = cadre.current?.contentWindow;
    if (!fenetre || !charge) return;
    if (fenetre.location.pathname !== url) {
      setCharge(false);
      fenetre.location.assign(url);
      return;
    }
    const doc = fenetre.document;
    if (cle === "pied") doc.querySelector("footer")?.scrollIntoView({ block: "start" });
    else if (CLES_COMMUNES.includes(cle)) fenetre.scrollTo({ top: 0 });
    // `charge` est volontairement absent : ce défilement répond au sommaire,
    // pas à la fin d'un chargement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, cle]);

  return (
    <div className="relative h-[calc(100dvh-12.5rem)] min-h-[30rem] overflow-hidden rounded-lg border border-dark-chocolate/15 bg-white">
      <iframe
        ref={cadre}
        src={adresseInitiale}
        title="Aperçu de la page"
        onLoad={installer}
        className="absolute inset-0 block h-full w-full border-0"
      />
      {charge ? null : (
        <div
          role="status"
          className="absolute inset-0 grid place-items-center bg-linen text-sm text-dark-chocolate/60"
        >
          Chargement de la page…
        </div>
      )}
    </div>
  );
}
