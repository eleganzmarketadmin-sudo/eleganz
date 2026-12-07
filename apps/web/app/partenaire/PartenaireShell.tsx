"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "../lib/auth";
import { getToken } from "../lib/api";
import { useCart } from "../lib/cart-context";
import { ThemeToggle } from "../components/ThemeToggle";
import { CurrencySwitcher } from "../components/CurrencySwitcher";
import { LogoMark, BandeMarque } from "../components/Logo";
import { Footer } from "../components/Footer";
import { NotificationBell } from "../components/NotificationBell";
import { ChatWidget } from "../components/ChatWidget";
import { AccueilLien } from "../components/AccueilLien";
import { useLocale } from "../lib/i18n/LocaleContext";
import { LanguageSwitcher } from "../lib/i18n/LanguageSwitcher";
import { useScrollNavActifEnVue } from "../lib/useScrollNavActif";
import { useVoletRepliable } from "../lib/useVoletRepliable";
import { PartenaireProfilProvider, usePartenaireProfil, type ProfilPartenaire } from "./partner-profil-context";
import styles from "./PartenaireShell.module.css";

export type { ProfilPartenaire };

/**
 * Coquille du portail partenaires d'affaires (7 déc. 2026, 4ᵉ volet —
 * "mettre en place un menu/portail/module dans la boutique de contact pour
 * les acheteurs partenaires"). Calquée sur InstitutionShell (même portail
 * "sur invitation", même mécanique) mais bien plus simple : pas de menu
 * d'écrans à filtrer (un partenaire a toujours les 4 mêmes onglets, aucune
 * notion d'équipe/rôle ici), pas d'états PENDING/REJECTED (un ShopPartner
 * existe toujours actif ou suspendu).
 *
 * Pas de garde de rôle dédiée côté front : si le compte connecté n'a aucun
 * profil partenaire nulle part, GET /partner-portal/me renvoie 404 et
 * l'écran l'affiche tel quel plutôt que de deviner — la vraie barrière reste
 * PartnersService côté API.
 *
 * Multi-boutiques (7 déc. 2026, 6ᵉ volet) — un compte peut désormais être
 * partenaire de PLUSIEURS boutiques à la fois (voir
 * PartenaireProfilProvider/usePartenaireProfil dans ./partner-profil-context,
 * posé ici une seule fois pour toute la sous-arborescence /partenaire/*).
 */
export function PartenaireShell({ children }: { children: React.ReactNode }) {
  return (
    <PartenaireProfilProvider>
      <PartenaireShellInterne>{children}</PartenaireShellInterne>
    </PartenaireProfilProvider>
  );
}

