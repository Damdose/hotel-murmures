// POST /api/apercu/mettre-en-ligne : fusionne la branche d'aperçu dans celle du site, Vercel déploie le site.
// Puis l'aperçu est ramené sur le même commit, pour que les deux repartent du même point.
import { estAutorise, estLocal } from "@/lib/admin/auth";
import { actif, APERCU, github, json, memeOrigine, SITE } from "@/lib/apercu";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!actif()) return json({ ok: false }, 404);
  if (!memeOrigine(request)) return json({ ok: false }, 403);
  if (!estAutorise(request.headers)) return json({ ok: false, message: "Session expirée. Reconnectez-vous." }, 401);
  if (estLocal()) return json({ ok: true, message: "En local, rien à mettre en ligne : le fichier est déjà écrit." });
  try {
    const fusion = await github("/merges", {
      method: "POST",
      body: JSON.stringify({ base: SITE, head: APERCU(), commit_message: "Mise en ligne des textes de l’aperçu" }),
    });
    if (fusion.statut === 204) return json({ ok: true, commit: "", message: "Le site est déjà à jour." });
    try {
      await github(`/git/refs/heads/${APERCU()}`, { method: "PATCH", body: JSON.stringify({ sha: fusion.sha }) });
    } catch {
      /* l'aperçu sera repris au prochain enregistrement */
    }
    return json({ ok: true, commit: String(fusion.sha || ""), message: "C’est parti : le site se met à jour dans une minute." });
  } catch (e) {
    if ((e as { statut?: number }).statut === 409) {
      return json({ ok: false, message: "L’aperçu et le site ont divergé : prévenez Heyfuture, rien n’a été mis en ligne." }, 409);
    }
    return json({ ok: false, message: "La mise en ligne a échoué. Réessayez." }, 502);
  }
}
