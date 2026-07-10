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
  const run = () => {
    const result = spawnSync("python", ["prepare_data.py"], {
      stdio: "inherit",
    });
    if (result.status !== 0) {
      console.error("prepare_data.py failed");
    }
  };

  return {
    name: "prepare-data",
    // Runs for both `dev` and `build`.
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
          run();
          server.ws.send({ type: "full-reload" });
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
