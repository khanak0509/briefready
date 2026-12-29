import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vitest/config'

// Build-only plugin: after Vite has written the bundle, move the CSS file into index.html as a <style> block and drop
// the file. Why: a failed or slow request for the separate stylesheet once left the page the judges open
// completely unstyled, which looks broken even though the app is fine. With the CSS inside the HTML there is
// no second request that can fail, and one request fewer on a slow connection. It costs a bigger index.html and no
// separate CSS caching, which is fine for a single small stylesheet. The JS still loads as a separate file.
// `enforce: 'post'` so it runs after Tailwind and Vite's HTML step have produced the final CSS and the <link>.
// Not run in dev (apply: 'build'). To undo it, delete inlineCss() and its entry in `plugins` below.
function inlineCss(): Plugin {
  return {
    name: 'inline-css', apply: 'build', enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html'];
      if (!html || html.type !== 'asset') return;
      let src = String(html.source);
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type !== 'asset' || !name.endsWith('.css')) continue;
        // Match the <link> by file name only, since Vite writes it with the base path in front (/assets/...).
        const base = name.split('/').pop()!;
        const link = new RegExp(`<link[^>]*href="[^"]*${base.replace('.', '\\.')}"[^>]*>`);
        // The callback form of replace() so a "$" in the CSS is not read as a replacement pattern.
        if (link.test(src)) { src = src.replace(link, () => `<style>${String(file.source)}</style>`); delete bundle[name]; }
      }
      html.source = src;
    },
  };
}

// https://vite.dev/config/
// `defineConfig` comes from vitest/config so the `test` block is typed. Vitest only runs tests/, which is where the
// core, API, sample and UI tests live (npm test).
export default defineConfig({
  plugins: [react(), tailwindcss(), inlineCss()],
  test: { include: ['tests/**/*.test.{ts,tsx}'] },
})
