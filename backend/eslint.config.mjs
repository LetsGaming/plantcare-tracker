import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import importX from 'eslint-plugin-import-x';
import prettier from 'eslint-config-prettier/flat';

const HTTP_AND_DB = ['fastify', '@fastify/*', 'better-sqlite3', 'kysely', 'kysely/*'];

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'scripts/**',
      'ecosystem.config.js',
      'data/**',
      'uploads/**',
      'logs/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'import-x': importX },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      'import-x/no-cycle': 'error',
      'no-restricted-imports': ['error', { patterns: HTTP_AND_DB }],
    },
  },
  {
    files: [
      'server.ts',
      'src/app.ts',
      'src/modules/manifest.ts',
      'src/modules/*/presentation/**',
      'src/core/middleware/**',
      'src/core/http/reply.ts',
      'src/core/sse/**',
    ],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/modules/*/infrastructure/**', 'src/core/database/**', 'src/tools/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['fastify', '@fastify/*'] }] },
  },
  {
    // Database-backed core helpers: pagination builds kysely queries and fastify replies, sessions persist to SQLite.
    files: ['src/core/pagination/**', 'src/core/auth/sessions.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/modules/*/domain/**', 'src/modules/*/application/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...HTTP_AND_DB,
            '**/infrastructure/**',
            '**/presentation/**',
            '**/core/middleware/**',
            '**/core/database/**',
          ],
        },
      ],
    },
  },
  {
    files: ['tests/**', 'vitest.config.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off', 'no-restricted-imports': 'off' },
  },
  { files: ['src/**'], rules: { 'max-lines': ['error', 300] } },
  { files: ['**/*.{js,mjs,cjs}'], ...tseslint.configs.disableTypeChecked },
  prettier,
);
