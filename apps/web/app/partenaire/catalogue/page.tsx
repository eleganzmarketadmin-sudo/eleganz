"use client";

import { useEffect, useState } from "react";
import { PartenaireShell } from "../PartenaireShell";
import { api } from "../../lib/api";
import { useCart } from "../../lib/cart-context";
import { formatMoney } from "../../lib/money";
import { useLocale } from "../../lib/i18n/LocaleContext";
import styles from "./page.module.css";

interface Variant {
  id: string;
  sellPrice: string;
  compareAtPrice?: string | null;
  currency: string;
  stockQty: number;
  size?: string | null;
  color?: string | null;
}

interface Produit {
  id: string;
  name: string;
  images: string[];
  shop: { id: string; name: string };
  variants: Variant[];
}

// Catalogue du portail partenaires (7 déc. 2026, 4ᵉ volet — "accès aux
// produits vendus") — même endpoint public que la fiche boutique Marketplace
// (/marketplace/products?shopSlug=…), simplement filtré sur LA boutique du
// partenaire (connue via /partner-portal/me, voir PartenaireShell) : un
// partenaire n'a jamais besoin de parcourir d'autres boutiques que la
// sienne. Paiement échelonné (fonctionnalité acheteur grand public,
// indépendante du circuit crédit-partenaire) volontairement absent ici —
// voir ALLOWED_TRANSITIONS_PARTENAIRE dans orders.service.ts : les
// conditions commerciales du partenaire remplacent de toute façon le choix
// de mode de paiement envoyé à la commande.
function CatalogueContent() {
  const { t } = useLocale();
  const { ajouter } = useCart();
  const [shopSlug, setShopSlug] = useState<string | null>(null);
  const [shopName, setShopName] = useState("");
  const [produits, setProduits] = useState<Produit[]>([]);
  const [chargement, setChargement] = useState(true);
  const [quantites, setQuantites] = useState<Record<string, number>>({});
  const [ajoutes, setAjoutes] = useState<Record<string, boolean>>({});

  useEffect(() => {
    api
      .get<{ shop: { slug: string; name: string } }>("/partner-portal/me")
      .then((p) => {
        setShopSlug(p.shop.slug);
        setShopName(p.shop.name);
      })
      .catch(() => {
        // PartenaireShell affiche déjà l'écran d'erreur si ce profil échoue.
      });
  }, []);

  useEffect(() => {
    if (!shopSlug) return;
    setChargement(true);
    api
      .get<Produit[]>(`/marketplace/products?shopSlug=${shopSlug}`, false)
      .then(setProduits)
      .catch(() => setProduits([]))
      .finally(() => setChargement(false));
  }, [shopSlug]);

  function ajouterAuPanier(produit: Produit, variant: Variant) {
    const quantite = Math.max(1, quantites[variant.id] ?? 1);
    ajouter(
      {
        variantId: variant.id,
        productId: produit.id,
        productName: produit.name,
        shopName,
        size: variant.size,
        color: variant.color,
        basePrice: Number(variant.sellPrice),
        unitPrice: Number(variant.sellPrice),
        currency: variant.currency,
        stockDisponible: variant.stockQty,
        paiementEchelonneActif: false,
      },
      quantite,
    );
    setAjoutes((prev) => ({ ...prev, [variant.id]: true }));
    window.setTimeout(() => setAjoutes((prev) => ({ ...prev, [variant.id]: false })), 2000);
  }

  return (
    <div className={styles.cadre}>
      <h1 className={styles.titre}>{t("pshell_nav_catalogue")}</h1>
      {chargement ? (
        <p className={styles.vide}>{t("commun_chargement")}</p>
      ) : produits.length === 0 ? (
        <p className={styles.vide}>{t("boutique_aucunProduit")}</p>
      ) : (
        <div className={styles.grille}>
          {produits.map((produit) =>
            produit.variants
              .filter((v) => v.stockQty > 0)
              .map((variant) => (
                <div className={styles.carte} key={variant.id}>
                  {produit.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={produit.images[0]} alt={produit.name} className={styles.imageProduit} />
                  ) : (
                    <div className={styles.imageProduit}>{produit.name}</div>
                  )}
                  <div className={styles.nomProduit}>
                    {produit.name}
                    {(variant.size || variant.color) && ` — ${[variant.size, variant.color].filter(Boolean).join(" · ")}`}
                  </div>
                  <div className={styles.prix}>{formatMoney(Number(variant.sellPrice), variant.currency)}</div>
                  <div className={styles.ajouterBloc}>
                    <input
                      type="number"
                      className={styles.qte}
                      min={1}
                      max={variant.stockQty}
                      value={quantites[variant.id] ?? 1}
                      onChange={(e) =>
                        setQuantites((prev) => ({ ...prev, [variant.id]: Number(e.target.value) || 1 }))
                      }
                    />
                    <button className={styles.bouton} onClick={() => ajouterAuPanier(produit, variant)}>
                      {t("produit_ajouterPanier")}
                    </button>
                  </div>
                  {ajoutes[variant.id] && <span className={styles.confirmation}>{t("produit_ajoutePanier")}</span>}
                </div>
              )),
          )}
        </div>
      )}
    </div>
  );
}

export default function CataloguePartenairePage() {
  return (
    <PartenaireShell>
      <CatalogueContent />
    </PartenaireShell>
  );
}
