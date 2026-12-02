// GET /api/apercu/textes?page=/hotel : les textes que cette page peut montrer, tels qu'ils sont sur la branche d'aperçu.
import { estAutorise } from "@/lib/admin/auth";
import { lire } from "@/lib/admin/depot";
import { actif, json, segmentsDe } from "@/lib/apercu";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!actif()) return json({ ok: false }, 404);
  if (!estAutorise(request.headers)) return json({ ok: false, message: "Session expirée." }, 401);
  const page = new URL(request.url).searchParams.get("page") || "/";
  const { textes } = await lire();
  // envelopper: false : React tient la page, on ne glisse aucune balise dans ses éléments.
  return json({ ok: true, page, envelopper: false, segments: segmentsDe(textes as never, page) });
}
