import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { pwaPlugin } from "./src/main/pwa/buildPlugin.ts";
import { licencePlugin } from "./scripts/licences.ts";
import { stripCitations } from "./scripts/strip-citations.ts";

export default defineConfig({
  plugins: [
    react(),
    stripCitations(),
    // Before the worker is written, so the worker warms the list.
    licencePlugin(),
    pwaPlugin(),
    {
      // Stamps the commit into the production HTML. CI sets BUILD_COMMIT, and after a deploy
      // it waits until the live site serves this exact commit (infra/scripts/check-deployed-commit.sh).
      name: "spanish-diplomacy-build-commit",
      apply: "build",
      transformIndexHtml: () => [
        {
          tag: "meta",
          attrs: { name: "build-commit", content: process.env["BUILD_COMMIT"] ?? "local" },
          injectTo: "head"
        }
      ]
    },
    {
      name: "spanish-diplomacy-dev-root",
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (request.url === "/") {
            response.statusCode = 302;
            response.setHeader("Location", "/assets/");
            response.end();
            return;
          }

          next();
        });
      }
    }
  ],
  build: {
    // Three.js is isolated behind the campaign-map dynamic import (132 kB gzip).
    chunkSizeWarningLimit: 550,
    rolldownOptions: {
      input: "assets/index.html"
    },
    outDir: "build/dist",
    emptyOutDir: true,
    // Maps are built but not referenced from the JS; the site upload skips them and CI keeps them as an artifact.
    sourcemap: "hidden"
  },
  server: {
    open: false
  },
  // The planning workers load the scenarios on demand, as the game does: that needs module workers.
  // They ship the scenarios as the game does, or the data they plan on would not be the game's.
  worker: {
    format: "es",
    plugins: () => [stripCitations()]
  }
});
