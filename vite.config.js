import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" so the built app works from any sub-folder (Firebase Hosting /whiteboard/, GitHub Pages, ...).
export default defineConfig({
  base: "./",
  plugins: [react()],
  define: { "process.env.IS_PREACT": JSON.stringify("false") },
  build: { outDir: "site", emptyOutDir: true, chunkSizeWarningLimit: 6000 }
});
