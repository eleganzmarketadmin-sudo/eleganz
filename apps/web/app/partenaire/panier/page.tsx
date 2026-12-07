"use client";

import Link from "next/link";
import { PartenaireShell } from "../PartenaireShell";
import { useCart } from "../../lib/cart-context";
import { formatMoney } from "../../lib/money";
import { useLocale } from "../../lib/i18n/LocaleContext";
import { ChampQuantite } from "../../components/ChampQuantite";
import styles from "./page.module.css";

function PanierContent() {
  const { t } = useLocale();
  const { lignes, modifierQuantite, retirer, total, devise } = useCart();

  if (lignes.length === 0) {
    return (
      <div className={styles.cadre}>
        <h1 className={styles.titre}>{t("pshell_nav_panier")}</h1>
        <p className={styles.messageVide}>
          {t("panier_vide")} <Link href="/partenaire/catalogue">{t("pshell_nav_catalogue")}</Link>.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.cadre}>
      <h1 className={styles.titre}>{t("pshell_nav_panier")}</h1>

      {lignes.map((l) => (
        <div className={styles.ligne} key={l.variantId}>
          <div className={styles.nom}>
            {l.productName}
            {(l.size || l.color) && ` — ${[l.size, l.color].filter(Boolean).join(" · ")}`}
          </div>
          <ChampQuantite
            min={1}
            max={l.stockDisponible}
            value={l.quantity}
            onChange={(qte) => modifierQuantite(l.variantId, qte)}
          />
          <span className={styles.montant}>{formatMoney(l.quantity * l.unitPrice, l.currency)}</span>
          <button className={styles.retirer} onClick={() => retirer(l.variantId)}>
            ✕
          </button>
        </div>
      ))}

      <div className={styles.total}>
        <span>{t("panier_total")}</span>
        <span className="chiffre">{formatMoney(total, devise)}</span>
      </div>

      <Link href="/partenaire/commande" className={styles.bouton}>
        {t("panier_passerCommande")}
      </Link>
    </div>
  );
}

export default function PanierPartenairePage() {
  return (
    <PartenaireShell>
      <PanierContent />
    </PartenaireShell>
  );
}
