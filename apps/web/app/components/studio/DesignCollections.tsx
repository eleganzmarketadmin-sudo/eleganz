"use client";

import { useEffect, useState } from "react";
import { useLocale } from "../../lib/i18n/LocaleContext";
import type { Fetcher, ErreurApi, ProjetResume, ProjetDetail, Concept } from "./StudioWorkspace";
import styles from "./DesignCollections.module.css";

/**
 * Design et collections dédié — §11 du cahier des charges (19 déc. 2026,
 * suite à la "MISSION CORRECTIVE" du propriétaire) : "Cartes, cadres,
 * affiches, albums, cohérence de collection, personnalisation."
 *
 * Décision explicite du propriétaire (AskUserQuestion) : "Moteur natif
 * ELEGANZ" — composition déterministe par sharp + SVG (voir
 * apps/api/src/studio/design-gabarits.ts), JAMAIS une intégration Canva.
 * Honnêteté sur la portée réelle :
 *   - un catalogue FERMÉ de 4 gabarits réels (carte, cadre, affiche,
 *     planche d'album) — jamais un éditeur libre, jamais un positionnement
 *     arbitraire d'éléments, jamais une police importée par l'utilisateur ;
 *   - "cohérence de collection" (§16 : "Une collection peut rester
 *     cohérente sans être uniforme") implémentée comme une SUGGESTION par
 *     défaut (gabaritCollectionDefaut, réglable ci-dessous ou fixé
 *     automatiquement par la première création) — jamais un verrou qui
 *     empêcherait de choisir un autre gabarit pour une photo donnée.
 */

interface GabaritDesign {
  id: string;
  nom: string;
  famille: "carte" | "cadre" | "affiche" | "album";
  description: string;
  largeur: number;
  hauteur: number;
}

interface DesignCreation {
  id: string;
  conceptId: string;
  gabarit: string;
  titre: string | null;
  sousTitre: string | null;
  largeur: number;
  hauteur: number;
  previewUrl: string | null;
  exportUrl: string | null;
  createdAt: string;
  concept?: { code: string; nom: string; photoId: string };
}

interface ParametresDesignProjet {
  gabaritCollectionDefaut: string | null;
}

const COULEUR_ACCENT_PAR_DEFAUT = "#1a1a1a";

