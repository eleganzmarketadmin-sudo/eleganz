import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from "class-validator";

export class OrderItemDto {
  @IsString()
  variantId!: string;

  @IsInt()
  @IsPositive()
  quantity!: number;

  // Paiement échelonné (26 nov. 2026) — l'acheteur signale, LIGNE PAR
  // LIGNE, qu'il veut payer CET article en tranches plutôt que maintenant
  // (cash/mobile money). N'a d'effet que si l'article (son Product) a
  // activé l'option ET que l'interrupteur global PlatformSettings.
  // paiementEchelonneActivePlateforme est aussi actif — sinon
  // OrdersService.createOrder refuse la commande (voir le commentaire
  // détaillé là-bas). `undefined`/`false` = ligne payée normalement, comme
  // avant ce chantier.
  @IsOptional()
  @IsBoolean()
  paiementEchelonne?: boolean;
}

export class CreateOrderDto {
  // Le panier peut contenir des articles de plusieurs boutiques (prompt §48) —
  // c'est OrdersService qui les répartit en sous-commandes par boutique.
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items!: OrderItemDto[];

  // Coordonnées de livraison (prompt du 12 oct. 2026) — permettent à la
  // boutique de joindre le client et d'organiser la livraison. Aucun champ
  // n'est obligatoire côté validation : certains acheteurs n'ont qu'un
  // numéro, d'autres préfèrent tout détailler — mieux vaut enregistrer ce
  // qui est fourni que de bloquer la commande.
  @IsOptional()
  @IsString()
  @MaxLength(40)
  buyerWhatsapp?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  buyerPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  deliveryCommune?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  deliveryQuartier?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  deliveryAvenue?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  deliveryRepere?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  deliveryNote?: string;

  // Intention de paiement à la livraison (demande du 10 nov. 2026, point 4)
  // — le paiement en ligne n'existe pas encore (voir cmd_notePaiement côté
  // front) : ce champ capture seulement ce que l'acheteur prévoit de faire
  // à la remise de la commande (espèces, ou virement mobile money une fois
  // sur place), pour que la boutique/le livreur sache à quoi s'attendre.
  // Jamais de montant prélevé ici — voir OrdersService.createOrder, qui crée
  // un OrderPayment `confirmed: false`, uniquement informatif tant qu'aucune
  // passerelle de paiement n'est branchée.
  @IsOptional()
  @IsIn(["CASH", "MOBILE_MONEY"])
  paymentMethod?: "CASH" | "MOBILE_MONEY";

  // Commentaire à une demande de facture proforma (7 déc. 2026, 4ᵉ volet du
  // prompt : "ajouter une option commentaire à la demande de proforma") —
  // distinct de deliveryNote ci-dessus (qui reste une note de livraison
  // générale, déjà utilisée par toute commande, pas seulement les
  // proforma) : un mot pour la boutique sur CETTE demande précise
  // (conditions souhaitées, référence interne du partenaire...). Lu
  // UNIQUEMENT par OrdersService.createProformaRequest — createOrder
  // l'ignore silencieusement s'il est envoyé par erreur sur un achat direct.
  @IsOptional()
  @IsString()
  @MaxLength(500)
  proformaComment?: string;
}
