import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The backend serves public/team at /, so the build writes straight into it. That keeps one
// origin and one deploy: `npm run build` in frontend/ is the whole frontend pipeline.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../public/team',
    emptyOutDir: true,
    assetsDir: 'assets'
  }
});