export function DesignCollections({ apiBase, fetcher }: { apiBase: string; fetcher: Fetcher }) {
  const { t } = useLocale();
  const [projets, setProjets] = useState<ProjetResume[] | null>(null);
  const [projetId, setProjetId] = useState("");
  const [projetActif, setProjetActif] = useState<ProjetDetail | null>(null);
  const [gabarits, setGabarits] = useState<GabaritDesign[] | null>(null);
  const [parametres, setParametres] = useState<ParametresDesignProjet | null>(null);
  const [creations, setCreations] = useState<DesignCreation[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const [gabaritDefautForm, setGabaritDefautForm] = useState("");
  const [etatGabaritDefaut, setEtatGabaritDefaut] = useState<"idle" | "en_cours" | "fait">("idle");

  // Le catalogue de gabarits est statique et identique quel que soit le
  // projet — chargé une seule fois.
  useEffect(() => {
    (async () => {
      try {
        const liste = await fetcher.get<GabaritDesign[]>(`${apiBase}/design/gabarits`);
        setGabarits(liste);
      } catch (e) {
        setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  useEffect(() => {
    (async () => {
      try {
        const liste = await fetcher.get<ProjetResume[]>(`${apiBase}/projects`);
        setProjets(liste);
        if (liste.length > 0) setProjetId((courant) => courant || liste[0].id);
      } catch (e) {
        setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  useEffect(() => {
    if (!projetId) {
      setProjetActif(null);
      setParametres(null);
      setCreations(null);
      return;
    }
    (async () => {
      try {
        const [detail, params, listeCreations] = await Promise.all([
          fetcher.get<ProjetDetail>(`${apiBase}/projects/${projetId}`),
          fetcher.get<ParametresDesignProjet>(`${apiBase}/projects/${projetId}/parametres`),
          fetcher.get<DesignCreation[]>(`${apiBase}/projects/${projetId}/designs`),
        ]);
        setProjetActif(detail);
        setParametres(params);
        setGabaritDefautForm(params.gabaritCollectionDefaut ?? "");
        setCreations(listeCreations);
      } catch (e) {
        setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projetId]);

  async function enregistrerGabaritDefaut() {
    setEtatGabaritDefaut("en_cours");
    try {
      await fetcher.patch(`${apiBase}/projects/${projetId}/parametres`, {
        gabaritCollectionDefaut: gabaritDefautForm === "" ? null : gabaritDefautForm,
      });
      setParametres((prec) => (prec ? { ...prec, gabaritCollectionDefaut: gabaritDefautForm === "" ? null : gabaritDefautForm } : prec));
      setEtatGabaritDefaut("fait");
      setTimeout(() => setEtatGabaritDefaut("idle"), 2500);
    } catch (e) {
      setErreur((e as ErreurApi).message ?? t("studio_erreurGenerique"));
      setEtatGabaritDefaut("idle");
    }
  }

  function ajouterCreation(creation: DesignCreation) {
    setCreations((prec) => (prec ? [creation, ...prec] : [creation]));
    // Si le projet n'avait pas encore de gabarit par défaut, le service
    // vient de le fixer automatiquement (première création = suggestion
    // pour les suivantes) — on reflète ça côté formulaire sans re-fetch.
    setParametres((prec) => (prec && prec.gabaritCollectionDefaut === null ? { gabaritCollectionDefaut: creation.gabarit } : prec));
    setGabaritDefautForm((prec) => (prec === "" ? creation.gabarit : prec));
  }

  const toutesLesVariantesExportees = (projetActif?.photos ?? []).flatMap((p) => p.concepts).filter((c) => c.exportUrl);

  return (
    <div>
      <div className={styles.entete}>
        <h2>{t("studio_menuDesignCollections")}</h2>
        <p className={styles.note}>{t("studio_designCollectionsNote")}</p>
      </div>

      {erreur && <div className={styles.erreur}>{erreur}</div>}

      <div className={styles.selecteurProjet}>
        <label>{t("studio_projet")}</label>
        <select value={projetId} onChange={(e) => setProjetId(e.target.value)}>
          {(projets ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.nom}
            </option>
          ))}
        </select>
      </div>

      {!projetActif && projets && projets.length === 0 && <p className={styles.texteAttente}>{t("studio_aucunProjet")}</p>}

      {projetActif && gabarits && (
        <>
          <section className={styles.section}>
            <h3>{t("studio_gabaritCollectionDefaut")}</h3>
            <p className={styles.note}>{t("studio_gabaritCollectionDefautNote")}</p>
            <div className={styles.ligneGabaritDefaut}>
              <select value={gabaritDefautForm} onChange={(e) => setGabaritDefautForm(e.target.value)}>
                <option value="">{t("studio_gabaritCollectionDefautAucun")}</option>
                {gabarits.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nom}
                  </option>
                ))}
              </select>
              <button onClick={enregistrerGabaritDefaut} disabled={etatGabaritDefaut === "en_cours"}>
                {etatGabaritDefaut === "fait" ? t("studio_parametresEnregistres") : t("action_enregistrer")}
              </button>
            </div>
          </section>

          <section className={styles.section}>
            <h3>{t("studio_designComposer")}</h3>
            {toutesLesVariantesExportees.length === 0 ? (
              <p className={styles.texteAttente}>{t("studio_aucunePhoto")}</p>
            ) : (
              <ul className={styles.listePhotos}>
                {projetActif.photos.map((photo) =>
                  photo.concepts
                    .filter((c) => c.exportUrl)
                    .map((concept) => (
                      <ConceptDesignCarte
                        key={concept.id}
                        photoOriginalUrl={photo.originalUrl}
                        concept={concept}
                        gabarits={gabarits}
                        gabaritDefaut={parametres?.gabaritCollectionDefaut ?? null}
                        apiBase={apiBase}
                        fetcher={fetcher}
                        onCree={ajouterCreation}
                      />
                    )),
                )}
              </ul>
            )}
          </section>

          <section className={styles.section}>
            <h3>{t("studio_designCreations")}</h3>
            {!creations || creations.length === 0 ? (
              <p className={styles.texteAttente}>{t("studio_aucuneCreation")}</p>
            ) : (
              <ul className={styles.grilleCreations}>
                {creations.map((c) => (
                  <li key={c.id} className={styles.carteCreation}>
                    {c.previewUrl && <img src={c.previewUrl} alt="" className={styles.vignetteCreation} />}
                    <div className={styles.infosCreation}>
                      <strong>{gabarits.find((g) => g.id === c.gabarit)?.nom ?? c.gabarit}</strong>
                      {c.titre && <span>{c.titre}</span>}
                      {c.concept && (
                        <span className={styles.metaCreation}>
                          {c.concept.code} · {c.concept.nom}
                        </span>
                      )}
                      <span className={styles.metaCreation}>
                        {c.largeur}×{c.hauteur}
                      </span>
                      {c.exportUrl && (
                        <a href={c.exportUrl} target="_blank" rel="noreferrer">
                          {t("studio_designTelecharger")}
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function ConceptDesignCarte({
  photoOriginalUrl,
  concept,
  gabarits,
  gabaritDefaut,
  apiBase,
  fetcher,
  onCree,
}: {
  photoOriginalUrl: string;
  concept: Concept;
  gabarits: GabaritDesign[];
  gabaritDefaut: string | null;
  apiBase: string;
  fetcher: Fetcher;
  onCree: (creation: DesignCreation) => void;
}) {
  const { t } = useLocale();
  const [gabarit, setGabarit] = useState(gabaritDefaut ?? gabarits[0]?.id ?? "");
  const [titre, setTitre] = useState("");
  const [sousTitre, setSousTitre] = useState("");
  const [accentHex, setAccentHex] = useState(COULEUR_ACCENT_PAR_DEFAUT);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [erreurLocale, setErreurLocale] = useState<string | null>(null);

  async function composer() {
    setEnCours(true);
    setErreurLocale(null);
    setMessage(null);
    try {
      const creation = await fetcher.post<DesignCreation>(`${apiBase}/concepts/${concept.id}/designs`, {
        gabarit,
        titre: titre.trim() || undefined,
        sousTitre: sousTitre.trim() || undefined,
        accentHex,
      });
      onCree({ ...creation, concept: { code: concept.code, nom: concept.nom, photoId: "" } });
      setMessage(t("studio_designReussi").replace("{code}", concept.code));
    } catch (e) {
      setErreurLocale((e as ErreurApi).message ?? t("studio_erreurGenerique"));
    } finally {
      setEnCours(false);
    }
  }

  return (
    <li className={styles.cartePhoto}>
      <img src={photoOriginalUrl} alt="" className={styles.vignettePhoto} />
      <div className={styles.corpsCarte}>
        <div className={styles.enteteCarte}>
          <span className={styles.codeConcept}>{concept.code}</span>
          <span className={styles.nomConcept}>{concept.nom}</span>
        </div>

        <div className={styles.controlesDesign}>
          <select value={gabarit} onChange={(e) => setGabarit(e.target.value)}>
            {gabarits.map((g) => (
              <option key={g.id} value={g.id}>
                {g.nom}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder={t("studio_designTitre")}
            value={titre}
            onChange={(e) => setTitre(e.target.value)}
            maxLength={80}
          />
          <input
            type="text"
            placeholder={t("studio_designSousTitre")}
            value={sousTitre}
            onChange={(e) => setSousTitre(e.target.value)}
            maxLength={80}
          />
          <label className={styles.champCouleur}>
            {t("studio_designCouleurAccent")}
            <input type="color" value={accentHex} onChange={(e) => setAccentHex(e.target.value)} />
          </label>
          <button onClick={composer} disabled={enCours || !gabarit}>
            {enCours ? t("studio_designEnCours") : t("studio_designComposer")}
          </button>
        </div>

        {erreurLocale && <p className={styles.erreurExport}>{erreurLocale}</p>}
        {message && <p className={styles.messageExport}>{message}</p>}
      </div>
    </li>
  );
}
