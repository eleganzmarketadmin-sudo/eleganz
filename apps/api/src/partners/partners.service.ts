import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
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
   *
   * PROMOTION d'un compte existant (7 déc. 2026, retour propriétaire :
   * "quand on veut promouvoir un compte comme partenaire on reçoit le
   * message... cette adresse email a déjà un compte dans eleganz") —
   * remplace le refus systématique de la version précédente. Seul un compte
   * BUYER (acheteur Marketplace "ordinaire", le rôle par défaut qui ne porte
   * aucun accès privilégié à protéger — voir UserRole) peut être promu :
   * son rôle passe à SHOP_PARTNER et une fiche ShopPartner est créée en
   * réutilisant tel quel son identité existante (fullName/email/mot de
   * passe), JAMAIS les valeurs du formulaire ni un nouveau mot de passe —
   * la personne garde son compte, ses accès Marketplace et son mot de passe
   * habituels, elle gagne seulement l'accès partenaire de cette boutique.
   * `dto.phone` ci-dessous n'écrit que la coordonnée commerciale propre à
   * CETTE relation boutique-partenaire (ShopPartner.phone), jamais
   * User.phone. Tout autre rôle existant (déjà propriétaire/staff d'une
   * boutique, livreur, institution, admin) garde un accès qu'on ne peut pas
   * silencieusement remplacer : la création reste refusée, avec un message
   * qui nomme la raison exacte plutôt que le message générique d'avant.
   *
   * Partenaire multi-boutiques (7 déc. 2026, 6ᵉ volet, complément du même
   * jour qui lève la règle "un compte partenaire par boutique") : un compte
   * DÉJÀ SHOP_PARTNER d'une AUTRE boutique n'est plus refusé — une nouvelle
   * fiche ShopPartner est simplement ajoutée pour CETTE boutique (son rôle
   * est déjà SHOP_PARTNER, rien à changer dessus). Seul le cas où ce même
   * compte est déjà partenaire de CETTE boutique précise reste un refus
   * (ShopPartner.@@unique([shopId, userId])) — on ne duplique jamais une
   * relation déjà existante.
   */
  async create(shopId: string, dto: CreateShopPartnerDto) {
    const existant = await this.prisma.user.findFirst({ where: { email: dto.email } });

    if (existant) {
      if (existant.role !== UserRole.BUYER && existant.role !== UserRole.SHOP_PARTNER) {
        throw new ConflictException(this.messageRefusPromotion(existant.role));
      }

      if (existant.role === UserRole.SHOP_PARTNER) {
        const dejaPartenaireIci = await this.prisma.shopPartner.findFirst({
          where: { shopId, userId: existant.id },
          select: { id: true },
        });
        if (dejaPartenaireIci) {
          throw new ConflictException(
            "Ce compte est déjà partenaire d'affaires de cette boutique — modifiez sa fiche existante plutôt que d'en créer une nouvelle.",
          );
        }
      }

      const partenaire = await this.prisma.$transaction(async (tx) => {
        if (existant.role === UserRole.BUYER) {
          await tx.user.update({ where: { id: existant.id }, data: { role: UserRole.SHOP_PARTNER } });
        }
        return tx.shopPartner.create({
          data: {
            shopId,
            userId: existant.id,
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

      return { partenaire, motDePasseTemporaire: null, compteExistantPromu: true };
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

    return { partenaire, motDePasseTemporaire: motDePasse, compteExistantPromu: false };
  }

  /**
   * Message de refus de promotion, par rôle existant — nomme la raison
   * exacte plutôt que le message générique d'avant ce correctif (7 déc.
   * 2026). N'est plus jamais appelée pour SHOP_PARTNER depuis le 6ᵉ volet du
   * même jour (un compte déjà partenaire d'une autre boutique est désormais
   * accepté — voir create() ci-dessus, qui gère ce cas séparément avec son
   * propre message, spécifique à "déjà partenaire de CETTE boutique").
   */
  private messageRefusPromotion(role: UserRole): string {
    switch (role) {
      case UserRole.SHOP_OWNER:
      case UserRole.SHOP_STAFF:
        return "Un compte ELEGANZ existe déjà avec cet email, en tant que propriétaire ou membre d'équipe d'une boutique — impossible de le promouvoir partenaire sans lui faire perdre cet accès. Contactez le support ELEGANZ pour étudier ce cas.";
      case UserRole.DRIVER:
        return "Un compte ELEGANZ existe déjà avec cet email, en tant que livreur — impossible de le promouvoir partenaire sans lui faire perdre cet accès. Contactez le support ELEGANZ pour étudier ce cas.";
      case UserRole.INSTITUTION_STAFF:
        return "Un compte ELEGANZ existe déjà avec cet email, en tant que membre d'une institution financière partenaire — impossible de le promouvoir partenaire sans lui faire perdre cet accès. Contactez le support ELEGANZ pour étudier ce cas.";
      default:
        return "Un compte ELEGANZ existe déjà avec cet email, avec un rôle qui ne peut pas être promu automatiquement en partenaire. Contactez le support ELEGANZ pour étudier ce cas.";
    }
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
   * Profils du partenaire connecté, pour le portail partenaire (GET
   * /partner-portal/me) — un compte peut désormais être partenaire de
   * PLUSIEURS boutiques à la fois (7 déc. 2026, 6ᵉ volet), donc ce n'est
   * plus un profil unique mais la LISTE de toutes ses relations partenaire,
   * résolue depuis le compte connecté, jamais depuis un paramètre d'URL
   * (même principe que InstitutionPortalService.monProfil). Inclut aussi les
   * relations suspendues (`active: false`) plutôt que de les filtrer ici :
   * le front doit pouvoir afficher "accès suspendu" boutique par boutique
   * dans son sélecteur, jamais les faire disparaître silencieusement (une
   * personne partenaire de 2 boutiques et suspendue d'une seule doit encore
   * pouvoir travailler avec l'autre).
   */
  async mesProfils(userId: string) {
    const profils = await this.prisma.shopPartner.findMany({
      where: { userId },
      select: {
        ...SELECTION_PARTENAIRE,
        shop: { select: { id: true, name: true, slug: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    if (profils.length === 0) {
      throw new NotFoundException("Aucun profil partenaire d'affaires pour ce compte.");
    }
    return profils;
  }
}
