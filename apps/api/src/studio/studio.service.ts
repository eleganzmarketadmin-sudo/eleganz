import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { StorageService } from "../storage/storage.service";
import { CreateStudioProjectDto } from "./dto/create-project.dto";
import { CreateStudioPhotoDto } from "./dto/create-photo.dto";
import { CreateAffinityJobDto } from "./dto/create-affinity-job.dto";
import { SoumettreQualiteDto } from "./dto/soumettre-qualite.dto";
import { trouverRecette } from "./affinity-scripts";
import { CRITERES_QUALITE, construireGrilleInitiale, calculerTotalEtVerdict, type CritereQualite } from "./qualite";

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

  async listerProjets(userId: string, shopId?: string) {
    return this.prisma.studioProject.findMany({
      where: shopId ? { shopId } : { userId, shopId: null },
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
}
