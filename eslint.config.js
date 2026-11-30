// @ts-check
import eslint from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['**/dist', '**/coverage', '**/node_modules']),

  // Règles JavaScript de base
  eslint.configs.recommended,

  // Règles TypeScript strictes qui s'appuient sur le typage (promesses non attendues, any implicites, etc.)
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Les fichiers JS (configs, scripts) ne sont pas dans le tsconfig : pas de règles typées
  {
    files: ['**/*.js', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },

  // Toujours en dernier : désactive les règles de style gérées par Prettier
  prettier,
);
