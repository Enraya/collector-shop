#!/usr/bin/env node
/**
 * Vérifie les règles Gitflow.
 *
 * Usage :
 *   node scripts/check-branch.mjs <branche>           → vérifie le nom (hook pre-push)
 *   node scripts/check-branch.mjs <source> <cible>    → vérifie aussi la cible d'une PR (CI)
 */

const LONG_LIVED = ['main', 'develop'];

/** Préfixes autorisés et branches cibles possibles pour chacun */
const RULES = [
  { pattern: /^feature\/[a-z0-9._-]+$/, targets: ['develop'] },
  { pattern: /^bugfix\/[a-z0-9._-]+$/, targets: ['develop'] },
  // Le numéro de version est calculé par release-please : le nom est libre (ex. release/2026-12)
  { pattern: /^release\/[a-z0-9._-]+$/, targets: ['main', 'develop'] },
  { pattern: /^hotfix\/[a-z0-9._-]+$/, targets: ['main', 'develop'] },
  // Back-merge après une release
  { pattern: /^main$/, targets: ['develop'] },
  // PR ouverte automatiquement par release-please
  { pattern: /^release-please--/, targets: ['main'] },
  // PR ouvertes par Dependabot
  { pattern: /^dependabot\//, targets: ['develop'] },
];

const HELP = `Branches autorisées (Gitflow) :
  feature/<nom>     → develop
  bugfix/<nom>      → develop
  release/<nom>     → main (puis develop)
  hotfix/<nom>      → main (puis develop)
  <nom> : minuscules, chiffres, . _ -   ex. feature/remise-fixe`;

const [source, target] = process.argv.slice(2);

if (!source) {
  console.error('Usage : node scripts/check-branch.mjs <branche> [cible]');
  process.exit(2);
}

// En local, on peut pousser main/develop (protégées côté GitHub de toute façon)
if (target === undefined && (LONG_LIVED.includes(source) || source === 'HEAD')) {
  process.exit(0);
}

const rule = RULES.find((r) => r.pattern.test(source));

if (!rule) {
  console.error(`✖ Nom de branche invalide : "${source}"\n\n${HELP}`);
  process.exit(1);
}

if (target !== undefined && !rule.targets.includes(target)) {
  console.error(
    `✖ Une branche "${source}" ne peut pas être fusionnée dans "${target}" ` +
      `(cibles possibles : ${rule.targets.join(', ')})\n\n${HELP}`,
  );
  process.exit(1);
}

console.log(`✔ Branche "${source}"${target ? ` → "${target}"` : ''} conforme à Gitflow`);
