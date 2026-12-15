import type { Metadata } from "next";
import { contenu } from "@/contenu";
import { PageLegale } from "@/components/PageLegale";

const page = contenu.confidentialite;

export const metadata: Metadata = {
  title: page.referencement.titre,
  description: page.referencement.description,
};

export default function PolitiqueConfidentialitePage() {
  return <PageLegale titre={page.titre} sections={page.sections} />;
}
