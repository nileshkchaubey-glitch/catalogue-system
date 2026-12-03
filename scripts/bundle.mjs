import fs from "node:fs";
import path from "node:path";
import { build } from "vite";
import { assetHeaders } from "../server/asset-headers.mjs";

const assets = {};
const hostedOcr = process.argv.includes("--hosted-ocr");
const hostedDir = path.join("dist", "hosted-assets");
const ocrRoute = "/ocr/v7";
const ocrDir = path.join(hostedOcr ? hostedDir : "dist", ocrRoute);
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".png": "image/png",
  ".gz": "application/gzip",
  ".txt": "text/plain; charset=utf-8",
};
const ocrFiles = [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
  ["tesseract.js/LICENSE.md", "tesseract-license.txt"],
  ["tesseract.js-core/LICENSE", "core-license.txt"],
  ["tesseract.js/dist/worker.min.js.LICENSE.txt", "worker-notices.txt"],
];
fs.mkdirSync(ocrDir, { recursive: true });
for (const [source, name] of ocrFiles) {
  fs.copyFileSync(path.join("node_modules", source), path.join(ocrDir, name));
}
if (hostedOcr) {
  const rules = ocrFiles.map(([, name]) => {
    const route = `${ocrRoute}/${name}`;
    const headers = assetHeaders(route, contentTypes[path.extname(name)]);
    return [route, ...Object.entries(headers).map(([key, value]) => `  ${key}: ${value}`)].join("\n");
  });
  fs.writeFileSync(path.join(hostedDir, "_headers"), `${rules.join("\n\n")}\n`);
}
function visit(dir) {
  for (const name of fs.readdirSync(dir)) {
    const f = path.join(dir, name);
    if (f === path.join("dist", "server") || f === hostedDir) continue;
    if (fs.statSync(f).isDirectory()) visit(f);
    else {
      const type = contentTypes[path.extname(f)];
      if (type)
        assets["/" + path.relative("dist", f).split(path.sep).join("/")] = {
          type,
          data: fs.readFileSync(f).toString("base64"),
        };
    }
  }
}
visit("dist");
await build({
  configFile: false,
  publicDir: false,
  plugins: [{
    name: "catalogue-assets",
    resolveId(id) {
      if (id === "virtual:catalogue-assets") return "\0" + id;
    },
    load(id) {
      if (id === "\0virtual:catalogue-assets") return `export default ${JSON.stringify(assets)}`;
    },
  }],
  build: {
    outDir: "dist/server",
    emptyOutDir: true,
    lib: { entry: "server/index.mjs", formats: ["es"], fileName: () => "index.js" },
    target: "esnext",
    minify: false,
    reportCompressedSize: false,
  },
});
