import { defineConfig } from "vite";

// base "./": the built site works from any path. The graphs are already gzipped.
export default defineConfig({ base: "./", worker: { format: "es" }, build: { target: "es2022", chunkSizeWarningLimit: 900 } });
