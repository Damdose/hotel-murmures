// Les textes actuels, pour remplir l'éditeur.

import { estAutorise, refus } from "@/lib/admin/auth";
import { lire } from "@/lib/admin/depot";
import textesEmbarques from "@/contenu/textes.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!estAutorise(request.headers)) {
    return refus("Session expirée. Reconnectez-vous.");
  }

  const { textes, origine } = await lire();

  // `affiches` : ce que les pages servies montrent en ce moment. En ligne, c'est
  // la copie figée au dernier déploiement, qui peut avoir une publication de
  // retard sur la branche ; l'aperçu s'en sert pour reconnaître les textes.
  const affiches = origine === "disque" ? textes : textesEmbarques;
  return Response.json({ ok: true, textes, origine, affiches });
}
