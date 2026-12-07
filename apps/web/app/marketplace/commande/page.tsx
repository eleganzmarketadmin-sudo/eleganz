"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "../../lib/auth";
import { useCart, type LigneDuPanier } from "../../lib/cart-context";
import { api, ApiError, getToken } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { useLocale } from "../../lib/i18n/LocaleContext";
import styles from "./page.module.css";

interface GroupeEchelonne {
  productId: string;
  productName: string;
  nombreTranches: number;
  tauxInteretPct: number;
  montantCash: number;
  montantTotal: number;
  montantParTranche: number;
}

/**
 * Paiement échelonné (26 nov. 2026) — décision validée avec le propriétaire :
 * chaque article éligible coché garde son PROPRE échéancier dans le même
 * panier (pas de restriction à un seul article à la fois). Les lignes
 * échelonnées d'un même article (plusieurs variantes possibles) fusionnent
 * en un seul groupe, exactement comme OrdersService.createOrder le fera
 * côté serveur — ceci n'est qu'un APERÇU local, les montants définitifs
 * (et leur arrondi) sont calculés et figés par l'API à la création de la
 * commande.
 */
function calculerGroupesEchelonnes(lignes: LigneDuPanier[], choix: Record<string, boolean>): GroupeEchelonne[] {
  const parProduit = new Map<
    string,
    { productName: string; nombreTranches: number; tauxInteretPct: number; montantCash: number }
  >();
  for (const l of lignes) {
    if (!l.paiementEchelonneActif || !choix[l.variantId]) continue;
    const montant = l.quantity * l.unitPrice;
    const existant = parProduit.get(l.productId);
    if (existant) {
      existant.montantCash += montant;
    } else {
      parProduit.set(l.productId, {
        productName: l.productName,
        nombreTranches: l.paiementEchelonneNombreTranches ?? 1,
        tauxInteretPct: l.paiementEchelonneTauxInteretPct ?? 0,
        montantCash: montant,
      });
    }
  }
  return [...parProduit.entries()].map(([productId, g]) => {
    const montantTotal = g.montantCash * (1 + g.tauxInteretPct / 100);
    return {
      productId,
      productName: g.productName,
      nombreTranches: g.nombreTranches,
      tauxInteretPct: g.tauxInteretPct,
      montantCash: g.montantCash,
      montantTotal,
      montantParTranche: montantTotal / g.nombreTranches,
    };
  });
}

interface AdresseEnregistree {
  id: string;
  commune: string | null;
  quartier: string | null;
  avenue: string | null;
  repere: string | null;
  isDefault: boolean;
}

