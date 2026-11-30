import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        // Tests rapides, sans dépendance externe : lancés en local et en CI
        test: {
          name: 'unit',
          include: ['{packages,services}/*/tests/**/*.test.ts'],
          exclude: ['**/*.int.test.ts', '**/node_modules/**'],
        },
      },
      {
        // Tests avec un vrai broker (Testcontainers) : nécessitent Docker
        test: {
          name: 'integration',
          include: ['{packages,services}/*/tests/**/*.int.test.ts'],
          testTimeout: 120_000,
          hookTimeout: 240_000,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['{packages,services}/*/src/**/*.ts'],
      // Points d'entrée (démarrage du serveur) : couverts par les tests de bout en bout
      exclude: ['**/src/main.ts'],
      // cobertura : rapport de couverture affiché dans les merge requests GitLab
      reporter: ['text', 'html', 'json-summary', 'json', 'cobertura'],
      reportOnFailure: true,
      thresholds: {
        lines: 80,
        branches: 80,
        functions: 80,
        statements: 80,
      },
    },
  },
});
