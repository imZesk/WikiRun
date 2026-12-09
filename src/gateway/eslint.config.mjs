// Flat ESLint config. The project naming rule is snake_case for everything
// (files, variables, functions, classes, types); UPPER_SNAKE_CASE for constants.
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**', '*.mjs'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/naming-convention': [
        'error',
        { selector: 'default', format: ['snake_case'], leadingUnderscore: 'allow' },
        { selector: 'variable', modifiers: ['const'], format: ['snake_case', 'UPPER_CASE'] },
        { selector: 'enumMember', format: ['snake_case', 'UPPER_CASE'] },
        // third-party / framework-imposed names (Nest lifecycle hooks, HTTP headers, library options)
        { selector: ['objectLiteralProperty', 'typeProperty', 'classMethod', 'objectLiteralMethod', 'import'], format: null },
      ],
    },
  },
);
