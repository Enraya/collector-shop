/** @type {import('@commitlint/types').UserConfig} */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Un scope par service ou domaine technique du monorepo
    'scope-enum': [
      2,
      'always',
      [
        'catalog',
        'notification',
        'fraud',
        'messaging',
        'gateway',
        'ci',
        'k8s',
        'docs',
        'deps',
        'release',
      ],
    ],
  },
  ignores: [(message) => message.includes('Signed-off-by: dependabot[bot]')],
};
