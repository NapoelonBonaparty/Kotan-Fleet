import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Aquí van las reglas que no dependen de que alguien se acuerde. Si el mismo error pasa dos veces, se agrega aquí la regla
// que lo impide, con un mensaje que diga qué hacer en su lugar. No se permite ni un aviso.
// Las fallas que ya existían están contadas en eslint-suppressions.json: no detienen, pero una más en el mismo archivo sí.
// Al arreglar una vieja: npx eslint . --prune-suppressions
const RELOJ = 'Esperar «un ratito» tapa la causa: espere a que termine lo que falta (una promesa, un evento). Si de veras es un reloj (cuenta regresiva, pausa al teclear), va en src/hooks o src/utils con su prueba.';

export default defineConfig([
  { ignores: ['**/dist', 'coverage', '.claude', '_to_delete', 'Claude outputs'] },
  { linterOptions: { noInlineConfig: true } }, // una regla no se apaga con un comentario escondido en un archivo: se cambia aquí, a la vista
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ['scripts/**', 'pruebas/**', '*.js', '*.ts'], languageOptions: { globals: globals.node } },
  // El banco corre en Node y además mete código en la página que abre: usa lo de los dos lados
  { files: ['banco/**'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
    rules: {
      'react-hooks/exhaustive-deps': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-syntax': ['error',
        { selector: 'CallExpression[callee.name=/^set(Timeout|Interval)$/]', message: RELOJ },
        { selector: 'CallExpression[callee.property.name=/^set(Timeout|Interval)$/]', message: RELOJ }],
    },
  },
  { files: ['src/{hooks,utils}/**'], rules: { 'no-restricted-syntax': 'off' } },
]);
