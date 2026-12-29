import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vitest/config'

// Put the (small) stylesheet inside index.html: one request fewer, and the page can never show up unstyled
// if a separate CSS request fails on a slow connection.
function inlineCss(): Plugin {
  return {
    name: 'inline-css', apply: 'build', enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html'];
      if (!html || html.type !== 'asset') return;
      let src = String(html.source);
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type !== 'asset' || !name.endsWith('.css')) continue;
        const base = name.split('/').pop()!;
        const link = new RegExp(`<link[^>]*href="[^"]*${base.replace('.', '\\.')}"[^>]*>`);
        if (link.test(src)) { src = src.replace(link, () => `<style>${String(file.source)}</style>`); delete bundle[name]; }
      }
      html.source = src;
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), inlineCss()],
  test: { include: ['tests/**/*.test.{ts,tsx}'] },
})
