"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/LocaleContext";
import type { Fetcher, ErreurApi, VerdictQualite } from "./StudioWorkspace";
import styles from "./Bibliotheque.module.css";

/**
 * Bibliothèque dédiée — §11 du cahier des charges (19 déc. 2026, suite à la
 * "MISSION CORRECTIVE" du propriétaire) : "Recettes, LUT, textures,
 * polices, modèles, styles appréciés et licences."
 *
 * Honnêteté sur la portée réelle : seuls les "recettes/modèles" (catalogue
 * statique des 5 recettes que le moteur sait produire) et les "styles
 * appréciés" (les variantes réellement marquées "sélectionnée" par
 * l'utilisateur, voir Galerie/Validation) ont une donnée réelle derrière.
 * "LUT", "textures", "polices" et "licences" n'existent pas dans ce module
 * — affichés honnêtement comme "bientôt disponible", jamais simulés.
 *
 * Limite connue et assumée : pas de lien profond vers Galerie/Validation
 * pour rouvrir un style apprécié directement sur son projet — StudioShell
 * ne partage pas d'état de projet entre menus (même limite déjà documentée
 * dans GalerieValidation.tsx) ; le nom du projet est affiché en texte,
 * jamais un lien qui ne mènerait nulle part.
 */

interface ModeleRetouche {
  recette: string;
  nom: string;
  intention: string;
  type: "fixe" | "parametrable";
  code?: "A" | "B" | "C";
}

interface StyleApprecie {
  id: string;
  code: string;
  nom: string;
  intention: string;
  recette: string;
  previewUrl: string | null;
  qualiteTotal: number | null;
  qualiteVerdict: VerdictQualite | null;
  photo: { id: string; originalUrl: string; project: { nom: string } };
}

const RUBRIQUES_NON_DISPONIBLES = ["lut", "textures", "polices", "licences"] as const;

export function Bibliotheque({ apiBase, fetcher }: { apiBase: string; fetcher: Fetcher }) {
  const { t } = useLocale();
  const [modeles, setModeles] = useState<ModeleRetouche[] | null>(null);
  const [stylesApprecies, setStylesApprecies] = useState<StyleApprecie[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [listeModeles, listeStyles] = await Promise.all([
          fetcher.get<ModeleRetouche[]>(`${apiBase}/bibliotheque/modeles`),
          fetcher.get<StyleApprecie[]>(`${apiBase}/bibliotheque/styles-apprecies`),
        ]);
        setModeles(listeModeles);
        setStylesApprecies(listeStyles);
      } catch (e) {
        setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  return (
    <div>
      <div className={styles.entete}>
        <h2>{t("studio_menuBibliotheque")}</h2>
        <p className={styles.note}>{t("studio_bibliothequeNote")}</p>
      </div>

      {erreur && <div className={styles.erreur}>{erreur}</div>}
      {!modeles && !erreur && <p>{t("studio_chargement")}</p>}

      {modeles && (
        <section className={styles.section}>
          <h3>{t("studio_bibliothequeModeles")}</h3>
          <ul className={styles.listeModeles}>
            {modeles.map((m) => (
              <li key={m.recette} className={styles.carteModele}>
                <div className={styles.enteteModele}>
                  {m.code && <span className={styles.codeModele}>{m.code}</span>}
                  <span className={styles.nomModele}>{m.nom}</span>
                  <span className={styles.typeModele}>
                    {m.type === "fixe" ? t("studio_modeleTypeFixe") : t("studio_modeleTypeParametrable")}
                  </span>
                </div>
                <p className={styles.intentionModele}>{m.intention}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stylesApprecies && (
        <section className={styles.section}>
          <h3>{t("studio_bibliothequeStylesApprecies")}</h3>
          <p className={styles.note}>{t("studio_bibliothequeStylesApprecesNote")}</p>
          {stylesApprecies.length === 0 ? (
            <p className={styles.texteAttente}>{t("studio_bibliothequeAucunStyleApprecie")}</p>
          ) : (
            <ul className={styles.listeStyles}>
              {stylesApprecies.map((s) => (
                <li key={s.id} className={styles.carteStyle}>
                  <img src={s.previewUrl ?? s.photo.originalUrl} alt="" className={styles.vignetteStyle} />
                  <div className={styles.detailStyle}>
                    <p className={styles.titreStyle}>
                      {s.code} — {s.nom}
                    </p>
                    <p className={styles.projetStyle}>{s.photo.project.nom}</p>
                    {s.qualiteTotal !== null && (
                      <p className={styles.scoreStyle}>{s.qualiteTotal}/100</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className={styles.section}>
        <h3>{t("studio_bibliothequeAutresRubriques")}</h3>
        <ul className={styles.listeIndisponibles}>
          {RUBRIQUES_NON_DISPONIBLES.map((rubrique) => (
            <li key={rubrique} className={styles.ligneIndisponible}>
              <span>{t(`studio_bibliotheque_${rubrique}`)}</span>
              <span className={styles.badgeBientot}>{t("studio_badgeBientotDisponible")}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
