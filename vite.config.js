// Vite settings.
// GitHub Pages serves the site from https://eussoueff-dev.github.io/theodds/,
// so the built files (and `vite preview` of them) use the /theodds/ prefix.
// The dev server keeps using /.
import { defineConfig } from 'vite';

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/theodds/' : '/',
}));
