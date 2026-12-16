import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(async ({ mode }) => {
  const plugins = [react(), tailwindcss()];
  try {
    // This optional plugin is injected only in instrumented workspaces.
    const optionalPluginPath = './.vite-source-tags.js';
    const m = await import(/* @vite-ignore */ optionalPluginPath);
    if (typeof m.sourceTags === 'function') plugins.push(m.sourceTags());
  } catch {
    // Standard checkouts do not include the workspace-only plugin.
  }

  const env = loadEnv(mode, process.cwd(), ['VITE_', 'NEXT_PUBLIC_']);
  const processEnvDefines: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    processEnvDefines[`process.env.${key}`] = JSON.stringify(value);
  }

  return {
    plugins,
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    define: processEnvDefines,
    server: { allowedHosts: ['.e2b.app'] },
  };
})
