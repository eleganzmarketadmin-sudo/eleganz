import Anthropic from "@anthropic-ai/sdk";
import { FORMATS_EXPORT_AUTORISES, RESOLUTIONS_EXPORT_AUTORISEES } from "./export-avance";
import { GABARIT_IDS_DESIGN } from "./design-gabarits";
import { RECETTES_AFFINITY } from "./affinity-scripts";

/**
 * Directeur artistique conversationnel — §11 du cahier des charges (19 déc.
 * 2026, suite à la "MISSION CORRECTIVE" du propriétaire) : "Conversation
 * avec le directeur artistique : comprendre les demandes libres [...].
 * Demander des précisions uniquement si nécessaires; confirmer les
 * transformations sensibles, transferts ou budgets."
 *
 * Décision explicite du propriétaire (AskUserQuestion) : "Oui, connecter un
 * vrai assistant conversationnel" — un VRAI appel API (coût externe
 * nouveau, explicitement approuvé), jamais un assistant simulé par des
 * règles if/else déguisées en "IA".
 *
 * Garde-fou architectural non négociable : ce module ne PROPOSE qu'une
 * action parmi un catalogue FERMÉ, dérivé des capacités RÉELLEMENT câblées
 * ailleurs dans ce service (régénération paramétrée, combinaison, export,
 * design, travail Affinity) — jamais exécutée automatiquement (Prompt B du
 * cahier des charges : "L'utilisateur décide; toute demande de modification
 * crée une nouvelle version"). La proposition du modèle n'est JAMAIS une
 * autorisation : quand l'utilisateur clique "Appliquer" côté interface, la
 * requête repasse par les points d'entrée déjà validés (regenererConcept,
 * combinerConcepts, exporterConceptAvance, creerDesign, creerJobAffinity)
 * avec TOUTES leurs vérifications d'accès et de validation habituelles —
 * un identifiant halluciné par le modèle échoue exactement comme un
 * identifiant invalide envoyé par n'importe quel autre client.
 *
 * Si le "contenu" demandé dépasse les capacités réelles de ce moteur
 * déterministe (remplacer un objet précis sans passer par le Pont Affinity,
 * inventer un contenu totalement absent de la photo sans IA générative), le
 * directeur doit l'expliquer honnêtement plutôt que prétendre le faire —
 * voir le système ci-dessous.
 */

export type RoleMessageDirecteur = "UTILISATEUR" | "DIRECTEUR";

export interface MessageHistorique {
  role: RoleMessageDirecteur;
  contenu: string;
}

export interface ResumeConceptPourDirecteur {
  id: string;
  code: string;
  nom: string;
  intention: string;
  recette: string;
  parametres: unknown;
  qualiteTotal: number | null;
  qualiteVerdict: string | null;
  exportDisponible: boolean;
}

export interface ResumePhotoPourDirecteur {
  id: string;
  diagnostic: unknown;
  concepts: ResumeConceptPourDirecteur[];
}

export type ActionProposee =
  | { type: "regeneration"; input: Record<string, unknown> }
  | { type: "combinaison"; input: Record<string, unknown> }
  | { type: "export"; input: Record<string, unknown> }
  | { type: "design"; input: Record<string, unknown> }
  | { type: "job_affinity"; input: Record<string, unknown> };

export interface ReponseDirecteur {
  reponse: string;
  actionProposee: ActionProposee | null;
}

/** La clé API n'est tout simplement pas configurée sur ce déploiement. */
export class ErreurDirecteurNonConfigure extends Error {}

/** La clé est configurée mais l'appel réel à l'API a échoué (réseau, quota, clé invalide...). */
export class ErreurDirecteurIndisponible extends Error {}

const SCRIPT_IDS_AFFINITY = Object.keys(RECETTES_AFFINITY) as [string, ...string[]];

// Modèle par défaut (19 déc. 2026) — volontairement réglable par variable
// d'environnement : au moment où le propriétaire configurera réellement
// ANTHROPIC_API_KEY, l'offre de modèles pourra avoir changé ; jamais figé
// en dur sans échappatoire.
const MODELE_PAR_DEFAUT = "claude-sonnet-5";

