import config from '@uilo/config/lint/eslint';

export default [
  ...config,
  {
    files: ['src/**/*.mjs', 'tests/**/*.mjs'],
    languageOptions: { sourceType: 'module' },
    rules: {
      'no-console': 'off',
      complexity: 'off',
      'max-statements': 'off',
    },
  },
];
