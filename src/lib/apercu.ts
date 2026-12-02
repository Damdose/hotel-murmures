// L'aperçu modifiable (02/12/2026). Doc : docs/apercu.md.
//
// Deux temps, sans écran d'administration : sur l'APERÇU (branche `apercu`, adresse à part), la barre du bas permet de
// réécrire un texte sur la page (`public/apercu.js`) ; « Enregistrer » commite `textes.json` sur la branche d'aperçu, Vercel
// la redéploie ; « Mettre en ligne » fusionne l'aperçu dans `main`, Vercel déploie le site.
//
// Fermé par défaut : hors du déploiement de la branche d'aperçu (ou du poste local), ces routes répondent « inactif ».

import { estLocal } from "@/lib/admin/auth";
import { PAGES } from "@/contenu/plan";

export const DEPOT = () => process.env.GITHUB_REPO || "Damdose/hotel-murmures";
export const SITE = "main";
export const APERCU = () => process.env.GITHUB_BRANCH || "";

/** Vrai seulement sur le déploiement de la branche d'aperçu, ou en local. */
export const actif = (): boolean =>
  estLocal() ||
  (!!APERCU() &&
    APERCU() !== SITE &&
    process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_GIT_COMMIT_REF === APERCU());

export async function github(route: string, init: RequestInit = {}) {
  const jeton = process.env.GITHUB_TOKEN;
  if (!jeton) throw Object.assign(new Error("GITHUB_TOKEN manquant"), { statut: 500 });
  const res = await fetch(`https://api.github.com/repos/${DEPOT()}${route}`, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${jeton}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "murmures-apercu",
    },
  });
  if (res.status === 204) return { statut: 204 } as Record<string, unknown>;
  const brut = await res.text();
  if (!res.ok) throw Object.assign(new Error(`GitHub ${route} → ${res.status}`), { statut: res.status });
  return { ...(JSON.parse(brut) as Record<string, unknown>), statut: res.status };
}

/** Une requête d'écriture vient-elle de la page elle-même ? */
export function memeOrigine(request: Request): boolean {
  const origine = request.headers.get("origin");
  if (!origine) return true;
  try {
    return new URL(origine).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export const json = (corps: unknown, statut = 200) =>
  Response.json(corps, { status: statut, headers: { "Cache-Control": "no-store" } });

/* ── Les textes d'une page ─────────────────────────────────────────────── */

type Noeud = string | Noeud[] | { [cle: string]: Noeud };

/** Les rubriques montrées sur toutes les pages, et la zone de la page où elles s'affichent. */
const ZONES: Record<string, string> = { global: "", navigation: "navigation", pied: "pied" };

/** La rubrique « de page » servie à cette adresse (`/hotel` → `hotel`), ou null (pages légales). */
function rubriqueDe(chemin: string): string | null {
  const propre = chemin.replace(/\/+$/, "") || "/";
  const page = PAGES.find((p) => p.url === propre && !(p.cle in ZONES));
  return page ? page.cle : null;
}

function feuilles(noeud: Noeud, chemin: string, sortie: [string, string][]) {
  if (typeof noeud === "string") sortie.push([chemin, noeud]);
  else if (Array.isArray(noeud)) noeud.forEach((n, i) => feuilles(n, `${chemin}.${i}`, sortie));
  else for (const [cle, n] of Object.entries(noeud)) feuilles(n, `${chemin}.${cle}`, sortie);
  return sortie;
}

/**
 * Les textes que la page peut montrer : ceux de sa rubrique et des rubriques communes. Un texte sur plusieurs lignes
 * reste dans l'ancien éditeur (/admin) : la saisie sur la page n'en garde qu'une.
 */
export function segmentsDe(textes: Record<string, Noeud>, chemin: string) {
  const rubrique = rubriqueDe(chemin);
  const cles = [...Object.keys(ZONES), ...(rubrique ? [rubrique] : [])];
  return cles.flatMap((cle) =>
    feuilles(textes[cle] ?? "", cle, [])
      .filter(([, v]) => v.trim() && !v.includes("\n"))
      .map(([id, texte]) => ({ id, texte, zone: cle in ZONES ? ZONES[cle] : "page" })),
  );
}

/** Le texte saisi, rangé comme dans le navigateur : une ligne, sans blanc au bord. */
export const ranger = (t: string) =>
  String(t)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();

export function lireChemin(racine: unknown, chemin: string): unknown {
  return chemin.split(".").reduce<unknown>(
    (n, s) => (n && typeof n === "object" ? (n as Record<string, unknown>)[s] : undefined),
    racine,
  );
}

export function ecrireChemin(racine: Noeud, segments: string[], valeur: string): Noeud {
  if (!segments.length) return valeur;
  const [tete, ...reste] = segments;
  if (Array.isArray(racine)) {
    const copie = [...racine];
    copie[Number(tete)] = ecrireChemin(copie[Number(tete)], reste, valeur);
    return copie;
  }
  const objet = racine as Record<string, Noeud>;
  return { ...objet, [tete]: ecrireChemin(objet[tete], reste, valeur) };
}
