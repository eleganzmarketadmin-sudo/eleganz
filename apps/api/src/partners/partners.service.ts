import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import * as bcrypt from "bcryptjs";
import * as crypto from "crypto";
import { UserRole } from "@eleganz/database";
import { PrismaService } from "../prisma/prisma.service";
import { CreateShopPartnerDto, ResetShopPartnerPasswordDto, UpdateShopPartnerDto } from "./dto/partner.dto";

const SELECTION_PARTENAIRE = {
  id: true,
  shopId: true,
  companyName: true,
  nature: true,
  phone: true,
  whatsapp: true,
  active: true,
  paymentTermsDays: true,
  notes: true,
  createdAt: true,
  user: { select: { id: true, fullName: true, email: true } },
};

/**
 * Partenaires d'affaires d'une boutique (7 déc. 2026, 4ᵉ volet) — voir le
 * commentaire sur ShopPartner dans schema.prisma. Service volontairement
 * séparé de ShopsService (comme InstitutionStaffService l'est de
 * ShopsService) : la création mêle gestion de compte (mot de passe généré)
 * et fiche boutique, un périmètre assez distinct pour mériter son propre
 * fichier plutôt que d'alourdir encore shops.service.ts.
 */
@Injectable()
export class PartnersService {
  constructor(private readonly prisma: PrismaService) {}

  listForShop(shopId: string) {
    return this.prisma.shopPartner.findMany({
      where: { shopId },
      select: SELECTION_PARTENAIRE,
      orderBy: { createdAt: "desc" },
    });
  }

  /**
   * Crée directement le partenaire — pas d'invitation à deux temps (voir le
   * commentaire sur UserRole.SHOP_PARTNER) : un compte ELEGANZ est créé à la
   * volée si l'email ne correspond à aucun compte existant, avec un mot de
   * passe généré (jamais stocké en clair, renvoyé UNE SEULE fois dans la
   * réponse — même convention que AdminUsersService.resetPassword) pour que
   * la boutique le transmette elle-même (ex. par WhatsApp) à son partenaire.
   * Si l'email correspond déjà à un compte ELEGANZ, la création est refusée
   * plutôt que de réutiliser ce compte : rattacher un compte existant à un
   * rôle qu'il n'a pas choisi (et dont on ne connaît pas le mot de passe)
   * dépasserait le périmètre de cette première version.
   */
  async create(shopId: string, dto: CreateShopPartnerDto) {
    const existant = await this.prisma.user.findFirst({ where: { email: dto.email } });
    if (existant) {
      throw new ConflictException(
        "Un compte ELEGANZ existe déjà avec cet email — contactez le support ELEGANZ pour rattacher ce compte à votre boutique.",
      );
    }

    const motDePasse = crypto.randomBytes(6).toString("base64url");
    const passwordHash = await bcrypt.hash(motDePasse, 10);

    const partenaire = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email,
          phone: dto.phone,
          passwordHash,
          fullName: dto.fullName,
          role: UserRole.SHOP_PARTNER,
        },
      });
      return tx.shopPartner.create({
        data: {
          shopId,
          userId: user.id,
          companyName: dto.companyName,
          nature: dto.nature,
          phone: dto.phone,
          whatsapp: dto.whatsapp,
          paymentTermsDays: dto.paymentTermsDays,
          notes: dto.notes,
        },
        select: SELECTION_PARTENAIRE,
      });
    });

    return { partenaire, motDePasseTemporaire: motDePasse };
  }

  async update(shopId: string, partnerId: string, dto: UpdateShopPartnerDto) {
    // findFirstOrThrow avec shopId : empêche une boutique de modifier la
    // fiche partenaire d'une autre boutique en devinant un id (même garde
    // que ShopsService.updateShopDriver).
    await this.prisma.shopPartner.findFirstOrThrow({ where: { id: partnerId, shopId } });
    return this.prisma.shopPartner.update({
      where: { id: partnerId },
      data: dto,
      select: SELECTION_PARTENAIRE,
    });
  }

  /**
   * Réinitialise le mot de passe du partenaire (il a pu perdre celui généré
   * à sa création, jamais stocké en clair) — même mécanique que
   * AdminUsersService.resetPassword.
   */
  async resetPassword(shopId: string, partnerId: string, dto: ResetShopPartnerPasswordDto) {
    const partenaire = await this.prisma.shopPartner.findFirstOrThrow({ where: { id: partnerId, shopId } });
    const motDePasse = dto.newPassword ?? crypto.randomBytes(6).toString("base64url");
    const passwordHash = await bcrypt.hash(motDePasse, 10);
    await this.prisma.user.update({ where: { id: partenaire.userId }, data: { passwordHash } });
    return { motDePasseTemporaire: dto.newPassword ? undefined : motDePasse };
  }

  /**
   * Profil du partenaire connecté, pour le portail partenaire (GET
   * /partner-portal/me) — résout "ma boutique" depuis le compte connecté,
   * jamais depuis un paramètre d'URL (même principe que
   * InstitutionPortalService.monProfil).
   */
  async monProfil(userId: string) {
    const partenaire = await this.prisma.shopPartner.findUnique({
      where: { userId },
      select: {
        ...SELECTION_PARTENAIRE,
        shop: { select: { id: true, name: true, slug: true } },
      },
    });
    if (!partenaire) {
      throw new NotFoundException("Aucun profil partenaire d'affaires pour ce compte.");
    }
    if (!partenaire.active) {
      throw new ForbiddenException("Votre accès partenaire a été suspendu par la boutique.");
    }
    return partenaire;
  }
}
