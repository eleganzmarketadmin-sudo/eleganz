import { CartProvider } from "../lib/cart-context";

// Portail partenaires d'affaires (7 déc. 2026, 4ᵉ volet) — CartProvider
// n'est sinon monté que par marketplace/layout.tsx (panier Marketplace
// grand public) ; un partenaire passe lui aussi par /partenaire/panier et
// /partenaire/commande, donc ce sous-arbre a besoin du même contexte.
// PartenaireShell (montée par chaque page, pas ici) porte déjà son propre
// en-tête/pied de page — ce layout ne fait que brancher le panier.
export default function PartenaireLayout({ children }: { children: React.ReactNode }) {
  return <CartProvider>{children}</CartProvider>;
}
