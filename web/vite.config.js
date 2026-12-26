import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [".", "../shared"] }, // shared/colors.mjs, used by the server too
    proxy: { "/api": `http://localhost:${process.env.API_PORT || 3001}` }, // API_PORT: test server
  },
});
