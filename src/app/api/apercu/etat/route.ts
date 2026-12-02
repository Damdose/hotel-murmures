// GET /api/apercu/etat : ce que la barre doit montrer. Public : dit seulement si l'aperçu est modifiable ici.
import { estAutorise, estLocal } from "@/lib/admin/auth";
import { actif, APERCU, github, json, SITE } from "@/lib/apercu";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!actif()) return json({ ok: true, actif: false });
  const connecte = estAutorise(request.headers);
  let attente = 0;
  if (connecte && !estLocal()) {
    try {
      attente = Number((await github(`/compare/${SITE}...${APERCU()}`)).ahead_by) || 0;
    } catch {
      attente = 0;
    }
  }
  return json({ ok: true, actif: true, local: estLocal(), connecte, version: process.env.VERCEL_GIT_COMMIT_SHA || "", attente });
}
