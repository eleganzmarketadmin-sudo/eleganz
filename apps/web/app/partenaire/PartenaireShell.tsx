"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "../lib/auth";
import { api, getToken } from "../lib/api";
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
import styles from "./PartenaireShell.module.css";

export interface ProfilPartenaire {
  id: string;
  companyName: string | null;
  active: boolean;
  paymentTermsDays: number | null;
  user: { id: string; fullName: string; email: string | null };
  shop: { id: string; name: string; slug: string };
}

/**
 * Coquille du portail partenaires d'affaires (7 déc. 2026, 4ᵉ volet —
 * "mettre en place un menu/portail/module dans la boutique de contact pour
 * les acheteurs partenaires"). Calquée sur InstitutionShell (même portail
 * "sur invitation", même mécanique) mais bien plus simple : pas de menu
 * d'écrans à filtrer (un partenaire a toujours les 4 mêmes onglets, aucune
 * notion d'équipe/rôle ici), pas d'états PENDING/REJECTED (un ShopPartner
 * existe toujours actif ou suspendu, voir PartnersService.monProfil — 404
 * et 403 sont gérés directement ci-dessous plutôt que par un statut).
 *
 * Pas de garde de rôle dédiée côté front : si le compte connecté n'a pas de
 * profil partenaire, GET /partner-portal/me renvoie 404 (aucun profil) ou
 * 403 (suspendu) et l'écran l'affiche tel quel plutôt que de deviner — la
 * vraie barrière reste PartnerMembershipGuard/PartnersService côté API.
 */
export function PartenaireShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLocale();
  const navRef = useRef<HTMLElement>(null);
  useScrollNavActifEnVue(navRef, pathname ?? "");

  const nav = useVoletRepliable(pathname);
  const options = useVoletRepliable(pathname);

  const [profil, setProfil] = useState<ProfilPartenaire | null>(null);
  const [erreurProfil, setErreurProfil] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    api
      .get<ProfilPartenaire>("/partner-portal/me")
      .then(setProfil)
      .catch((err) => setErreurProfil(err instanceof Error ? err.message : null));
  }, [user]);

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
              </Link>
            );
          })}
        </nav>
      </div>
      <main className={styles.contenu} key={pathname}>
        <div className="entree-page">
          {!erreurProfil && profil && (
            <p style={{ fontSize: "0.8125rem", color: "var(--color-texte-muted)", marginBottom: "var(--espace-3)" }}>
              {t("pshell_partenaireDe")} {profil.shop.name}
            </p>
          )}
          {erreurProfil ? (
            <div className={styles.ecranStatut}>
              <h2>{t("pshell_statutIndisponibleTitre")}</h2>
              <p>{erreurProfil}</p>
            </div>
          ) : profil && !profil.active ? (
            <div className={styles.ecranStatut}>
              <h2>{t("pshell_statutSuspenduTitre")}</h2>
              <p>{t("pshell_statutSuspenduTexte").replace("{{boutique}}", profil.shop.name)}</p>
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
