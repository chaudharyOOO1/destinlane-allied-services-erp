import process from 'node:process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  define: {'import.meta.env.REVIEW_ONLY': JSON.stringify(process.env.VERCEL_ENV === 'preview' && process.env.ERP_ISOLATED_QA !== 'true')},
  plugins: [react(), tailwindcss()],
});
