import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { randomUUID, createHash } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { CreateStudioProjectDto } from "./dto/create-project.dto";
import { CreateStudioPhotoDto } from "./dto/create-photo.dto";
import { CreateAffinityJobDto } from "./dto/create-affinity-job.dto";
import { SoumettreQualiteDto } from "./dto/soumettre-qualite.dto";
import { RegenererConceptDto, CombinerConceptsDto, DefinirSelectionConceptDto } from "./dto/regenerer-concept.dto";
import { ExporterConceptAvanceDto } from "./dto/export-avance.dto";
import { MettreAJourParametresProjetDto } from "./dto/parametres-projet.dto";
import { CreerDesignDto } from "./dto/design-collections.dto";
import { EnvoyerMessageDirecteurDto } from "./dto/directeur-artistique.dto";
import { trouverRecette, RECETTES_AFFINITY } from "./affinity-scripts";
import { CRITERES_QUALITE, construireGrilleInitiale, calculerTotalEtVerdict, calculerSousScoresAutomatiques, type CritereQualite } from "./qualite";
import {
  analyserPhoto,
  recetteParametree,
  normaliserParametresConcept,
  MODELES_RETOUCHE_CATALOGUE,
  type ParametresPersonnalises,
} from "./recettes";
import { genererFichierExport, CONTENT_TYPE_PAR_FORMAT, EXTENSION_PAR_FORMAT } from "./export-avance";
import { composerDesign, genererApercuDesign, GABARITS_DESIGN } from "./design-gabarits";
import {
  obtenirReponseDirecteur,
  ErreurDirecteurNonConfigure,
  ErreurDirecteurIndisponible,
  type MessageHistorique,
} from "./directeur-artistique";

/**
 * Studio Créatif IA ELEGANZ — premier incrément (19 déc. 2026, cahier des
 * charges "ELEGANZ Creative Studio AI" transmis par le propriétaire).
 *
 * Portée VOLONTAIREMENT limitée à la "chaîne verticale de base" validée par
 * le propriétaire (§15, étape 2 de la feuille de route du cahier des
 * charges) : import d'une photo, diagnostic réel, trois propositions
 * créatives réellement distinctes par retouche déterministe LOCALE (voir
 * recettes.ts), comparaison, export. Pas encore dans ce service :
 *   - file d'attente de jobs asynchrone (§12 du cahier des charges) — le
 *     traitement est synchrone, adapté à 1-3 photos ; à revoir à l'étape 6
 *     "Industrialisation" (lots de 10 photos et plus) ;
 *   - automatisation Affinity (§9, étape 3 de la feuille de route) ;
 *   - moteur génératif IA / ComfyUI / API image (§10, étape 4) — le propriétaire
 *     a explicitement validé "pas encore de génération IA d'image" pour ce lot.
 *
 * Double accès (voir studio.controller.ts) :
 *   - indépendant : `shopId` null, projet rattaché uniquement à `userId` —
 *     ouvert à TOUT compte ELEGANZ authentifié ("studio photo pro" autonome) ;
 *   - intégré boutique : `shopId` renseigné à la création, jamais modifiable
 *     ensuite — pour préparer des photos de catalogue depuis le panneau Gestion.
 */
