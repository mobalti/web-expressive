import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT_DIR, "lib");
const DIST_DIR = path.join(ROOT_DIR, "dist");

export function build() {
  const startTime = performance.now();

  // Ensure clean dist/
  if (fs.existsSync(DIST_DIR)) {
    fs.rmSync(DIST_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(DIST_DIR, { recursive: true });

  const globalTokensPath = path.join(SRC_DIR, "_global-tokens.css");
  const globalTokens = fs.readFileSync(globalTokensPath, "utf-8");

  let fileCount = 0;

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const srcPath = path.join(dir, entry.name);
      const relPath = path.relative(SRC_DIR, srcPath);
      const destPath = path.join(DIST_DIR, relPath);

      if (entry.isDirectory()) {
        fs.mkdirSync(destPath, { recursive: true });
        walk(srcPath);
      } else if (entry.isFile() && entry.name.endsWith(".css")) {
        // Skip internal/private token files
        if (entry.name.startsWith("_")) continue;

        let content = fs.readFileSync(srcPath, "utf-8");

        // In core.css, inline _global-tokens.css into @layer design-system.tokens
        if (relPath === "core.css") {
          const inlinedTokens = `@layer design-system.tokens {\n${globalTokens}\n}`;
          content = content.replace(
            /@import\s+["']_global-tokens\.css["']\s+layer\([^)]+\);/,
            inlinedTokens
          );
        }

        const minified = esbuild.transformSync(content, {
          loader: "css",
          minify: true,
          legalComments: "inline",
        }).code;

        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, minified, "utf-8");
        fileCount++;
      }
    }
  }

  walk(SRC_DIR);

  const duration = (performance.now() - startTime).toFixed(1);
  console.log(`✓ Built ${fileCount} files to dist/ in ${duration}ms`);
}

// Watch mode support: node scripts/build.js --watch
if (process.argv.includes("--watch")) {
  build();
  console.log("👀 Watching lib/ for changes...");

  let debounceTimer;
  fs.watch(SRC_DIR, { recursive: true }, (eventType, filename) => {
    if (!filename || !filename.endsWith(".css")) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      console.log(`\nChange detected in ${filename}, rebuilding...`);
      try {
        build();
      } catch (err) {
        console.error("Build failed:", err);
      }
    }, 50);
  });
} else {
  build();
}
