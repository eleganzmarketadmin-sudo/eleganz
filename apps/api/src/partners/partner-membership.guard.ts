import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthenticatedUser } from "../auth/jwt-auth.guard";

// À utiliser APRÈS JwtAuthGuard, sur toute route du portail partenaires
// (7 déc. 2026) donnant accès à un contenu réel — même principe que
// InstitutionMembershipGuard : un compte ELEGANZ n'est partenaire que d'UNE
// SEULE boutique (ShopPartner.userId @unique), donc ce guard résout "ma
// boutique" depuis le JWT et l'attache à la requête
// (`request.partnerShopId`/`request.partnerId`, lus ensuite via
// @CurrentPartnerShopId()/@CurrentPartnerId()) plutôt que depuis un
// paramètre d'URL.
@Injectable()
export class PartnerMembershipGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user: AuthenticatedUser; partnerShopId?: string; partnerId?: string }>();

    const partenaire = await this.prisma.shopPartner.findUnique({
      where: { userId: request.user.id },
      select: { id: true, shopId: true, active: true },
    });
    if (!partenaire?.active) {
      throw new ForbiddenException("Vous n'avez pas accès au portail partenaires.");
    }

    request.partnerShopId = partenaire.shopId;
    request.partnerId = partenaire.id;
    return true;
  }
}