const OUTILS: Anthropic.Tool[] = [
  {
    name: "proposer_regeneration",
    description:
      "Propose de régénérer UNE variante existante avec des réglages photométriques ajustés (contraste, exposition, teinte, saturation, netteté, noir & blanc). Un réglage, jamais un remplacement d'objet ou de décor.",
    input_schema: {
      type: "object",
      properties: {
        conceptId: { type: "string", description: "Identifiant de la variante à régénérer." },
        pente: { type: "number", minimum: 0.5, maximum: 2.0, description: "Contraste, 1.0 = neutre." },
        liftExposition: { type: "number", minimum: -60, maximum: 60 },
        rechauffement: { type: "number", minimum: -30, maximum: 30, description: "Teinte chaud(+)/froid(-)." },
        saturation: { type: "number", minimum: 0, maximum: 2.5 },
        sigmaNettete: { type: "number", minimum: 0.1, maximum: 3 },
        noirEtBlanc: { type: "boolean" },
      },
      required: ["conceptId"],
    },
  },
  {
    name: "proposer_combinaison",
    description:
      "Propose de combiner les réglages de DEUX variantes de la même photo : l'exposition/le contraste de l'une, la teinte/saturation de l'autre. Jamais un montage de pixels entre deux images — seulement un mélange de réglages.",
    input_schema: {
      type: "object",
      properties: {
        conceptLumiereId: { type: "string", description: "Variante dont on reprend l'exposition/le contraste." },
        conceptCouleurId: { type: "string", description: "Variante dont on reprend la teinte/saturation." },
      },
      required: ["conceptLumiereId", "conceptCouleurId"],
    },
  },
  {
    name: "proposer_export",
    description: "Propose d'exporter une variante dans un format et une résolution donnés.",
    input_schema: {
      type: "object",
      properties: {
        conceptId: { type: "string" },
        format: { type: "string", enum: [...FORMATS_EXPORT_AUTORISES] },
        resolution: { type: "string", enum: [...RESOLUTIONS_EXPORT_AUTORISEES] },
      },
      required: ["conceptId", "format", "resolution"],
    },
  },
  {
    name: "proposer_design",
    description:
      "Propose de composer une variante dans un gabarit natif (carte, cadre, affiche, planche d'album) avec un titre/sous-titre et une couleur d'accent optionnels.",
    input_schema: {
      type: "object",
      properties: {
        conceptId: { type: "string" },
        gabarit: { type: "string", enum: [...GABARIT_IDS_DESIGN] },
        titre: { type: "string", maxLength: 80 },
        sousTitre: { type: "string", maxLength: 80 },
        accentHex: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
      },
      required: ["conceptId", "gabarit"],
    },
  },
  {
    name: "proposer_job_affinity",
    description:
      "Propose de soumettre un VRAI travail au Pont Affinity — la seule voie réelle pour un changement de contenu (remplacer un objet, un décor, un arrière-plan). ATTENTION : ce n'est JAMAIS instantané — un opérateur humain doit encore ouvrir Affinity et traiter la demande. Le texte de réponse doit TOUJOURS le préciser explicitement quand cette action est proposée.",
    input_schema: {
      type: "object",
      properties: {
        scriptId: { type: "string", enum: SCRIPT_IDS_AFFINITY },
        conceptId: { type: "string", description: "Optionnel : variante de départ si pertinente." },
        consigne: { type: "string", description: "Texte de consigne pour l'édition IA Canva, si le script l'attend." },
        zoneSelectionnee: {
          type: "string",
          description: "Optionnel : \"x,y,largeur,hauteur\" en fractions 0-1, pour une correction localisée.",
        },
      },
      required: ["scriptId"],
    },
  },
];

