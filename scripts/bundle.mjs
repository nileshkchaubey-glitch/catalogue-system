import fs from "node:fs";
import path from "node:path";
import { build } from "vite";
const assets = {};
const ocrDir=path.join("dist","ocr","v7");
fs.mkdirSync(ocrDir,{recursive:true});
for(const [source,name] of [["node_modules/tesseract.js/dist/worker.min.js","worker.min.js"],["node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js","tesseract-core-lstm.wasm.js"],["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz","eng.traineddata.gz"],["node_modules/tesseract.js/LICENSE.md","tesseract-license.txt"],["node_modules/tesseract.js-core/LICENSE","core-license.txt"],["node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt","worker-notices.txt"]])fs.copyFileSync(source,path.join(ocrDir,name));
function visit(dir) {
  for (const name of fs.readdirSync(dir)) {
    const f = path.join(dir, name);
    if (f === path.join("dist", "server")) continue;
    if (fs.statSync(f).isDirectory()) visit(f);
    else {
      const type = {
        ".html": "text/html; charset=utf-8",
        ".css": "text/css",
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".png": "image/png",
        ".gz": "application/gzip",
        ".txt": "text/plain; charset=utf-8",
      }[path.extname(f)];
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
