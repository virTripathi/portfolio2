import { FlatCompat } from '@eslint/eslintrc';
import js from '@eslint/js';
import ts from 'typescript-eslint';

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });
const next = compat.extends('next/core-web-vitals');
export default [
  // Next 15 checks the config file itself for plugin registration.
  // Keep framework rules scoped to the web workspace below.
  ...next.filter((config) => config.plugins?.['@next/next']).map(({ plugins }) => ({ plugins })),
  {
    ignores: [
      '**/.next/**',
      '**/dist/**',
      '**/node_modules/**',
      '**/next-env.d.ts',
      '**/.turbo/**',
    ],
  },
  ...ts.config({
    files: ['**/*.ts', '**/*.tsx'],
    extends: [js.configs.recommended, ...ts.configs.recommended],
  }),
  ...next.map((config) => ({
    ...config,
    files: ['apps/web/**/*.{ts,tsx}'],
    settings: { ...config.settings, next: { rootDir: import.meta.dirname + '/apps/web/' } },
  })),
  { files: ['**/*.mjs'], rules: { 'no-unused-vars': 'error', 'no-unreachable': 'error' } },
];
