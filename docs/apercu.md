# L'aperçu modifiable (commenter, modifier les textes, mettre en ligne)

Documentation vivante. Créée le 02/12/2026. Même système que Heavenstay (`~/heavenstay/docs/apercu.md`) ; `public/apercu.js` est
le même fichier des deux côtés.

Damien, 02/12 : « donner la possibilité de commenter et modifier les textes sur leur site à eux », « une vraie preview »,
« pas un CMS », « que ça pushe et déploie de leur côté ».

## Ce que ça fait

L'équipe de l'hôtel travaille sur **l'aperçu** (https://hotel-murmures-apercu.vercel.app, branche `apercu`). En bas de l'écran :

| Commande | Ce qu'elle fait |
|---|---|
| **Commentaires** | on touche un élément, on écrit une demande : elle arrive dans le CRM (Tickets clients, porte de Murmures) |
| **Textes** | on clique un texte de la page et on le réécrit sur place (mot de passe de l'équipe, session de 12 h) |
| **Enregistrer · n** | commite `src/contenu/textes.json` sur `apercu` ; Vercel redéploie l'aperçu ; la page se recharge. Le site ne bouge pas |
| **Mettre en ligne** | fusionne `apercu` dans `main` : Vercel déploie hotelmurmures.com |

Sur hotelmurmures.com, rien ne s'affiche : `/api/apercu/etat` y répond « inactif ». L'ancien éditeur `/admin` reste en place.

## Les pièces

| Pièce | Rôle |
|---|---|
| `public/apercu.js`, `public/apercu.css` | la barre et la saisie sur la page ; charge aussi les commentaires (`data-retours` = jeton de la porte) |
| `public/commentaires.js`, `public/commentaires.css` | la barre « Commentaires » (même dessin que Heavenstay) |
| `src/lib/apercu.ts` | actif ou non, GitHub, les textes qu'une page peut montrer (sa rubrique + global, menu, pied) |
| `src/app/api/apercu/*` | `etat`, `session` (même cookie que /admin), `textes`, `enregistrer`, `mettre-en-ligne` |

Un texte sur plusieurs lignes reste modifiable dans `/admin` seulement.

## Réglages (Vercel, projet `hotel-murmures`, environnement Preview, branche `apercu`)

`GITHUB_TOKEN` · `ADMIN_PASSWORD` (le même qu'en production) · `ADMIN_SECRET` · `GITHUB_BRANCH=apercu`.
La protection Vercel des aperçus est coupée sur ce projet (02/12) : l'adresse d'aperçu s'ouvre sans compte Vercel.

## Garde-fous

- Actif seulement sur le déploiement de la branche d'aperçu (`VERCEL_ENV=preview`, `VERCEL_GIT_COMMIT_REF=apercu`) ou en local.
- Écriture : session, même origine, chaque texte doit encore être celui vu à l'écran, `valider()` sur le fichier entier.
- On pousse le code sur `main` ; l'aperçu le reprend seul au prochain enregistrement. Ne jamais forcer la branche `apercu`.

## Journal

- **02/12/2026** : création. En local : 356 des 437 textes des 6 pages se modifient sur la page.