function construireSystemPrompt(photo: ResumePhotoPourDirecteur): string {
  const concepts = photo.concepts
    .map(
      (c) =>
        `- Variante ${c.code} (id: ${c.id}) "${c.nom}" — intention : ${c.intention}. Recette : ${c.recette}. Réglages actuels : ${JSON.stringify(c.parametres)}. Export disponible : ${c.exportDisponible ? "oui" : "non"}.`,
    )
    .join("\n");

  return `Tu incarnes le directeur artistique d'ELEGANZ Studio, un studio photo professionnel. Chaque photographie possède sa propre émotion, identité et potentiel : détermine ce qui doit rester intact et ce qui peut être magnifié. Ne modifie jamais les caractéristiques physiques sans autorisation ; préserve toujours le visage et la carnation. Réponds TOUJOURS en français, avec le ton professionnel et précis d'un directeur artistique, jamais familier.

Variantes existantes pour cette photo :
${concepts || "(aucune variante pour l'instant)"}

CAPACITÉS RÉELLES de ce logiciel — jamais au-delà, jamais une promesse de ce qu'il ne sait pas faire :
1. Régénération paramétrée d'UNE variante existante (contraste, exposition, teinte, saturation, netteté, noir & blanc) — un réglage photométrique, jamais un remplacement d'objet ou de décor.
2. Combinaison des réglages de deux variantes de la même photo (exposition/contraste de l'une, teinte/saturation de l'autre) — jamais un montage de pixels entre deux images.
3. Export dans un format et une résolution donnés.
4. Composition dans un gabarit natif (carte, cadre, affiche, planche d'album), avec titre/sous-titre/couleur d'accent.
5. Soumission d'un VRAI travail au Pont Affinity — la seule voie réelle pour changer un contenu (objet, décor, arrière-plan). Ce n'est JAMAIS instantané : un opérateur humain doit encore ouvrir Affinity et traiter la demande. Précise-le TOUJOURS explicitement si tu proposes cette option.

Si la demande de l'utilisateur correspond clairement à UNE de ces capacités, utilise l'outil correspondant pour la PROPOSER — ne propose JAMAIS plus d'une action par réponse. Tu ne décides jamais seul : l'utilisateur confirme ensuite explicitement dans l'interface avant toute exécution réelle (aucun outil que tu appelles n'exécute quoi que ce soit directement).

Si la variante ou l'intention visée est ambiguë, pose une question de clarification au lieu de deviner. Si la demande dépasse ces capacités (par exemple changer un objet précis sans passer par le Pont Affinity, ou inventer un contenu totalement absent de la photo), explique-le honnêtement et propose l'alternative réelle la plus proche plutôt que de prétendre le faire.`;
}

function reconstituerHistorique(historique: MessageHistorique[]): Anthropic.MessageParam[] {
  return historique.map((m) => ({
    role: m.role === "UTILISATEUR" ? "user" : "assistant",
    content: m.contenu,
  }));
}

function extraireActionProposee(bloc: Anthropic.ToolUseBlock): ActionProposee {
  const input = (bloc.input ?? {}) as Record<string, unknown>;
  switch (bloc.name) {
    case "proposer_regeneration":
      return { type: "regeneration", input };
    case "proposer_combinaison":
      return { type: "combinaison", input };
    case "proposer_export":
      return { type: "export", input };
    case "proposer_design":
      return { type: "design", input };
    case "proposer_job_affinity":
      return { type: "job_affinity", input };
    default:
      // Nom d'outil inconnu — ne devrait jamais arriver (seuls les outils
      // ci-dessus sont déclarés), mais on refuse de fabriquer une action
      // non reconnue plutôt que de planter.
      throw new ErreurDirecteurIndisponible(`Outil inconnu renvoyé par le modèle : "${bloc.name}".`);
  }
}

export async function obtenirReponseDirecteur(params: {
  photo: ResumePhotoPourDirecteur;
  historique: MessageHistorique[];
  messageUtilisateur: string;
}): Promise<ReponseDirecteur> {
  const cleApi = process.env.ANTHROPIC_API_KEY;
  if (!cleApi) {
    throw new ErreurDirecteurNonConfigure(
      "ANTHROPIC_API_KEY n'est pas configurée sur ce déploiement — le directeur artistique conversationnel ne peut pas répondre tant que cette variable d'environnement n'est pas définie.",
    );
  }

  const client = new Anthropic({ apiKey: cleApi });
  const modele = process.env.ANTHROPIC_MODEL_DIRECTEUR || MODELE_PAR_DEFAUT;

  let message: Anthropic.Message;
  try {
    message = await client.messages.create({
      model: modele,
      max_tokens: 1024,
      system: construireSystemPrompt(params.photo),
      messages: [...reconstituerHistorique(params.historique), { role: "user", content: params.messageUtilisateur }],
      tools: OUTILS,
    });
  } catch (err) {
    throw new ErreurDirecteurIndisponible(
      err instanceof Error ? `Appel au directeur artistique échoué : ${err.message}` : "Appel au directeur artistique échoué.",
    );
  }

  let reponseTexte = "";
  let actionProposee: ActionProposee | null = null;
  for (const bloc of message.content) {
    if (bloc.type === "text") {
      reponseTexte += (reponseTexte ? "\n" : "") + bloc.text;
    } else if (bloc.type === "tool_use" && !actionProposee) {
      // "jamais plus d'une action par réponse" — si le modèle en propose
      // malgré tout plusieurs, on ne retient que la première, jamais une
      // exécution multiple non maîtrisée.
      actionProposee = extraireActionProposee(bloc);
    }
  }

  if (!reponseTexte) {
    reponseTexte = actionProposee
      ? "Voici ce que je propose."
      : "Je n'ai pas de réponse à proposer pour cette demande.";
  }

  return { reponse: reponseTexte, actionProposee };
}
