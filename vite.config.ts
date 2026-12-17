import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["logo.svg"],
      manifest: {
        lang: "sk",
        name: "PrepPulse – Tréningová & Nutričná PWA",
        short_name: "PrepPulse",
        description: "Osobný Cut & Lean Bulk kouč a rýchly tréningový log",
        theme_color: "#E8E3D9",
        background_color: "#E8E3D9",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "/pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "/pwa-512x512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/maskable-icon-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable"
          }
        ]
      },
      workbox: {
        navigateFallback: "/index.html",
        cleanupOutdatedCaches: true
      }
    })
  ],
  optimizeDeps: {
    entries: ["index.html"]
  },
  server: {
    watch: {
      ignored: ["**/node_modules.broken-*/**", "**/.pnpm-store/**", "**/.worktrees/**"]
    }
  },
  test: {
    environment: "jsdom",
    setupFiles: "./vitest.setup.ts",
    exclude: [...configDefaults.exclude, "e2e/**"],
    css: true
  }
});