function PartenaireShellInterne({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLocale();
  const navRef = useRef<HTMLElement>(null);
  useScrollNavActifEnVue(navRef, pathname ?? "");
  // Badge "nombre d'articles" sur Panier (7 déc. 2026, 5ᵉ volet — "doit
  // mentionner le nombre d'article au dessus de ce menu comme dans le
  // panier d'achat conventionnel") — même motif que MarketplaceHeader.tsx
  // (lignes.length, pas la somme des quantités : voir son commentaire daté
  // du 10 nov. 2026). Le panier reste un seul panier global, partagé par
  // toutes les boutiques partenaires du compte (cart-context.tsx est déjà
  // agnostique de la boutique) — aucun lien avec le sélecteur de boutique
  // ci-dessous.
  const { lignes } = useCart();
  const nombreArticles = lignes.length;

  const nav = useVoletRepliable(pathname);
  const options = useVoletRepliable(pathname);

  const { profils, profilActif, error: erreurProfil, setProfilActifId } = usePartenaireProfil();

  // Voir le commentaire détaillé dans AdminShell.tsx (13 nov. 2026) : on
  // revérifie le jeton stocké avant de rediriger, pour ne pas renvoyer à
  // tort vers la connexion un utilisateur fraîchement authentifié.
  useEffect(() => {
    if (!loading && !user && !getToken()) router.replace("/partenaire/connexion");
  }, [loading, user, router]);

  if (loading || !user) return null;

  const LIENS = [
    { href: "/partenaire", label: t("pshell_nav_tableauDeBord"), icone: "🏠" },
    { href: "/partenaire/catalogue", label: t("pshell_nav_catalogue"), icone: "🛍️" },
    { href: "/partenaire/panier", label: t("pshell_nav_panier"), icone: "🧺" },
    { href: "/partenaire/commandes", label: t("pshell_nav_commandes"), icone: "📦" },
    { href: "/partenaire/messagerie", label: t("nav_messagerie"), icone: "💬" },
    // "Mon compte" (7 déc. 2026, retour propriétaire — le mot de passe
    // appartient au partenaire, pas à la boutique qui l'a créé) : voir
    // profil/page.tsx, seul endroit du portail où le partenaire peut
    // désormais changer lui-même ce mot de passe. market_monCompte : même clé
    // partagée que ComptableShell.tsx, pas une clé propre à ce portail.
    { href: "/partenaire/profil", label: t("market_monCompte"), icone: "👤" },
  ];

  const lienActifMobile = LIENS.find((l) => pathname === l.href);
  const libelleNavMobile = lienActifMobile?.label ?? t("gshell_menu");

  return (
    <div className={styles.cadre}>
      <div className={styles.enveloppeFixe}>
        <header className={styles.entete}>
          <div className={styles.groupeMarque}>
            <span className={styles.marque}>
              <LogoMark size={28} />
              ELEGANZ <span>{t("pshell_titreMarque")}</span>
            </span>
          </div>
          <div className={styles.optionsBloc} ref={options.ref}>
            <NotificationBell />
            <button
              type="button"
              className={styles.boutonOptionsMobile}
              onClick={() => {
                options.basculer();
                nav.setOuvert(false);
              }}
              aria-expanded={options.ouvert}
              aria-controls="partenaire-options"
              aria-label={t("gshell_options")}
              title={t("gshell_options")}
            >
              <span aria-hidden="true">⋮</span>
            </button>
            <div id="partenaire-options" className={`${styles.enteteActions} ${options.ouvert ? styles.enteteActionsOuvert : ""}`}>
              <AccueilLien etiquette />
              {/* Sélecteur de boutique partenaire (7 déc. 2026, 6ᵉ volet —
                  multi-boutiques) — même motif que GestionShell.tsx (sélecteur
                  de boutique pour un membre staff de plusieurs boutiques) :
                  masqué tant qu'il n'y a qu'une seule boutique, pour ne rien
                  changer à l'écran du partenaire "classique" (une seule
                  boutique, cas très largement majoritaire). */}
              {profils.length > 1 && (
                <div className={styles.ligneChamp}>
                  <span className={styles.etiquetteChamp}>{t("pshell_boutique")}</span>
                  <select
                    aria-label={t("pshell_boutique")}
                    value={profilActif?.shop.id ?? ""}
                    onChange={(e) => setProfilActifId(e.target.value)}
                    className={styles.selectPleine}
                  >
                    {profils.map((p) => (
                      <option key={p.shop.id} value={p.shop.id}>
                        {p.shop.name}
                        {!p.active ? ` (${t("pshell_statutSuspenduCourt")})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className={styles.separateurOptions} />
              <div className={styles.groupePreferences}>
                <span className={styles.titreSection}>{t("gshell_preferences")}</span>
                <div className={styles.ligneChamp}>
                  <span className={styles.etiquetteChamp}>{t("langue_label")}</span>
                  <LanguageSwitcher />
                </div>
                <div className={styles.ligneChamp}>
                  <span className={styles.etiquetteChamp}>{t("commun_devise")}</span>
                  <CurrencySwitcher />
                </div>
                <ThemeToggle clair etiquette />
              </div>
              <div className={styles.separateurOptions} />
              <button
                className={styles.deconnexion}
                onClick={() => {
                  options.setOuvert(false);
                  logout();
                  router.push("/");
                }}
              >
                {t("action_seDeconnecter")}
              </button>
            </div>
          </div>
        </header>
        <BandeMarque couleur="var(--color-bourgogne-sur-fonce)" />
        <button
          type="button"
          className={styles.boutonNavMobile}
          onClick={() => {
            nav.basculer();
            options.setOuvert(false);
          }}
          aria-expanded={nav.ouvert}
          aria-controls="partenaire-nav"
        >
          <span aria-hidden="true" className={styles.boutonNavMobileBarres}>
            ☰
          </span>
          <span className={styles.boutonNavMobileLabel}>{libelleNavMobile}</span>
          <span aria-hidden="true" className={styles.boutonNavMobileChevron}>
            {nav.ouvert ? "▴" : "▾"}
          </span>
        </button>
        <nav id="partenaire-nav" className={`${styles.nav} ${nav.ouvert ? styles.navOuvert : ""}`} ref={navRef}>
          {LIENS.map((lien) => {
            const actif = pathname === lien.href;
            return (
              <Link
                key={lien.href}
                href={lien.href}
                className={`${styles.navLien} ${actif ? styles.navLienActif : ""}`}
                data-nav-actif={actif ? "true" : undefined}
                onClick={() => nav.setOuvert(false)}
              >
                <span aria-hidden="true">{lien.icone}</span> {lien.label}
                {lien.href === "/partenaire/panier" && nombreArticles > 0 && (
                  <span className={styles.compteur}>{nombreArticles}</span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
      <main className={styles.contenu} key={pathname}>
        <div className="entree-page">
          {!erreurProfil && profilActif && (
            <p style={{ fontSize: "0.8125rem", color: "var(--color-texte-muted)", marginBottom: "var(--espace-3)" }}>
              {t("pshell_partenaireDe")} {profilActif.shop.name}
            </p>
          )}
          {erreurProfil ? (
            <div className={styles.ecranStatut}>
              <h2>{t("pshell_statutIndisponibleTitre")}</h2>
              <p>{erreurProfil}</p>
            </div>
          ) : profilActif && !profilActif.active ? (
            <div className={styles.ecranStatut}>
              <h2>{t("pshell_statutSuspenduTitre")}</h2>
              <p>{t("pshell_statutSuspenduTexte").replace("{{boutique}}", profilActif.shop.name)}</p>
              {/* Autres boutiques partenaires encore actives (6ᵉ volet) — un
                  partenariat suspendu ne bloque QUE cette boutique, le
                  sélecteur ci-dessus reste disponible pour basculer. */}
              {profils.some((p) => p.active) && <p>{t("pshell_statutSuspenduAutresBoutiques")}</p>}
            </div>
          ) : (
            children
          )}
        </div>
      </main>
      <Footer variante="partenaire" />
      <ChatWidget />
    </div>
  );
}
