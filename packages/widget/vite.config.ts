import { defineConfig } from "vite";

// Builds a single self-contained IIFE: <script src=".../widget.js" data-site-key="pk_...">
export default defineConfig({
  build: {
    lib: { entry: "src/widget.ts", name: "Sahayak", formats: ["iife"], fileName: () => "widget.js" },
    target: "es2019",
    minify: true,
    emptyOutDir: true,
  },
});
