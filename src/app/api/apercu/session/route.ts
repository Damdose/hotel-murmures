// POST /api/apercu/session { motDePasse } ouvre la session (même cookie que /admin, 12 h) · DELETE la ferme.
import { estLocal, motDePasseValide, poserCookie, retirerCookie } from "@/lib/admin/auth";
import { actif, json, memeOrigine } from "@/lib/apercu";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!actif()) return json({ ok: false }, 404);
  if (!memeOrigine(request)) return json({ ok: false }, 403);
  if (estLocal()) return json({ ok: true });
  let motDePasse = "";
  try {
    motDePasse = String(((await request.json()) as { motDePasse?: string }).motDePasse ?? "");
  } catch {
    return json({ ok: false }, 400);
  }
  await new Promise((r) => setTimeout(r, 600)); // une tentative par seconde au plus
  if (!motDePasseValide(motDePasse)) return json({ ok: false, message: "Mot de passe incorrect." }, 401);
  return new Response(JSON.stringify({ ok: true }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Set-Cookie": poserCookie() },
  });
}

export async function DELETE() {
  return new Response(JSON.stringify({ ok: true }), {
    headers: { "Content-Type": "application/json", "Set-Cookie": retirerCookie() },
  });
}
