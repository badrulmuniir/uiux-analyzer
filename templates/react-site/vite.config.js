import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], base: './', css: { postcss: {} } }); // no CSS tools: a config above the job folder is not picked up
