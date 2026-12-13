import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],

  base: "./",

  optimizeDeps: {
    exclude: [
      "@imgly/background-removal",
      "onnxruntime-web",
    ],
  },

  assetsInclude: [
    "**/*.wasm",
    "**/*.onnx",
  ],

  worker: {
    format: "es",
  },
});