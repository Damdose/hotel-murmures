// Les pages légales (mentions, confidentialité, conditions d'utilisation), lues dans `textes.json`.
//
// Chaque ligne est un élément à part, sans lien ni gras : l'aperçu modifiable ne reconnaît qu'un texte seul dans son
// élément, et l'éditeur /admin/textes peut ajouter ou retirer des lignes et des rubriques. Une ligne qui commence par
// « • » s'affiche en retrait, puce comprise : le texte à l'écran reste celui du fichier, mot pour mot.

import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export type Rubrique = { titre: string; lignes: string[] };

export function PageLegale({ titre, sections }: { titre: string; sections: Rubrique[] }) {
  return (
    <div className="flex min-h-screen flex-col items-center overflow-x-hidden bg-linen">
      <Navbar />
      <main className="w-full max-w-screen-md px-6 pb-24 pt-32 md:px-10 md:pt-40">
        <h1 className="mb-12 font-serif text-4xl font-light text-dark-chocolate md:text-5xl">{titre}</h1>
        <div className="flex flex-col gap-10 text-base leading-7 text-dark-chocolate/80">
          {sections.map((section, i) => (
            <section key={i}>
              <h2 className="mb-4 text-xl font-medium text-dark-chocolate">{section.titre}</h2>
              <div className="flex flex-col gap-1">
                {section.lignes
                  .filter((ligne) => ligne.trim())
                  .map((ligne, j) => (
                    <p key={j} className={ligne.startsWith("•") ? "pl-5 -indent-3" : undefined}>
                      {ligne}
                    </p>
                  ))}
              </div>
            </section>
          ))}
        </div>
      </main>
      <Footer />
    </div>
  );
}
