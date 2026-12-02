// POST /api/apercu/enregistrer { modifs: [{ id, avant, apres }] } : écrit les textes dans l'APERÇU (un commit sur sa
// branche, Vercel le redéploie). Le site public ne bouge pas.
import { estAutorise, estLocal } from "@/lib/admin/auth";
import { ecrire, lire } from "@/lib/admin/depot";
import { valider } from "@/lib/admin/validation";
import { actif, APERCU, ecrireChemin, github, json, lireChemin, memeOrigine, ranger, SITE } from "@/lib/apercu";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Modif = { id?: unknown; avant?: unknown; apres?: unknown };

export async function POST(request: Request) {
  if (!actif()) return json({ ok: false }, 404);
  if (!memeOrigine(request)) return json({ ok: false }, 403);
  if (!estAutorise(request.headers)) {
    return json({ ok: false, message: "Session expirée. Reconnectez-vous, vos textes sont conservés." }, 401);
  }
  let modifs: Modif[] = [];
  try {
    modifs = ((await request.json()) as { modifs?: Modif[] }).modifs ?? [];
  } catch {
    return json({ ok: false, message: "Demande illisible." }, 400);
  }
  if (!Array.isArray(modifs) || !modifs.length || modifs.length > 300) return json({ ok: false, message: "Rien à enregistrer." }, 400);

  // Le code du site a pu avancer (une retouche de Heyfuture) : l'aperçu le reprend avant d'écrire.
  if (!estLocal()) {
    try {
      await github("/merges", { method: "POST", body: JSON.stringify({ base: APERCU(), head: SITE, commit_message: "Aperçu : reprise du site" }) });
    } catch (e) {
      const statut = (e as { statut?: number }).statut;
      if (statut === 409) return json({ ok: false, message: "L’aperçu et le site ont divergé : prévenez Heyfuture, vos textes sont conservés." }, 409);
      return json({ ok: false, message: "L’enregistrement a échoué. Vos textes sont conservés : réessayez." }, 502);
    }
  }

  const { textes: actuels } = await lire();
  let suivants = actuels as Parameters<typeof ecrireChemin>[0];
  for (const m of modifs) {
    const id = String(m.id ?? "");
    const present = lireChemin(actuels, id);
    if (typeof present !== "string" || typeof m.apres !== "string") return json({ ok: false, message: "Demande illisible." }, 400);
    if (present !== m.avant) {
      return json({ ok: false, message: "La page a changé depuis votre saisie : rechargez-la, vos textes sont conservés." }, 409);
    }
    const apres = ranger(m.apres);
    if (!apres || apres.length > 4000) return json({ ok: false, message: "Un texte est vide ou trop long." }, 400);
    suivants = ecrireChemin(suivants, id.split("."), apres);
  }

  const verdict = valider(suivants, actuels);
  if (!verdict.ok) return json({ ok: false, message: verdict.message }, 400);
  const n = modifs.length;
  const resultat = await ecrire(verdict.valeur, `Textes (aperçu) : ${n} modification${n > 1 ? "s" : ""}`);
  if (!resultat.ok) return json({ ok: false, message: resultat.message }, 502);
  return json({
    ok: true,
    n,
    commit: resultat.commit || "",
    message: `${n} modification${n > 1 ? "s" : ""} enregistrée${n > 1 ? "s" : ""}. L’aperçu se met à jour dans une minute.`,
  });
}
