import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [".", "../shared"] }, // the template names are shared with the server
    proxy: Object.fromEntries(["/api", "/auth"].map((path) => [path, `http://localhost:${process.env.API_PORT || 3001}`])), // API_PORT: test server
  },
});
