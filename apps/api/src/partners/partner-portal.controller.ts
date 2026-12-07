import { Controller, Get, UseGuards } from "@nestjs/common";
import { PartnersService } from "./partners.service";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CurrentUser } from "../auth/current-user.decorator";
import type { AuthenticatedUser } from "../auth/jwt-auth.guard";

// Portail partenaires d'affaires (7 déc. 2026, 4ᵉ volet) — /me reste
// volontairement hors PartnerMembershipGuard (même convention que
// /institution-portal/me) : un partenaire doit pouvoir consulter son propre
// statut même suspendu, sans deviner un 403 muet. Le reste de son parcours
// (catalogue, panier, commande, proforma, messagerie) réutilise tel quel les
// routes déjà existantes de la Marketplace (/marketplace/orders*,
// /messagerie/conversations/boutique/:shopId) — déjà génériques par
// buyerId, aucune route dédiée n'était nécessaire pour elles.
@Controller("partner-portal")
@UseGuards(JwtAuthGuard)
export class PartnerPortalController {
  constructor(private readonly partners: PartnersService) {}

  // Multi-boutiques (7 déc. 2026, 6ᵉ volet) — renvoie désormais la LISTE de
  // toutes les boutiques dont ce compte est partenaire (un compte peut
  // l'être de plusieurs à la fois), jamais un profil unique : voir
  // PartenaireShell.tsx côté front, qui choisit la boutique courante parmi
  // cette liste (sélecteur de boutique + mémorisation locale) plutôt que de
  // supposer qu'il n'y en a qu'une.
  @Get("me")
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.partners.mesProfils(user.id);
  }
}
