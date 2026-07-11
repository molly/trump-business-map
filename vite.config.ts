import { spawnSync } from "node:child_process";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import preact from "@preact/preset-vite";
import { defineConfig, type Plugin } from "vite";

const DATA_DIR = fileURLToPath(new URL("./data", import.meta.url));
// Basenames that should trigger a regenerate. Includes SQLite sidecar files
// (-wal/-journal/-shm) so atomic/journaled writes are caught too.
const TRIGGERS = ["base.svg", "trump_crypto.db"];
const isTrigger = (file: string) =>
  TRIGGERS.some((name) => basename(file).startsWith(name));

function prepareData(): Plugin {
  // Regenerate public/data.json + public/diagram.svg. Throws on any failure so a
  // broken data step can never silently ship a dist without them (which would make
  // the app fetch the SPA-fallback HTML and blow up on JSON.parse).
  const run = () => {
    const result = spawnSync("python3", ["prepare_data.py"], {
      stdio: "inherit",
    });
    if (result.error) {
      throw new Error(`Could not run prepare_data.py: ${result.error.message} (is python3 installed?)`);
    }
    if (result.status !== 0) {
      throw new Error(`prepare_data.py exited with code ${result.status}`);
    }
  };

  return {
    name: "prepare-data",
    // Runs for both `dev` and `build`. In `build` a throw here fails the build.
    buildStart() {
      run();
    },
    configureServer(server) {
      // Watch the directory, not individual file paths: editors/DB tools that
      // save atomically (write temp + rename) replace the inode, which breaks a
      // watch bound to a single file path.
      server.watcher.add(DATA_DIR);

      let timer: ReturnType<typeof setTimeout> | null = null;
      const onChange = (file: string) => {
        if (!isTrigger(file)) return;
        // Debounce: an atomic save fires unlink+add in quick succession.
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          // Keep the dev server alive on a transient regen failure (e.g. a DB
          // mid-write); the build path still throws hard.
          try {
            run();
            server.ws.send({ type: "full-reload" });
          } catch (err) {
            console.error(err instanceof Error ? err.message : err);
          }
        }, 100);
      };

      server.watcher.on("change", onChange);
      server.watcher.on("add", onChange);
      server.watcher.on("unlink", onChange);
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [preact(), prepareData()],
  // Served at the root of map.citationneeded.news.
  base: "/",
});
