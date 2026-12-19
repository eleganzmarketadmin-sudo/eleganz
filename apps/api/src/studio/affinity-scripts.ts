import { AffinityOperationType } from "@eleganz/database";

/**
 * Recettes prédéfinies du pont Affinity (19 déc. 2026).
 *
 * RÈGLE DE SÉCURITÉ NON NÉGOCIABLE : le backend n'accepte et ne transmet
 * JAMAIS de JavaScript fourni par le client pour execute_script. Seules les
 * recettes listées ici — écrites et revues par nous, versionnées par
 * scriptId — peuvent être demandées. Le champ `parametres` d'un
 * AffinityBridgeJob ne contient que des valeurs (texte de consigne,
 * intensité...) substituées dans un gabarit fixe, jamais du code.
 *
 * Chaque recette documente le script SDK Affinity correspondant (modules
 * exposés par execute_script : pixel, layout, canvaAI — voir
 * "Documentation du SDK…" dans Affinity > Aide, et le connecteur officiel
 * Canva : https://claude.com/marketplace/connectors/affinity-106b90).
 * Ce fichier sert à la fois de source de vérité pour l'agent-pont local
 * (bridge-agent/bridge.js) et de documentation du "scriptId" stocké sur
 * chaque job, pour qu'on sache toujours EXACTEMENT quelle opération a
 * produit un résultat (même exigence de traçabilité que recettes.ts).
 */

export interface RecetteAffinity {
  scriptId: string;
  type: AffinityOperationType;
  titre: string;
  description: string;
  // Paramètres attendus dans AffinityBridgeJob.parametres, documentés ici
  // pour le DTO de création et pour l'agent-pont — jamais de clé libre.
  parametresAttendus: string[];
  // Paramètres FACULTATIFS reconnus (contrairement à parametresAttendus, ne
  // bloquent pas la création du job s'ils sont absents) — 19 déc. 2026,
  // §11 : "corriger seulement une zone". Format de "zoneSelectionnee" :
  // "x,y,largeur,hauteur" — quatre nombres entre 0 et 1, fraction de la
  // largeur/hauteur de l'image (voir studio.service.ts::creerJobAffinity
  // pour la validation de format, et GalerieValidation.tsx côté front pour
  // l'outil de sélection rectangle dessiné à la souris sur l'aperçu).
  parametresFacultatifs?: string[];
  // Gabarit du script SDK réellement exécuté par l'agent-pont via
  // execute_script. Les "{{placeholders}}" sont substitués par l'agent à
  // partir de `parametres`, jamais interprétés côté serveur.
  scriptGabarit: string;
}

export const RECETTES_AFFINITY: Record<string, RecetteAffinity> = {
  "retouche-pro-v1": {
    scriptId: "retouche-pro-v1",
    type: "RETOUCHE_PRO",
    titre: "Ouvrir pour retouche professionnelle",
    description:
      "Ouvre l'original (ou l'export d'un concept) dans Affinity pour une retouche manuelle experte. Ne modifie rien automatiquement : prépare seulement le document et attend l'intervention du propriétaire ou d'un graphiste.",
    parametresAttendus: [],
    scriptGabarit: `
      const doc = await affinity.openFile("{{cheminFichierLocal}}");
      await affinity.renderSpread(); // aperçu de contrôle avant intervention manuelle
    `.trim(),
  },
  "generation-ia-canva-v1": {
    scriptId: "generation-ia-canva-v1",
    type: "GENERATION_IA_CANVA",
    titre: "Générer un visuel avec IA Canva",
    description:
      "Invoque canvaAI.generateImage sur le calque courant à partir d'une consigne texte. Consomme le quota IA mensuel du forfait Canva du propriétaire (confirmé actif) — jamais déclenché sans demande explicite de l'utilisateur sur CE job précis.",
    parametresAttendus: ["consigne"],
    scriptGabarit: `
      const resultat = await affinity.canvaAI.generateImage({ prompt: "{{consigne}}" });
      await affinity.renderSelection();
    `.trim(),
  },
  "edition-generative-ia-canva-v1": {
    scriptId: "edition-generative-ia-canva-v1",
    type: "EDITION_GENERATIVE_IA_CANVA",
    titre: "Éditer un visuel avec IA Canva (édition générative)",
    description:
      "Invoque canvaAI.generativeEditImage sur la sélection courante pour modifier un élément précis selon une consigne (ex. remplacer un fond, ajouter un élément). Même consommation de quota que generation-ia-canva-v1. Si `zoneSelectionnee` est fourni (§11 : « corriger seulement une zone »), l'agent-pont doit D'ABORD sélectionner ce rectangle précis sur le calque avant l'édition générative, pour ne modifier QUE cette zone — sans ce paramètre, l'édition porte sur la sélection déjà active dans Affinity.",
    parametresAttendus: ["consigne"],
    parametresFacultatifs: ["zoneSelectionnee"],
    scriptGabarit: `
      // Si zoneSelectionnee est fourni ("x,y,largeur,hauteur", fractions
      // 0-1 de l'image), sélectionner CE rectangle avant l'édition —
      // jamais une édition generative "à l'aveugle" sur toute l'image
      // quand l'utilisateur a demandé une correction localisée.
      {{#if zoneSelectionnee}}
      const [x, y, largeur, hauteur] = "{{zoneSelectionnee}}".split(",").map(Number);
      await affinity.selectRectangle({ x, y, width: largeur, height: hauteur, unit: "fraction" });
      {{/if}}
      const resultat = await affinity.canvaAI.generativeEditImage({ prompt: "{{consigne}}" });
      await affinity.renderSelection();
    `.trim(),
  },
  "suppression-arriere-plan-v1": {
    scriptId: "suppression-arriere-plan-v1",
    type: "SUPPRESSION_ARRIERE_PLAN",
    titre: "Supprimer l'arrière-plan (IA Canva)",
    description:
      "Invoque canvaAI.removeBackground — utile pour isoler un produit avant de le replacer sur un fond neutre de marque ELEGANZ.",
    parametresAttendus: [],
    scriptGabarit: `
      const resultat = await affinity.canvaAI.removeBackground();
      await affinity.renderSelection();
    `.trim(),
  },
  "selection-sujet-v1": {
    scriptId: "selection-sujet-v1",
    type: "SELECTION_SUJET",
    titre: "Sélectionner le sujet automatiquement (IA Canva)",
    description:
      "Invoque canvaAI.selectSubject pour pré-sélectionner le produit avant une retouche manuelle ciblée, sans aucune modification destructive.",
    parametresAttendus: [],
    scriptGabarit: `
      await affinity.canvaAI.selectSubject();
      await affinity.renderSelection();
    `.trim(),
  },
};

export function trouverRecette(scriptId: string): RecetteAffinity {
  const recette = RECETTES_AFFINITY[scriptId];
  if (!recette) {
    throw new Error(
      `scriptId "${scriptId}" inconnu — seules les recettes prédéfinies de affinity-scripts.ts peuvent être demandées.`,
    );
  }
  return recette;
}