export default function CommandePage() {
  const { user, loading: authLoading } = useAuth();
  const { t } = useLocale();
  const { lignes, total, devise, vider } = useCart();
  const router = useRouter();
  const [enCours, setEnCours] = useState(false);
  // Demande de facture proforma (7 déc. 2026, 3ᵉ volet) — bouton distinct de
  // la commande ferme ci-dessous, son propre indicateur de chargement pour
  // ne jamais désactiver les deux boutons en même temps à tort.
  const [enCoursProforma, setEnCoursProforma] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // `null` = formulaire ; "commande" = commande ferme enregistrée ;
  // "proforma" = demande de facture proforma transmise aux boutiques.
  const [resultat, setResultat] = useState<"commande" | "proforma" | null>(null);

  // Coordonnées de livraison — la boutique en a besoin pour joindre
  // l'acheteur et organiser la livraison (aucun paiement en ligne ni
  // adresse GPS n'existe encore à ce stade). WhatsApp en priorité : c'est
  // le canal de contact le plus utilisé à Kinshasa.
  const [whatsapp, setWhatsapp] = useState("");
  const [telephone, setTelephone] = useState("");
  const [commune, setCommune] = useState("");
  const [quartier, setQuartier] = useState("");
  const [avenue, setAvenue] = useState("");
  const [repere, setRepere] = useState("");
  const [note, setNote] = useState("");

  // Mode de paiement prévu (demande du 10 nov. 2026, point 4) — purement
  // informatif tant qu'aucune passerelle n'est branchée (voir
  // OrdersService.createOrder) : CASH reste le choix par défaut puisque
  // c'est déjà le fonctionnement implicite de la plateforme.
  const [modePaiement, setModePaiement] = useState<"CASH" | "MOBILE_MONEY">("CASH");

  // Paiement échelonné (26 nov. 2026) — choix de l'acheteur, LIGNE PAR LIGNE
  // (clé = variantId), indépendant de `modePaiement` ci-dessus : une
  // commande peut mélanger des lignes échelonnées et des lignes payées
  // normalement (cash/mobile money), voir calculerGroupesEchelonnes plus haut.
  const [tranchesChoisies, setTranchesChoisies] = useState<Record<string, boolean>>({});

  // Carnet d'adresses (prompt du 15 oct. 2026, point 2) — pré-remplit les
  // champs ci-dessus au lieu de les resaisir à chaque commande ; la saisie
  // libre reste toujours possible et prioritaire si l'acheteur la modifie.
  const [adressesEnregistrees, setAdressesEnregistrees] = useState<AdresseEnregistree[]>([]);
  const [adresseChoisieId, setAdresseChoisieId] = useState("");

  // Voir le commentaire détaillé dans AdminShell.tsx (13 nov. 2026) : on
  // revérifie le jeton stocké avant de rediriger, pour ne pas renvoyer à
  // tort vers la connexion un utilisateur fraîchement authentifié.
  useEffect(() => {
    if (!authLoading && !user && !getToken()) {
      router.replace("/marketplace/compte?retour=/marketplace/commande");
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    api
      .get<AdresseEnregistree[]>("/addresses")
      .then((adresses) => {
        setAdressesEnregistrees(adresses);
        const parDefaut = adresses.find((a) => a.isDefault);
        if (parDefaut) {
          setAdresseChoisieId(parDefaut.id);
          setCommune(parDefaut.commune ?? "");
          setQuartier(parDefaut.quartier ?? "");
          setAvenue(parDefaut.avenue ?? "");
          setRepere(parDefaut.repere ?? "");
        }
      })
      .catch(() => {
        // Non bloquant : sans carnet d'adresses, la saisie libre reste disponible.
      });
  }, [user]);

  // Pré-remplissage du téléphone/WhatsApp (demande du 16 oct. 2026, point 3)
  // — depuis le numéro déjà enregistré sur le compte, pour ne pas le ressaisir
  // à chaque commande ; reste modifiable, et n'écrase jamais une saisie déjà
  // commencée.
  useEffect(() => {
    if (!user) return;
    api
      .get<{ phone: string | null }>("/auth/me")
      .then((compte) => {
        if (compte.phone) {
          setTelephone((valeur) => valeur || compte.phone!);
          setWhatsapp((valeur) => valeur || compte.phone!);
        }
      })
      .catch(() => {
        // Non bloquant : sans numéro enregistré, la saisie libre reste disponible.
      });
  }, [user]);

  function choisirAdresseEnregistree(id: string) {
    setAdresseChoisieId(id);
    const adresse = adressesEnregistrees.find((a) => a.id === id);
    if (adresse) {
      setCommune(adresse.commune ?? "");
      setQuartier(adresse.quartier ?? "");
      setAvenue(adresse.avenue ?? "");
      setRepere(adresse.repere ?? "");
    }
  }

  // Corps de requête commun aux deux actions (commande ferme ou simple
  // demande de proforma) — seul l'endpoint appelé diffère, voir confirmer()
  // et demanderProforma() ci-dessous.
  function construireCorpsCommande() {
    return {
      items: lignes.map((l) => ({
        variantId: l.variantId,
        quantity: l.quantity,
        paiementEchelonne: Boolean(l.paiementEchelonneActif && tranchesChoisies[l.variantId]),
      })),
      buyerWhatsapp: whatsapp.trim() || undefined,
      buyerPhone: telephone.trim() || undefined,
      deliveryCommune: commune.trim() || undefined,
      deliveryQuartier: quartier.trim() || undefined,
      deliveryAvenue: avenue.trim() || undefined,
      deliveryRepere: repere.trim() || undefined,
      deliveryNote: note.trim() || undefined,
      paymentMethod: modePaiement,
    };
  }

  async function confirmer() {
    setEnCours(true);
    setErreur(null);
    try {
      await api.post("/marketplace/orders", construireCorpsCommande());
      vider();
      setResultat("commande");
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("cmd_erreurEnregistrement"));
    } finally {
      setEnCours(false);
    }
  }

  /**
   * Demande de facture proforma (7 déc. 2026, point 3 du prompt) — depuis le
   * panier, AVANT tout engagement : ni stock réservé ni paiement, voir
   * OrdersService.createProformaRequest. La boutique répond par WhatsApp au
   * numéro renseigné ci-dessus ; l'acheteur confirme ensuite depuis "Mes
   * commandes" (où tout changement de prix lui sera montré avant qu'il ne
   * confirme pour de vrai).
   */
  async function demanderProforma() {
    setEnCoursProforma(true);
    setErreur(null);
    try {
      await api.post("/marketplace/orders/proforma", construireCorpsCommande());
      vider();
      setResultat("proforma");
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : t("cmd_demandeProformaImpossible"));
    } finally {
      setEnCoursProforma(false);
    }
  }

  if (authLoading || !user) return null;

  if (resultat === "commande") {
    return (
      <div className={styles.cadre}>
        <div className={styles.confirmation}>
          <h1>{t("cmd_titreConfirmee")}</h1>
          <p>{t("cmd_texteConfirmee")}</p>
          <p style={{ marginTop: "24px" }}>
            <Link href="/marketplace/commandes">{t("cmd_suivreMesCommandes")}</Link>
          </p>
        </div>
      </div>
    );
  }

  if (resultat === "proforma") {
    return (
      <div className={styles.cadre}>
        <div className={styles.confirmation}>
          <h1>{t("cmd_titreProformaDemandee")}</h1>
          <p>{t("cmd_texteProformaDemandee")}</p>
          <p style={{ marginTop: "24px" }}>
            <Link href="/marketplace/commandes">{t("cmd_suivreMesCommandes")}</Link>
          </p>
        </div>
      </div>
    );
  }

  if (lignes.length === 0) {
    return (
      <div className={styles.cadre}>
        <p>
          {t("panier_vide")} <Link href="/marketplace">{t("accueil_parcourirVitrine")}</Link>.
        </p>
      </div>
    );
  }

  const groupesEchelonnes = calculerGroupesEchelonnes(lignes, tranchesChoisies);
  const montantEchelonneTotal = groupesEchelonnes.reduce((s, g) => s + g.montantCash, 0);
  const montantAPayerMaintenant = total - montantEchelonneTotal;

  return (
    <div className={styles.cadre}>
      <h1 className={styles.titre}>{t("cmd_titreConfirmer")}</h1>

      <div className={styles.recap}>
        {lignes.map((l) => (
          <div className={styles.ligne} key={l.variantId} style={{ flexDirection: "column", alignItems: "stretch", gap: "4px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", width: "100%" }}>
              <span>
                {l.productName} × {l.quantity}
              </span>
              <span className="chiffre">{formatMoney(l.quantity * l.unitPrice, l.currency)}</span>
            </div>
            {l.paiementEchelonneActif && (
              <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.8125rem", color: "var(--color-texte-muted)" }}>
                <input
                  type="checkbox"
                  checked={Boolean(tranchesChoisies[l.variantId])}
                  onChange={(e) =>
                    setTranchesChoisies((prev) => ({ ...prev, [l.variantId]: e.target.checked }))
                  }
                />
                <span>
                  {t("cmd_echelonnePayerEn")
                    .replace("{{n}}", String(l.paiementEchelonneNombreTranches ?? 0))
                    .replace("{{taux}}", String(l.paiementEchelonneTauxInteretPct ?? 0))}
                </span>
              </label>
            )}
          </div>
        ))}
        <div className={styles.total}>
          <span>{t("panier_total")}</span>
          <span className="chiffre">{formatMoney(total, devise)}</span>
        </div>
      </div>

      {groupesEchelonnes.length > 0 && (
        <div className={styles.recap} style={{ marginTop: "var(--espace-3)" }}>
          <h2 className={styles.sousTitre}>{t("cmd_echelonneRecapTitre")}</h2>
          {groupesEchelonnes.map((g) => (
            <div key={g.productId} style={{ marginBottom: "var(--espace-2)" }}>
              <div className={styles.ligne}>
                <span>{g.productName}</span>
                <span className="chiffre">{formatMoney(g.montantTotal, devise)}</span>
              </div>
              <p className={styles.note} style={{ margin: 0 }}>
                {t("cmd_echelonneApercu")
                  .replace("{{n}}", String(g.nombreTranches))
                  .replace("{{montant}}", formatMoney(g.montantParTranche, devise))}
              </p>
            </div>
          ))}
          <div className={styles.total}>
            <span>{t("cmd_echelonneAPayerMaintenant")}</span>
            <span className="chiffre">{formatMoney(montantAPayerMaintenant, devise)}</span>
          </div>
        </div>
      )}

      <p className={styles.note}>{t("cmd_notePaiement")}</p>

      <div className={styles.livraison}>
        <h2 className={styles.sousTitre}>{t("cmd_sousTitrePaiement")}</h2>
        <p className={styles.note} style={{ marginBottom: "var(--espace-3)" }}>
          {t("cmd_notePaiementChoix")}
        </p>
        <div className={styles.champs}>
          <label className={styles.champ} style={{ flexDirection: "row", alignItems: "center", gap: "var(--espace-2)" }}>
            <input
              type="radio"
              name="modePaiement"
              checked={modePaiement === "CASH"}
              onChange={() => setModePaiement("CASH")}
            />
            <span>{t("cmd_modePaiementCash")}</span>
          </label>
          <label className={styles.champ} style={{ flexDirection: "row", alignItems: "center", gap: "var(--espace-2)" }}>
            <input
              type="radio"
              name="modePaiement"
              checked={modePaiement === "MOBILE_MONEY"}
              onChange={() => setModePaiement("MOBILE_MONEY")}
            />
            <span>{t("cmd_modePaiementMobileMoney")}</span>
          </label>
          {/* Paiement en ligne par passerelle (demande du 12 nov. 2026) — visible
              mais non sélectionnable tant qu'aucun fournisseur de paiement n'est
              branché (voir OrdersService.createOrder) ; distinct du Mobile Money
              ci-dessus, qui reste un arrangement manuel à la livraison. */}
          <label className={styles.champPaiementDesactive} title={t("bientotDisponible_info")}>
            <input type="radio" name="modePaiement" disabled />
            <span>{t("cmd_modePaiementCarte")}</span>
            <span className={styles.badgeBientot}>{t("bientotDisponible_badge")}</span>
          </label>
          <label className={styles.champPaiementDesactive} title={t("bientotDisponible_info")}>
            <input type="radio" name="modePaiement" disabled />
            <span>{t("cmd_modePaiementMobileMoneyEnLigne")}</span>
            <span className={styles.badgeBientot}>{t("bientotDisponible_badge")}</span>
          </label>
        </div>
      </div>

      <div className={styles.livraison}>
        <h2 className={styles.sousTitre}>{t("cmd_sousTitreLivraison")}</h2>
        <p className={styles.note} style={{ marginBottom: "var(--espace-3)" }}>
          {t("cmd_noteLivraison")}
        </p>
        {adressesEnregistrees.length > 0 && (
          <label className={styles.champ} style={{ marginBottom: "var(--espace-3)" }}>
            <span>{t("cmd_labelAdresseEnregistree")}</span>
            <select value={adresseChoisieId} onChange={(e) => choisirAdresseEnregistree(e.target.value)}>
              <option value="">{t("cmd_optionNouvelleAdresse")}</option>
              {adressesEnregistrees.map((a) => (
                <option key={a.id} value={a.id}>
                  {[a.avenue, a.quartier, a.commune].filter(Boolean).join(", ") || t("profil_adresseSansDetail")}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className={styles.champs}>
          <label className={styles.champ}>
            <span>{t("cmd_labelWhatsapp")}</span>
            <input
              type="tel"
              placeholder={t("cmd_placeholderWhatsapp")}
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
            />
          </label>
          <label className={styles.champ}>
            <span>{t("cmd_labelTelephone")}</span>
            <input
              type="tel"
              placeholder={t("cmd_placeholderTelephone")}
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
            />
          </label>
          <label className={styles.champ}>
            <span>{t("cmd_labelCommune")}</span>
            <input value={commune} onChange={(e) => setCommune(e.target.value)} placeholder={t("cmd_placeholderCommune")} />
          </label>
          <label className={styles.champ}>
            <span>{t("cmd_labelQuartier")}</span>
            <input value={quartier} onChange={(e) => setQuartier(e.target.value)} placeholder={t("cmd_placeholderQuartier")} />
          </label>
          <label className={styles.champ}>
            <span>{t("cmd_labelAvenue")}</span>
            <input value={avenue} onChange={(e) => setAvenue(e.target.value)} placeholder={t("cmd_placeholderAvenue")} />
          </label>
          <label className={styles.champ}>
            <span>{t("cmd_labelRepere")}</span>
            <input value={repere} onChange={(e) => setRepere(e.target.value)} placeholder={t("cmd_placeholderRepere")} />
          </label>
        </div>
        <label className={styles.champ} style={{ marginTop: "var(--espace-3)" }}>
          <span>{t("cmd_labelNote")}</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder={t("cmd_placeholderNote")}
          />
        </label>
      </div>

      {erreur && <div className={styles.erreur}>{erreur}</div>}

      <button className={styles.bouton} onClick={confirmer} disabled={enCours || enCoursProforma}>
        {enCours ? t("cmd_enregistrementEnCours") : t("cmd_confirmerCommande")}
      </button>

      {/* Demande de facture proforma (7 déc. 2026, point 3 du prompt) — une
          alternative à l'engagement ferme ci-dessus : la boutique envoie un
          devis par WhatsApp, l'acheteur confirme (ou non) une fois reçu. */}
      <button
        className={styles.bouton}
        style={{ marginTop: "var(--espace-2)", background: "none", border: "2px solid var(--color-cobalt)", color: "var(--color-cobalt)" }}
        onClick={demanderProforma}
        disabled={enCours || enCoursProforma}
      >
        {enCoursProforma ? t("cmd_enregistrementEnCours") : t("cmd_demanderProforma")}
      </button>
      <p className={styles.note} style={{ marginTop: "var(--espace-2)" }}>
        {t("cmd_noteDemandeProforma")}
      </p>
    </div>
  );
}
