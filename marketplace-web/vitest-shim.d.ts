// Required: the `/// <reference types="vitest/config" />` directive in vite.config.ts
// does not resolve the UserConfig augmentation under TS 5.7 + vitest 2.1.9
// when tsconfig.node.json uses "moduleResolution": "bundler". This shim patches it.
import type { InlineConfig } from 'vitest/node';

declare module 'vite' {
  interface UserConfig {
    test?: InlineConfig;
  }
}