@Injectable()
export class StudioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async creerProjet(userId: string, dto: CreateStudioProjectDto, shopId?: string) {
    return this.prisma.studioProject.create({
      data: { userId, shopId: shopId ?? null, nom: dto.nom },
    });
  }

  /**
   * Côté boutique, un projet marqué PRIVE (voir StudioProject.confidentialite,
   * §11 — "Export / Paramètres" — "confidentialité") n'est listé qu'à son
   * créateur, même si tout le personnel de la boutique a accès au module —
   * c'est l'effet réel de ce réglage, pas un simple indicateur affiché sans
   * conséquence. PARTAGE_EQUIPE (valeur par défaut) garde le comportement
   * historique : visible par toute la boutique.
   */
  async listerProjets(userId: string, shopId?: string) {
    return this.prisma.studioProject.findMany({
      where: shopId
        ? { shopId, OR: [{ confidentialite: "PARTAGE_EQUIPE" }, { userId }] }
        : { userId, shopId: null },
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { photos: true } } },
    });
  }

  async obtenirProjet(userId: string, projectId: string, shopId?: string) {
    const projet = await this.prisma.studioProject.findUnique({
      where: { id: projectId },
      include: { photos: { include: { concepts: true }, orderBy: { createdAt: "asc" } } },
    });
    if (!projet) throw new NotFoundException("Projet introuvable.");
    this.verifierAcces(projet, userId, shopId);
    return projet;
  }

  /**
   * Un projet indépendant (shopId null) n'appartient qu'à son créateur ; un
   * projet intégré boutique (shopId renseigné) est déjà protégé en amont par
   * ShopMembershipGuard sur la route — ce contrôle supplémentaire empêche
   * seulement qu'un projet d'UNE boutique soit lu via la route indépendante
   * d'un autre utilisateur qui en connaîtrait l'identifiant.
   */
  private verifierAcces(projet: { userId: string; shopId: string | null }, userId: string, shopId?: string) {
    if (shopId) {
      if (projet.shopId !== shopId) throw new ForbiddenException("Ce projet n'appartient pas à cette boutique.");
      return;
    }
    if (projet.shopId !== null || projet.userId !== userId) {
      throw new ForbiddenException("Vous n'avez pas accès à ce projet.");
    }
  }

  async creerUrlUploadPhoto(userId: string, projectId: string, contentType: string, shopId?: string) {
    const projet = await this.prisma.studioProject.findUnique({ where: { id: projectId } });
    if (!projet) throw new NotFoundException("Projet introuvable.");
    this.verifierAcces(projet, userId, shopId);
    return this.storage.creerUrlUpload(`studio/${projectId}/originaux`, contentType);
  }

  /**
   * Appelé par le client juste après son PUT direct réussi vers R2. Déclenche
   * aussitôt le traitement complet (diagnostic + 3 concepts) — synchrone
   * pour ce premier incrément (voir l'en-tête de ce fichier). Une erreur de
   * traitement (fichier corrompu, format illisible...) ne fait jamais
   * échouer la requête par un 500 muet : la photo est créée avec le statut
   * ECHEC et le message d'erreur réel, visible dans l'interface — jamais un
   * blocage invisible (§4 du cahier des charges : "tout blocage doit être
   * visible dans le tableau de bord").
   */
  /**
   * Étape 6 "Industrialisation" (19 déc. 2026, cahier des charges §15 :
   * "10 photos × 3 variantes, reprise...") — jusqu'ici ajouterPhoto()
   * traitait l'image EN LIGNE dans la requête HTTP (diagnostic + 3 recettes
   * sharp synchrones), viable pour 1-3 photos mais pas pour un vrai lot : la
   * requête du navigateur resterait ouverte des dizaines de secondes, et une
   * coupure réseau en cours de route aurait perdu le travail déjà fait sans
   * aucune trace. Cette méthode ne fait plus que CRÉER la ligne en statut
   * IMPORTEE (file d'attente persistante en base, pas en mémoire) ; le
   * traitement réel est repris par StudioProcessingService (voir ce
   * fichier), qui tourne en tâche de fond et peut survivre un redémarrage —
   * voir son en-tête pour la logique de reprise et de limitation de
   * concurrence.
   */
  async ajouterPhoto(userId: string, projectId: string, dto: CreateStudioPhotoDto, shopId?: string) {
    const projet = await this.prisma.studioProject.findUnique({ where: { id: projectId } });
    if (!projet) throw new NotFoundException("Projet introuvable.");
    this.verifierAcces(projet, userId, shopId);

    const prefixAttendu = `studio/${projectId}/originaux/`;
    if (!dto.key.startsWith(prefixAttendu)) {
      throw new BadRequestException("Cette clé de stockage ne correspond pas à ce projet.");
    }

    // Audit QA du 19 déc. 2026 : la limite "import par lot jusqu'à 15 photos"
    // n'existait jusqu'ici que côté client (StudioWorkspace.tsx,
    // MAX_PHOTOS_PAR_IMPORT) — un appel direct à cette route, en boucle,
    // pouvait saturer la file d'attente de StudioProcessingService sans
    // aucune limite réelle. On applique ici la même marge de confort, mais
    // sur les photos PAS ENCORE TERMINÉES (IMPORTEE/EN_PRODUCTION) plutôt que
    // sur le total du projet : un projet qui accumule, au fil du temps, des
    // dizaines de photos déjà PRETE/ECHEC reste parfaitement légitime — ce
    // qu'il faut éviter, c'est un lot massif qui engorgerait la file en une
    // seule fois (le risque que le commentaire du composant front décrit).
    const MAX_PHOTOS_EN_ATTENTE_PAR_PROJET = 15;
    const enAttente = await this.prisma.studioPhoto.count({
      where: { projectId, statut: { in: ["IMPORTEE", "EN_PRODUCTION"] } },
    });
    if (enAttente >= MAX_PHOTOS_EN_ATTENTE_PAR_PROJET) {
      throw new BadRequestException(
        `Trop de photos en attente de traitement pour ce projet (${MAX_PHOTOS_EN_ATTENTE_PAR_PROJET} maximum à la fois). Attendez que le lot en cours se termine avant d'en importer d'autres.`,
      );
    }

    return this.prisma.studioPhoto.create({
      data: {
        id: randomUUID(),
        projectId,
        originalKey: dto.key,
        originalUrl: dto.publicUrl,
        // Dimensions/poids réels renseignés par le worker une fois le
        // fichier effectivement relu et décodé (ci-dessous, 0 est un
        // placeholder explicite, jamais affiché tel quel côté interface
        // tant que statut === IMPORTEE).
        largeurOriginale: 0,
        hauteurOriginale: 0,
        formatOriginal: dto.contentType,
        poidsOctets: 0,
        statut: "IMPORTEE",
      },
      include: { concepts: true },
    });
  }

  async obtenirPhoto(userId: string, photoId: string, shopId?: string) {
    const photo = await this.prisma.studioPhoto.findUnique({
      where: { id: photoId },
      include: { concepts: true, project: true },
    });
    if (!photo) throw new NotFoundException("Photo introuvable.");
    this.verifierAcces(photo.project, userId, shopId);
    return photo;
  }

  /**
   * "La gestion des erreurs" / "la reprise après interruption" (cahier des
   * charges, audit du 19-20 déc. 2026) : avant cette méthode, une photo
   * passée en ECHEC (ex. le bug esModuleInterop corrigé en 97197df) restait
   * bloquée là pour toujours — aucune route ne la remettait jamais en file,
   * et l'interface affichait même "Traitement en cours..." sous le message
   * d'erreur (voir GalerieValidation.tsx, corrigé le même jour), ce qui
   * laissait croire à un blocage silencieux alors que rien n'était prévu
   * pour en sortir. Cette route ne retraite rien elle-même : elle remet
   * juste la photo en IMPORTEE, efface l'erreur et le diagnostic précédents
   * (des données d'un essai qui n'a jamais abouti, jamais affichées comme
   * si elles décrivaient un résultat réel), et laisse StudioProcessingService
   * la reprendre à son prochain tick (5 secondes), exactement comme une
   * photo neuve. (`diagnostic` n'est jamais écrit en base en cas d'échec —
   * voir studio-processing.service.ts::traiterUnePhoto — donc seul `erreur`
   * a besoin d'être explicitement effacé ici.)
   */
  async reessayerPhoto(userId: string, photoId: string, shopId?: string) {
    const photo = await this.prisma.studioPhoto.findUnique({ where: { id: photoId }, include: { project: true } });
    if (!photo) throw new NotFoundException("Photo introuvable.");
    this.verifierAcces(photo.project, userId, shopId);
    if (photo.statut !== "ECHEC") {
      throw new BadRequestException(
        `Cette photo n'est pas en échec (statut actuel : ${photo.statut}) — rien à réessayer.`,
      );
    }
    return this.prisma.studioPhoto.update({
      where: { id: photoId },
      data: { statut: "IMPORTEE", erreur: null },
    });
  }

  /**
   * Retrait d'une photo (20 déc. 2026, signalement : "aucune option pour le
   * retrait encore moins la suppression des images chargées ou dans
   * galerie" — jusqu'ici aucune route ne permettait de sortir une photo
   * importée par erreur, en double, ou simplement non retenue, de la
   * galerie d'un projet). Suppression définitive de l'enregistrement
   * StudioPhoto : le schéma cascade déjà proprement vers StudioConcept
   * (→ StudioConceptRevision), AffinityBridgeJob et
   * StudioMessageDirecteur (onDelete: Cascade sur les trois, voir
   * schema.prisma) — rien d'orphelin ne reste en base.
   *
   * Limite connue et assumée : le fichier original et les exports déjà
   * générés restent sur le stockage objet (R2) — StorageService n'expose
   * aujourd'hui aucune suppression d'objet, sur aucun module de la
   * plateforme (jamais ajoutée nulle part ailleurs non plus) ; en ajouter
   * une uniquement ici, à la hâte, risquerait de supprimer un fichier
   * encore référencé ailleurs (ex. export déjà partagé) sans la revue que
   * mérite une suppression de stockage. Retirer la photo de la galerie
   * (ce que demande le signalement) ne nécessite pas d'attendre ce travail
   * séparé.
   */
  async supprimerPhoto(userId: string, photoId: string, shopId?: string) {
    const photo = await this.prisma.studioPhoto.findUnique({ where: { id: photoId }, include: { project: true } });
    if (!photo) throw new NotFoundException("Photo introuvable.");
    this.verifierAcces(photo.project, userId, shopId);
    await this.prisma.studioPhoto.delete({ where: { id: photoId } });
    return { id: photoId };
  }

  // ─────────────────────────────────────────────────────────────────────
  // Grille qualité à 100 points (19 déc. 2026, étape 5 "Qualité", §13 du
  // cahier des charges). Les 2 critères automatiques (nettete_details,
  // export) sont déjà remplis à la création du concept (voir
  // studio-processing.service.ts) ; cette route laisse un humain — le rôle
  // "Contrôleur qualité" du §4 — compléter ou ajuster n'importe quel
  // critère de la grille (y compris, s'il le juge nécessaire et le
  // documente dans `commentaire`, corriger un critère automatique) et
  // signaler un défaut critique. Le total/verdict ne sont JAMAIS acceptés
  // du client : toujours recalculés ici à partir des points soumis (voir
  // qualite.ts::calculerTotalEtVerdict), pour qu'aucun verdict "candidat
  // premium" ne puisse être forgé côté client.
  // ─────────────────────────────────────────────────────────────────────

  async soumettreQualiteConcept(userId: string, conceptId: string, dto: SoumettreQualiteDto, shopId?: string) {
    const concept = await this.prisma.studioConcept.findUnique({
      where: { id: conceptId },
      include: { photo: { include: { project: true } } },
    });
    if (!concept) throw new NotFoundException("Concept introuvable.");
    this.verifierAcces(concept.photo.project, userId, shopId);

    const grilleActuelle: CritereQualite[] =
      (concept.qualiteCriteres as unknown as CritereQualite[] | null) ?? construireGrilleInitiale();

    for (const soumis of dto.criteres) {
      const definition = CRITERES_QUALITE.find((c) => c.cle === soumis.cle);
      if (!definition) {
        throw new BadRequestException(`Critère qualité inconnu : "${soumis.cle}".`);
      }
      if (
        typeof soumis.pointsObtenus !== "number" ||
        soumis.pointsObtenus < 0 ||
        soumis.pointsObtenus > definition.pointsMax
      ) {
        throw new BadRequestException(
          `"${definition.libelle}" doit être noté entre 0 et ${definition.pointsMax} points.`,
        );
      }
      const critereAMettreAJour = grilleActuelle.find((c) => c.cle === soumis.cle);
      if (critereAMettreAJour) {
        critereAMettreAJour.pointsObtenus = soumis.pointsObtenus;
        critereAMettreAJour.commentaire = soumis.commentaire ?? critereAMettreAJour.commentaire;
      }
    }

    const defautCritique = dto.defautCritique ?? concept.qualiteDefautCritique ?? false;
    const { total, verdict } = calculerTotalEtVerdict(grilleActuelle, defautCritique);

    return this.prisma.studioConcept.update({
      where: { id: conceptId },
      data: {
        qualiteCriteres: grilleActuelle as unknown as object,
        qualiteTotal: total,
        qualiteVerdict: verdict,
        qualiteDefautCritique: defautCritique,
        qualiteValideeParUserId: userId,
        qualiteValideeAt: new Date(),
      },
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // Pont Affinity (19 déc. 2026) — voir le commentaire au-dessus du modèle
  // AffinityBridgeJob dans schema.prisma pour l'architecture (file d'attente
  // consommée par un agent-pont tournant sur l'ordinateur du propriétaire,
  // jamais atteignable directement depuis Railway).
  // ─────────────────────────────────────────────────────────────────────

  /**
   * Crée un travail en attente. `demandeParUserId` est toujours l'appelant
   * réel (peut différer du propriétaire du projet pour un membre boutique
   * autorisé) — jamais déduit du projet.
   */
  async creerJobAffinity(userId: string, photoId: string, dto: CreateAffinityJobDto, shopId?: string) {
    const photo = await this.prisma.studioPhoto.findUnique({
      where: { id: photoId },
      include: { project: true },
    });
    if (!photo) throw new NotFoundException("Photo introuvable.");
    this.verifierAcces(photo.project, userId, shopId);

    if (dto.conceptId) {
      const concept = await this.prisma.studioConcept.findUnique({ where: { id: dto.conceptId } });
      if (!concept || concept.photoId !== photoId) {
        throw new BadRequestException("Ce concept n'appartient pas à cette photo.");
      }
    }

    const recette = trouverRecette(dto.scriptId);
    for (const cle of recette.parametresAttendus) {
      if (!dto.parametres?.[cle]) {
        throw new BadRequestException(`Paramètre requis manquant pour ${dto.scriptId} : "${cle}".`);
      }
    }
    // "corriger seulement une zone" (19 déc. 2026, §11) — zoneSelectionnee
    // est facultatif sur toute recette (voir affinity-scripts.ts), mais
    // quand il est fourni son format doit être fiable AVANT d'être mis en
    // file pour l'agent-pont : jamais une valeur non vérifiée qui ferait
    // planter un script côté agent plus tard, hors de notre contrôle.
    if (dto.parametres?.zoneSelectionnee !== undefined) {
      const composantes = dto.parametres.zoneSelectionnee.split(",").map(Number);
      const valide =
        composantes.length === 4 && composantes.every((n) => Number.isFinite(n) && n >= 0 && n <= 1);
      if (!valide) {
        throw new BadRequestException(
          'Format invalide pour "zoneSelectionnee" — attendu "x,y,largeur,hauteur", quatre nombres entre 0 et 1.',
        );
      }
    }

    // Plafond mensuel (§11, "Export / Paramètres" — "plafonds") : seul
    // levier de contrôle des coûts honnête disponible tant qu'aucun coût
    // monétaire n'est mesuré (voir COST_MODEL.md) — on borne le VOLUME réel
    // de travaux Affinity du projet, jamais un montant inventé. Compté sur
    // le mois civil courant, à l'échelle du PROJET entier (toutes photos),
    // jamais seulement cette photo.
    if (photo.project.plafondJobsAffinityMensuel !== null) {
      const debutMoisCourant = new Date();
      debutMoisCourant.setDate(1);
      debutMoisCourant.setHours(0, 0, 0, 0);
      const nbJobsCeMois = await this.prisma.affinityBridgeJob.count({
        where: { photo: { projectId: photo.projectId }, createdAt: { gte: debutMoisCourant } },
      });
      if (nbJobsCeMois >= photo.project.plafondJobsAffinityMensuel) {
        throw new BadRequestException(
          `Plafond mensuel de ${photo.project.plafondJobsAffinityMensuel} travaux Affinity atteint pour ce projet ce mois-ci. Modifiez le plafond dans Export / Paramètres pour continuer.`,
        );
      }
    }

    return this.prisma.affinityBridgeJob.create({
      data: {
        photoId,
        conceptId: dto.conceptId ?? null,
        demandeParUserId: userId,
        type: recette.type,
        scriptId: dto.scriptId,
        parametres: dto.parametres ?? {},
      },
    });
  }

  async listerJobsAffinity(userId: string, photoId: string, shopId?: string) {
    const photo = await this.prisma.studioPhoto.findUnique({ where: { id: photoId }, include: { project: true } });
    if (!photo) throw new NotFoundException("Photo introuvable.");
    this.verifierAcces(photo.project, userId, shopId);
    return this.prisma.affinityBridgeJob.findMany({ where: { photoId }, orderBy: { createdAt: "desc" } });
  }

  /**
   * Journal GLOBAL des travaux Affinity de CE compte (19 déc. 2026, §11 :
   * "Centre Affinity" — "historique des opérations"), toutes photos et
   * tous projets confondus — scopé par `demandeParUserId`, jamais par
   * boutique (même règle que listerJobsEnAttente : un seul agent-pont
   * tourne sur l'ordinateur d'UNE personne, le paramètre shopId n'est donc
   * accepté ici que pour que la route existe des deux côtés — il n'est
   * jamais utilisé pour filtrer).
   */
  async listerJournalAffinity(userId: string) {
    return this.prisma.affinityBridgeJob.findMany({
      where: { demandeParUserId: userId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        photo: { select: { id: true, originalUrl: true, project: { select: { nom: true } } } },
        concept: { select: { id: true, nom: true, code: true } },
      },
    });
  }

  /**
   * Catalogue des opérations prédéfinies du pont Affinity (19 déc. 2026,
   * §11 : "identification des outils disponibles"). C'est le catalogue
   * FIXE de RECETTES_AFFINITY (affinity-scripts.ts) — jamais une détection
   * en temps réel de ce qui est installé sur l'ordinateur de la personne
   * (aucune capacité de scanner son poste n'existe) : le Centre Affinity
   * l'affiche honnêtement comme "opérations disponibles via ce pont",
   * jamais comme un diagnostic live de son installation Affinity.
   */
  listerCapacitesAffinity() {
    return Object.values(RECETTES_AFFINITY).map((r) => ({
      scriptId: r.scriptId,
      type: r.type,
      titre: r.titre,
      description: r.description,
      parametresAttendus: r.parametresAttendus,
      parametresFacultatifs: r.parametresFacultatifs ?? [],
    }));
  }

  /**
   * File d'attente de l'agent-pont — SCOPÉE PAR UTILISATEUR, jamais par
   * boutique : l'agent tourne sur l'ordinateur d'UNE personne connectée à
   * son propre compte ELEGANZ, qui peut avoir des travaux venant aussi bien
   * de projets indépendants que de projets de boutiques dont elle est
   * propriétaire/manager.
   */
  async listerJobsEnAttente(userId: string) {
    return this.prisma.affinityBridgeJob.findMany({
      where: { demandeParUserId: userId, statut: "EN_ATTENTE" },
      orderBy: { createdAt: "asc" },
      include: { photo: true, concept: true },
    });
  }

  private async obtenirJobPourAgent(userId: string, jobId: string) {
    const job = await this.prisma.affinityBridgeJob.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException("Travail introuvable.");
    if (job.demandeParUserId !== userId) {
      throw new ForbiddenException("Ce travail n'a pas été demandé par ce compte.");
    }
    return job;
  }

  async prendreEnChargeJob(userId: string, jobId: string, nomAgent: string) {
    const job = await this.obtenirJobPourAgent(userId, jobId);
    if (job.statut !== "EN_ATTENTE") {
      throw new BadRequestException(`Ce travail n'est plus en attente (statut actuel : ${job.statut}).`);
    }
    return this.prisma.affinityBridgeJob.update({
      where: { id: jobId },
      data: { statut: "EN_COURS", pris_en_charge_par: nomAgent, demarreAt: new Date() },
    });
  }

  async creerUrlResultatJob(userId: string, jobId: string, contentType: string) {
    await this.obtenirJobPourAgent(userId, jobId);
    return this.storage.creerUrlUpload(`studio/affinity-resultats/${jobId}`, contentType);
  }

  async terminerJob(userId: string, jobId: string, resultatKey: string, resultatUrl: string) {
    await this.obtenirJobPourAgent(userId, jobId);
    return this.prisma.affinityBridgeJob.update({
      where: { id: jobId },
      data: { statut: "TERMINE", resultatKey, resultatUrl, termineAt: new Date() },
    });
  }

  async echouerJob(userId: string, jobId: string, erreur: string) {
    await this.obtenirJobPourAgent(userId, jobId);
    return this.prisma.affinityBridgeJob.update({
      where: { id: jobId },
      data: { statut: "ECHEC", erreur, termineAt: new Date() },
    });
  }

  /**
   * Tableau Production / Qualité (19 déc. 2026, §11) : "File réelle,
   * progression, incidents, reprises, coûts, audits et défauts." Même
   * filtre d'accès que listerProjets (shopId ? toute la boutique :
   * seulement les projets indépendants DE CE compte) — jamais les projets
   * d'un autre compte ni d'une autre boutique.
   *
   * Honnêteté sur "coûts" : aucun suivi de coût monétaire par projet
   * n'existe dans ce module (voir docs/studio/COST_MODEL.md, "Pas de suivi
   * de coût par projet ou par boutique dans la base de données") — le seul
   * chiffre réel disponible est le VOLUME de travaux Affinity demandés
   * (proxy honnête de la consommation du quota Canva partagé), jamais un
   * montant inventé.
   */
  async obtenirTableauProductionQualite(userId: string, shopId?: string) {
    const whereProjet = shopId ? { shopId } : { userId, shopId: null };

    const photos = await this.prisma.studioPhoto.findMany({
      where: { project: whereProjet },
      include: {
        project: { select: { id: true, nom: true } },
        concepts: {
          select: { id: true, code: true, qualiteVerdict: true, qualiteTotal: true, qualiteDefautCritique: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    });

    type PhotoTableauBord = {
      id: string;
      originalUrl: string;
      statut: string;
      erreur: string | null;
      project: { id: string; nom: string };
      concepts: {
        id: string;
        code: string;
        qualiteVerdict: string | null;
        qualiteTotal: number | null;
        qualiteDefautCritique: boolean;
      }[];
    };

    const parStatut: Record<string, number> = {};
    for (const p of photos as PhotoTableauBord[]) parStatut[p.statut] = (parStatut[p.statut] ?? 0) + 1;

    const incidents = (photos as PhotoTableauBord[])
      .filter((p) => p.statut === "ECHEC")
      .map((p) => ({ id: p.id, originalUrl: p.originalUrl, erreur: p.erreur, projetNom: p.project.nom }));

    const aReprendre = (photos as PhotoTableauBord[])
      .map((p) => ({
        id: p.id,
        originalUrl: p.originalUrl,
        projetNom: p.project.nom,
        concepts: p.concepts.filter(
          (c) => c.qualiteVerdict === "REPRISE" || c.qualiteVerdict === "CORRECTION_CIBLEE" || c.qualiteDefautCritique,
        ),
      }))
      .filter((p) => p.concepts.length > 0);

    const volumeJobsAffinity = await this.prisma.affinityBridgeJob.count({
      where: { photo: { project: whereProjet } },
    });

    return {
      totalPhotos: photos.length,
      parStatut,
      incidents,
      aReprendre,
      volumeJobsAffinity,
    };
  }

  // ─────────────────────────────────────────────────────────────────────
  // Historique de versions, régénération et combinaison (19 déc. 2026,
  // §11 du cahier des charges : "revenir à une version", "régénérer une
  // seule variante", "combiner décor et lumière"). Voir recettes.ts pour
  // le moteur partagé (recetteParametree) et ce que "combiner" signifie
  // réellement sur un moteur déterministe (des réglages, jamais un montage
  // de pixels de deux images — un vrai changement de décor reste du
  // ressort du pont Affinity).
  // ─────────────────────────────────────────────────────────────────────

  private async obtenirConceptAvecAcces(userId: string, conceptId: string, shopId?: string) {
    const concept = await this.prisma.studioConcept.findUnique({
      where: { id: conceptId },
      include: { photo: { include: { project: true } } },
    });
    if (!concept) throw new NotFoundException("Concept introuvable.");
    this.verifierAcces(concept.photo.project, userId, shopId);
    return concept;
  }

  /**
   * Archive l'état COURANT d'un concept (fichiers + grille qualité) en une
   * nouvelle StudioConceptRevision, AVANT de le remplacer. Les fichiers sont
   * recopiés vers un chemin d'historique dédié (download + re-upload —
   * StorageService n'expose pas d'opération de copie serveur à serveur) :
   * sans cette recopie, écraser le chemin "en direct" aurait aussi changé
   * le contenu pointé par l'URL déjà stockée dans la révision archivée.
   */
  private async archiverEtatActuel(
    concept: { id: string; photoId: string; code: string; recette: string; parametres: unknown; previewKey: string | null; exportKey: string | null; qualiteCriteres: unknown; qualiteTotal: number | null; qualiteVerdict: string | null },
    projectId: string,
    origine: "regeneration_parametree" | "combinaison" | "restauration",
  ) {
    const numero = (await this.prisma.studioConceptRevision.count({ where: { conceptId: concept.id } })) + 1;

    let previewHist: { key: string; publicUrl: string } | null = null;
    let exportHist: { key: string; publicUrl: string } | null = null;
    if (concept.previewKey && concept.exportKey) {
      const [previewBuf, exportBuf] = await Promise.all([
        this.storage.telechargerObjet(concept.previewKey),
        this.storage.telechargerObjet(concept.exportKey),
      ]);
      const prefixeHist = `studio/${projectId}/photos/${concept.photoId}/${concept.code}/historique/${concept.id}/${numero}`;
      [previewHist, exportHist] = await Promise.all([
        this.storage.televerserBuffer(`${prefixeHist}/apercu.jpg`, previewBuf, "image/jpeg"),
        this.storage.televerserBuffer(`${prefixeHist}/export.jpg`, exportBuf, "image/jpeg"),
      ]);
    }

    await this.prisma.studioConceptRevision.create({
      data: {
        conceptId: concept.id,
        numero,
        origine,
        recette: concept.recette,
        parametres: (concept.parametres ?? {}) as object,
        previewUrl: previewHist?.publicUrl ?? null,
        previewKey: previewHist?.key ?? null,
        exportUrl: exportHist?.publicUrl ?? null,
        exportKey: exportHist?.key ?? null,
        qualiteCriteres: (concept.qualiteCriteres ?? undefined) as object | undefined,
        qualiteTotal: concept.qualiteTotal,
        qualiteVerdict: concept.qualiteVerdict as never,
      },
    });
  }

  async definirSelectionConcept(userId: string, conceptId: string, dto: DefinirSelectionConceptDto, shopId?: string) {
    await this.obtenirConceptAvecAcces(userId, conceptId, shopId);
    return this.prisma.studioConcept.update({
      where: { id: conceptId },
      data: { selectionnee: dto.selectionnee },
    });
  }

  async listerRevisionsConcept(userId: string, conceptId: string, shopId?: string) {
    await this.obtenirConceptAvecAcces(userId, conceptId, shopId);
    return this.prisma.studioConceptRevision.findMany({
      where: { conceptId },
      orderBy: { numero: "desc" },
    });
  }

  async regenererConcept(userId: string, conceptId: string, dto: RegenererConceptDto, shopId?: string) {
    const concept = await this.obtenirConceptAvecAcces(userId, conceptId, shopId);

    await this.archiverEtatActuel(concept, concept.photo.projectId, "regeneration_parametree");

    // Repart des paramètres actuels du concept (normalisés), puis applique
    // seulement les champs fournis dans la requête — jamais une
    // réinitialisation totale si l'utilisateur n'ajuste qu'un seul curseur.
    const parametresActuels = normaliserParametresConcept(concept.recette, concept.parametres);
    const parametresVoulus: Partial<ParametresPersonnalises> = { ...parametresActuels, ...dto };

    const originalBuffer = await this.storage.telechargerObjet(concept.photo.originalKey);
    const { diagnostic, orienteeBuffer } = await analyserPhoto(originalBuffer);
    const resultat = await recetteParametree(orienteeBuffer, parametresVoulus);

    const prefixeConcept = `studio/${concept.photo.projectId}/photos/${concept.photoId}/${concept.code}`;
    const [preview, exportFichier] = await Promise.all([
      this.storage.televerserBuffer(`${prefixeConcept}/apercu.jpg`, resultat.preview, "image/jpeg"),
      this.storage.televerserBuffer(`${prefixeConcept}/export.jpg`, resultat.export, "image/jpeg"),
    ]);

    // Nouvelle image = nouvelle grille qualité. Les 2 critères mesurables
    // sont recalculés ; les 8 critères humains repartent à zéro — un
    // jugement porté sur l'ANCIENNE image ne vaut pas pour la nouvelle
    // (voir qualite.ts).
    const grille = construireGrilleInitiale();
    const automatiques = await calculerSousScoresAutomatiques(diagnostic, resultat.export);
    for (const critere of grille) {
      const auto = automatiques[critere.cle as "nettete_details" | "export"];
      if (auto) {
        critere.pointsObtenus = auto.points;
        critere.commentaire = auto.commentaire;
      }
    }
    const { total, verdict } = calculerTotalEtVerdict(grille, false);

    return this.prisma.studioConcept.update({
      where: { id: conceptId },
      data: {
        recette: "regeneration_parametree_v1",
        intention: "Variante régénérée avec des réglages personnalisés.",
        parametres: resultat.parametres as unknown as object,
        previewUrl: preview.publicUrl,
        previewKey: preview.key,
        exportUrl: exportFichier.publicUrl,
        exportKey: exportFichier.key,
        qualiteCriteres: grille as unknown as object,
        qualiteTotal: total,
        qualiteVerdict: verdict,
        qualiteDefautCritique: false,
        qualiteValideeParUserId: null,
        qualiteValideeAt: null,
      },
      include: { revisions: { orderBy: { numero: "desc" } } },
    });
  }

  async restaurerRevisionConcept(userId: string, conceptId: string, revisionId: string, shopId?: string) {
    const concept = await this.obtenirConceptAvecAcces(userId, conceptId, shopId);
    const revision = await this.prisma.studioConceptRevision.findUnique({ where: { id: revisionId } });
    if (!revision || revision.conceptId !== conceptId) {
      throw new NotFoundException("Version introuvable pour ce concept.");
    }

    // L'état courant devient lui aussi une révision avant d'être remplacé —
    // une restauration n'efface jamais rien, elle s'ajoute à l'historique
    // (§11 : "les corrections ne doivent pas effacer les autres choix").
    await this.archiverEtatActuel(concept, concept.photo.projectId, "restauration");

    // Recopie les fichiers de la révision choisie vers le chemin "en
    // direct" du concept (même raison que dans archiverEtatActuel : pas
    // d'opération de copie serveur à serveur disponible).
    let previewLive = { url: concept.previewUrl, key: concept.previewKey };
    let exportLive = { url: concept.exportUrl, key: concept.exportKey };
    if (revision.previewKey && revision.exportKey) {
      const [previewBuf, exportBuf] = await Promise.all([
        this.storage.telechargerObjet(revision.previewKey),
        this.storage.telechargerObjet(revision.exportKey),
      ]);
      const prefixeConcept = `studio/${concept.photo.projectId}/photos/${concept.photoId}/${concept.code}`;
      const [preview, exportFichier] = await Promise.all([
        this.storage.televerserBuffer(`${prefixeConcept}/apercu.jpg`, previewBuf, "image/jpeg"),
        this.storage.televerserBuffer(`${prefixeConcept}/export.jpg`, exportBuf, "image/jpeg"),
      ]);
      previewLive = { url: preview.publicUrl, key: preview.key };
      exportLive = { url: exportFichier.publicUrl, key: exportFichier.key };
    }

    return this.prisma.studioConcept.update({
      where: { id: conceptId },
      data: {
        recette: revision.recette ?? concept.recette,
        parametres: (revision.parametres ?? {}) as object,
        previewUrl: previewLive.url,
        previewKey: previewLive.key,
        exportUrl: exportLive.url,
        exportKey: exportLive.key,
        qualiteCriteres: (revision.qualiteCriteres ?? undefined) as object | undefined,
        qualiteTotal: revision.qualiteTotal,
        qualiteVerdict: revision.qualiteVerdict,
        qualiteDefautCritique: false,
        qualiteValideeParUserId: null,
        qualiteValideeAt: null,
      },
      include: { revisions: { orderBy: { numero: "desc" } } },
    });
  }

  async combinerConcepts(userId: string, photoId: string, dto: CombinerConceptsDto, shopId?: string) {
    const photo = await this.prisma.studioPhoto.findUnique({
      where: { id: photoId },
      include: { project: true, concepts: true },
    });
    if (!photo) throw new NotFoundException("Photo introuvable.");
    this.verifierAcces(photo.project, userId, shopId);

    const conceptLumiere = photo.concepts.find((c: { id: string }) => c.id === dto.conceptLumiereId);
    const conceptCouleur = photo.concepts.find((c: { id: string }) => c.id === dto.conceptCouleurId);
    if (!conceptLumiere || !conceptCouleur) {
      throw new BadRequestException("Les deux concepts à combiner doivent appartenir à cette photo.");
    }

    const paramsLumiere = normaliserParametresConcept(conceptLumiere.recette, conceptLumiere.parametres);
    const paramsCouleur = normaliserParametresConcept(conceptCouleur.recette, conceptCouleur.parametres);
    const parametresCombines: Partial<ParametresPersonnalises> = {
      pente: paramsLumiere.pente,
      liftExposition: paramsLumiere.liftExposition,
      rechauffement: paramsCouleur.rechauffement,
      saturation: paramsCouleur.saturation,
      sigmaNettete: Math.max(paramsLumiere.sigmaNettete, paramsCouleur.sigmaNettete),
      noirEtBlanc: paramsCouleur.noirEtBlanc,
    };

    const originalBuffer = await this.storage.telechargerObjet(photo.originalKey);
    const { diagnostic, orienteeBuffer } = await analyserPhoto(originalBuffer);
    const resultat = await recetteParametree(orienteeBuffer, parametresCombines);

    const conceptId = randomUUID();
    const prefixeConcept = `studio/${photo.projectId}/photos/${photoId}/EXTRA-${conceptId}`;
    const [preview, exportFichier] = await Promise.all([
      this.storage.televerserBuffer(`${prefixeConcept}/apercu.jpg`, resultat.preview, "image/jpeg"),
      this.storage.televerserBuffer(`${prefixeConcept}/export.jpg`, resultat.export, "image/jpeg"),
    ]);

    const grille = construireGrilleInitiale();
    const automatiques = await calculerSousScoresAutomatiques(diagnostic, resultat.export);
    for (const critere of grille) {
      const auto = automatiques[critere.cle as "nettete_details" | "export"];
      if (auto) {
        critere.pointsObtenus = auto.points;
        critere.commentaire = auto.commentaire;
      }
    }
    const { total, verdict } = calculerTotalEtVerdict(grille, false);

    return this.prisma.studioConcept.create({
      data: {
        id: conceptId,
        photoId,
        code: "EXTRA",
        nom: `Combinaison (${conceptLumiere.nom} × ${conceptCouleur.nom})`,
        intention: `Lumière/contraste de « ${conceptLumiere.nom} », teinte/couleur de « ${conceptCouleur.nom} » — même photo source, aucun montage de décor réel (voir le pont Affinity pour cela).`,
        recette: "combinaison_v1",
        parametres: resultat.parametres as unknown as object,
        previewUrl: preview.publicUrl,
        previewKey: preview.key,
        exportUrl: exportFichier.publicUrl,
        exportKey: exportFichier.key,
        qualiteCriteres: grille as unknown as object,
        qualiteTotal: total,
        qualiteVerdict: verdict,
      },
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // Export / Paramètres dédié (19 déc. 2026, §11 : "Formats, destinations,
  // profils, confidentialité, ressources, intégrations et plafonds.") —
  // voir export-avance.ts pour le moteur de ré-encodage et le commentaire
  // au-dessus de StudioProject/StudioExport dans schema.prisma pour l'effet
  // réel de chaque réglage. "Destinations" et "intégrations" (connecteurs
  // externes) ne sont PAS construites ici : aucune intégration (Drive,
  // email...) n'existe dans ce module, le lien de téléchargement direct
  // reste la seule destination réelle — honnêtement affiché comme tel côté
  // interface, jamais présenté comme un envoi vers un service tiers.
  // ─────────────────────────────────────────────────────────────────────

  async obtenirParametresProjet(userId: string, projectId: string, shopId?: string) {
    const projet = await this.prisma.studioProject.findUnique({ where: { id: projectId } });
    if (!projet) throw new NotFoundException("Projet introuvable.");
    this.verifierAcces(projet, userId, shopId);

    const debutMoisCourant = new Date();
    debutMoisCourant.setDate(1);
    debutMoisCourant.setHours(0, 0, 0, 0);
    const volumeJobsAffinityCeMois = await this.prisma.affinityBridgeJob.count({
      where: { photo: { projectId }, createdAt: { gte: debutMoisCourant } },
    });

    return {
      confidentialite: projet.confidentialite,
      plafondJobsAffinityMensuel: projet.plafondJobsAffinityMensuel,
      formatExportDefaut: projet.formatExportDefaut,
      resolutionExportDefaut: projet.resolutionExportDefaut,
      gabaritCollectionDefaut: projet.gabaritCollectionDefaut,
      volumeJobsAffinityCeMois,
    };
  }

  async mettreAJourParametresProjet(
    userId: string,
    projectId: string,
    dto: MettreAJourParametresProjetDto,
    shopId?: string,
  ) {
    const projet = await this.prisma.studioProject.findUnique({ where: { id: projectId } });
    if (!projet) throw new NotFoundException("Projet introuvable.");
    this.verifierAcces(projet, userId, shopId);

    // Undefined = champ omis, garde la valeur actuelle (comportement natif
    // de Prisma `update`) ; null = remet explicitement à vide (plafond
    // retiré, format/résolution par défaut effacés) — jamais confondu.
    return this.prisma.studioProject.update({
      where: { id: projectId },
      data: {
        confidentialite: dto.confidentialite,
        plafondJobsAffinityMensuel: dto.plafondJobsAffinityMensuel,
        formatExportDefaut: dto.formatExportDefaut,
        resolutionExportDefaut: dto.resolutionExportDefaut,
        gabaritCollectionDefaut: dto.gabaritCollectionDefaut,
      },
    });
  }

  /**
   * Génère le fichier (format/résolution demandés), l'envoie dans le
   * stockage sous un chemin dédié "exports/" (jamais le chemin canonique
   * `export.jpg` du concept — non-destructif, comme l'historique de
   * versions) et enregistre la trace StudioExport (checksum réel inclus).
   */
  private async genererEtEnregistrerExport(
    concept: { id: string; code: string; exportKey: string | null },
    photo: { id: string; projectId: string; largeurOriginale: number; hauteurOriginale: number },
    dto: ExporterConceptAvanceDto,
    userId: string,
  ) {
    if (!concept.exportKey) {
      throw new BadRequestException(
        "Cette variante n'a pas encore de fichier d'export — réessayez une fois le traitement terminé.",
      );
    }

    const bufferSource = await this.storage.telechargerObjet(concept.exportKey);
    let fichier: Awaited<ReturnType<typeof genererFichierExport>>;
    try {
      fichier = await genererFichierExport({
        bufferSource,
        format: dto.format,
        resolution: dto.resolution,
        largeurOriginale: photo.largeurOriginale,
        hauteurOriginale: photo.hauteurOriginale,
      });
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : "Export impossible pour ce format/cette résolution.",
      );
    }

    const checksum = createHash("sha256").update(fichier.buffer).digest("hex");
    const nomFichier = `export-${dto.resolution}-${Date.now()}-${randomUUID().slice(0, 8)}.${EXTENSION_PAR_FORMAT[dto.format]}`;
    const chemin = `studio/${photo.projectId}/photos/${photo.id}/${concept.code}/exports/${nomFichier}`;
    const televerse = await this.storage.televerserBuffer(chemin, fichier.buffer, CONTENT_TYPE_PAR_FORMAT[dto.format]);

    return this.prisma.studioExport.create({
      data: {
        conceptId: concept.id,
        format: dto.format,
        resolutionDemandee: dto.resolution,
        largeur: fichier.largeur,
        hauteur: fichier.hauteur,
        profilCouleur: fichier.profilCouleur,
        cheminStockage: televerse.key,
        url: televerse.publicUrl,
        checksum,
        demandeParUserId: userId,
      },
    });
  }

  async exporterConceptAvance(userId: string, conceptId: string, dto: ExporterConceptAvanceDto, shopId?: string) {
    const concept = await this.obtenirConceptAvecAcces(userId, conceptId, shopId);
    return this.genererEtEnregistrerExport(concept, concept.photo, dto, userId);
  }

  // "exporter les trois" (§11, carte de chaque photographie) — exporte
  // toutes les variantes existantes de la photo (A/B/C et toute variante
  // EXTRA) dans le même format/résolution. Séquentiel (pas Promise.all) :
  // chaque export relit un fichier et ré-encode avec sharp/pdfkit,
  // suffisamment coûteux en mémoire pour ne pas paralléliser sans borne.
  async exporterToutesVariantesPhoto(userId: string, photoId: string, dto: ExporterConceptAvanceDto, shopId?: string) {
    const photo = await this.prisma.studioPhoto.findUnique({
      where: { id: photoId },
      include: { project: true, concepts: true },
    });
    if (!photo) throw new NotFoundException("Photo introuvable.");
    this.verifierAcces(photo.project, userId, shopId);

    const concepts = photo.concepts.filter((c: { exportKey: string | null }) => c.exportKey);
    if (concepts.length === 0) {
      throw new BadRequestException("Aucune variante de cette photo n'a encore de fichier d'export.");
    }

    const resultats = [];
    for (const concept of concepts) {
      resultats.push(await this.genererEtEnregistrerExport(concept, photo, dto, userId));
    }
    return resultats;
  }

  async listerExportsConcept(userId: string, conceptId: string, shopId?: string) {
    await this.obtenirConceptAvecAcces(userId, conceptId, shopId);
    return this.prisma.studioExport.findMany({ where: { conceptId }, orderBy: { createdAt: "desc" } });
  }

  // ─────────────────────────────────────────────────────────────────────
  // Bibliothèque dédiée (19 déc. 2026, §11 : "Recettes, LUT, textures,
  // polices, modèles, styles appréciés et licences."). Ce service n'expose
  // QUE ce qui existe réellement :
  //   - "recettes"/"modèles" : catalogue STATIQUE des 5 recettes que ce
  //     moteur sait produire (voir recettes.ts::MODELES_RETOUCHE_CATALOGUE) ;
  //   - "styles appréciés" : les variantes que l'utilisateur a RÉELLEMENT
  //     marquées "sélectionnée" (StudioConcept.selectionnee, §11 — carte de
  //     chaque photographie), toutes projets confondus.
  // "LUT", "textures", "polices" et "licences" n'ont AUCUNE donnée réelle
  // dans ce module — ils restent honnêtement "bientôt disponible" côté
  // interface (ExportParametres/Bibliotheque.tsx), jamais simulés ici.
  // ─────────────────────────────────────────────────────────────────────

  listerModelesRetouche() {
    return MODELES_RETOUCHE_CATALOGUE;
  }

  /**
   * Même filtre d'accès que listerProjets/obtenirTableauProductionQualite :
   * toute la boutique côté intégré, seulement les projets indépendants DE CE
   * compte sinon. Les projets boutique marqués PRIVE (voir
   * StudioProject.confidentialite) sont exclus ici aussi, sauf pour leur
   * créateur — mêmes règles de visibilité que listerProjets, jamais une
   * fuite de styles d'un projet privé via la Bibliothèque.
   */
  async listerStylesApprecies(userId: string, shopId?: string) {
    const whereProjet = shopId
      ? { shopId, OR: [{ confidentialite: "PARTAGE_EQUIPE" as const }, { userId }] }
      : { userId, shopId: null };

    return this.prisma.studioConcept.findMany({
      where: { selectionnee: true, photo: { project: whereProjet } },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: {
        id: true,
        code: true,
        nom: true,
        intention: true,
        recette: true,
        parametres: true,
        previewUrl: true,
        qualiteTotal: true,
        qualiteVerdict: true,
        photoId: true,
        photo: { select: { id: true, originalUrl: true, projectId: true, project: { select: { nom: true } } } },
      },
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // Design et collections (19 déc. 2026, §11 : "Cartes, cadres, affiches,
  // albums, cohérence de collection, personnalisation."). Décision du
  // propriétaire (AskUserQuestion) : "Moteur natif ELEGANZ" — ce service ne
  // retouche rien, il COMPOSE une photo déjà exportée par un concept dans
  // un gabarit du catalogue FERMÉ de design-gabarits.ts. Jamais une
  // intégration Canva, jamais un éditeur libre (pas de positionnement
  // arbitraire d'éléments, pas de polices importées) — honnêtement limité à
  // ce que ce moteur sait réellement produire.
  // ─────────────────────────────────────────────────────────────────────

  listerGabaritsDesign() {
    return GABARITS_DESIGN;
  }

  /**
   * Compose un design à partir d'un concept déjà exporté. "Cohérence de
   * collection" (§16 : "Une collection peut rester cohérente sans être
   * uniforme") implémentée honnêtement comme une SUGGESTION, jamais un
   * verrou : si le projet n'a pas encore de gabarit par défaut, le premier
   * gabarit utilisé devient cette suggestion pour les prochaines créations
   * (pré-remplissage côté interface uniquement — rien n'empêche de choisir
   * un autre gabarit ensuite, pour cette photo ou une autre).
   */
  async creerDesign(userId: string, conceptId: string, dto: CreerDesignDto, shopId?: string) {
    const concept = await this.obtenirConceptAvecAcces(userId, conceptId, shopId);
    if (!concept.exportKey) {
      throw new BadRequestException(
        "Cette variante n'a pas encore de fichier d'export — réessayez une fois le traitement terminé.",
      );
    }

    const bufferSource = await this.storage.telechargerObjet(concept.exportKey);
    let compose: Awaited<ReturnType<typeof composerDesign>>;
    try {
      compose = await composerDesign(bufferSource, dto.gabarit, {
        titre: dto.titre,
        sousTitre: dto.sousTitre,
        accentHex: dto.accentHex,
      });
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : "Composition impossible pour ce gabarit.",
      );
    }

    const apercu = await genererApercuDesign(compose.buffer);

    const photo = concept.photo;
    const nomBase = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    const prefixe = `studio/${photo.projectId}/photos/${photo.id}/${concept.code}/designs`;
    const [televerseApercu, televerseExport] = await Promise.all([
      this.storage.televerserBuffer(`${prefixe}/${nomBase}-apercu.jpg`, apercu, "image/jpeg"),
      this.storage.televerserBuffer(`${prefixe}/${nomBase}-export.jpg`, compose.buffer, "image/jpeg"),
    ]);

    const creation = await this.prisma.studioDesignCreation.create({
      data: {
        conceptId: concept.id,
        gabarit: dto.gabarit,
        titre: dto.titre ?? null,
        sousTitre: dto.sousTitre ?? null,
        accentHex: dto.accentHex ?? null,
        largeur: compose.largeur,
        hauteur: compose.hauteur,
        previewKey: televerseApercu.key,
        previewUrl: televerseApercu.publicUrl,
        exportKey: televerseExport.key,
        exportUrl: televerseExport.publicUrl,
        demandeParUserId: userId,
      },
    });

    if (!photo.project.gabaritCollectionDefaut) {
      await this.prisma.studioProject.update({
        where: { id: photo.projectId },
        data: { gabaritCollectionDefaut: dto.gabarit },
      });
    }

    return creation;
  }

  async listerDesignsProjet(userId: string, projectId: string, shopId?: string) {
    const projet = await this.prisma.studioProject.findUnique({ where: { id: projectId } });
    if (!projet) throw new NotFoundException("Projet introuvable.");
    this.verifierAcces(projet, userId, shopId);

    return this.prisma.studioDesignCreation.findMany({
      where: { concept: { photo: { projectId } } },
      orderBy: { createdAt: "desc" },
      include: { concept: { select: { code: true, nom: true, photoId: true } } },
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // Directeur artistique conversationnel (19 déc. 2026, §11 : "Conversation
  // avec le directeur artistique", sur la carte de chaque photographie).
  // Décision du propriétaire (AskUserQuestion) : "Oui, connecter un vrai
  // assistant conversationnel" — voir directeur-artistique.ts pour l'appel
  // API réel. Ce service ne fait QUE persister l'échange et retourner la
  // réponse : il n'exécute JAMAIS l'action proposée (Prompt B du cahier des
  // charges : "L'utilisateur décide") — l'application réelle d'une
  // proposition passe par l'un des points d'entrée déjà validés
  // (regenererConcept, combinerConcepts, exporterConceptAvance,
  // creerDesign, creerJobAffinity), appelé séparément quand l'utilisateur
  // clique "Appliquer" côté interface.
  // ─────────────────────────────────────────────────────────────────────

  async envoyerMessageDirecteur(userId: string, photoId: string, dto: EnvoyerMessageDirecteurDto, shopId?: string) {
    const photo = await this.prisma.studioPhoto.findUnique({
      where: { id: photoId },
      include: { project: true, concepts: true },
    });
    if (!photo) throw new NotFoundException("Photo introuvable.");
    this.verifierAcces(photo.project, userId, shopId);

    // Historique EXISTANT uniquement — le nouveau message utilisateur n'est
    // persisté qu'après le succès de l'appel (voir plus bas) : jamais une
    // question sans réponse qui traîne dans l'historique si l'appel échoue.
    const messagesExistants = await this.prisma.studioMessageDirecteur.findMany({
      where: { photoId },
      orderBy: { createdAt: "asc" },
      take: 40,
    });
    const historique: MessageHistorique[] = messagesExistants.map((m: { role: string; contenu: string }) => ({
      role: m.role as MessageHistorique["role"],
      contenu: m.contenu,
    }));

    const resumeConcepts = photo.concepts.map((c: { id: string; code: string; nom: string; intention: string; recette: string; parametres: unknown; qualiteTotal: number | null; qualiteVerdict: string | null; exportKey: string | null }) => ({
      id: c.id,
      code: c.code,
      nom: c.nom,
      intention: c.intention,
      recette: c.recette,
      parametres: c.parametres,
      qualiteTotal: c.qualiteTotal,
      qualiteVerdict: c.qualiteVerdict,
      exportDisponible: c.exportKey !== null,
    }));

    let reponse: Awaited<ReturnType<typeof obtenirReponseDirecteur>>;
    try {
      reponse = await obtenirReponseDirecteur({
        photo: { id: photo.id, diagnostic: photo.diagnostic, concepts: resumeConcepts },
        historique,
        messageUtilisateur: dto.message,
      });
    } catch (err) {
      if (err instanceof ErreurDirecteurNonConfigure) {
        throw new ServiceUnavailableException(
          "Le directeur artistique conversationnel n'est pas encore configuré sur ce déploiement (clé API manquante).",
        );
      }
      if (err instanceof ErreurDirecteurIndisponible) {
        // Erreur réelle de l'appel (réseau, quota, clé invalide...) —
        // jamais fabriquer une fausse réponse à la place.
        throw new ServiceUnavailableException(
          "Le directeur artistique conversationnel est momentanément indisponible — réessayez dans un instant.",
        );
      }
      throw err;
    }

    // Les deux messages (utilisateur puis directeur) ne sont créés
    // qu'ensemble, une fois la réponse réellement obtenue.
    const [messageUtilisateur, messageDirecteur] = await this.prisma.$transaction([
      this.prisma.studioMessageDirecteur.create({
        data: { photoId, role: "UTILISATEUR", contenu: dto.message },
      }),
      this.prisma.studioMessageDirecteur.create({
        data: {
          photoId,
          role: "DIRECTEUR",
          contenu: reponse.reponse,
          actionProposee: reponse.actionProposee ? (reponse.actionProposee as object) : undefined,
        },
      }),
    ]);

    return { messageUtilisateur, messageDirecteur };
  }

  async listerConversationDirecteur(userId: string, photoId: string, shopId?: string) {
    const photo = await this.prisma.studioPhoto.findUnique({ where: { id: photoId }, include: { project: true } });
    if (!photo) throw new NotFoundException("Photo introuvable.");
    this.verifierAcces(photo.project, userId, shopId);

    return this.prisma.studioMessageDirecteur.findMany({ where: { photoId }, orderBy: { createdAt: "asc" } });
  }
}
