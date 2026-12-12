import { useEffect, useRef, useState } from "react";

// QR code for a prepared buyer link, drawn in the browser. The library loads only when a link is shown.
type Matrix = { size: number; dark: (row: number, col: number) => boolean };
async function makeMatrix(text: string): Promise<Matrix> {
  const { default: qrcode } = await import("qrcode-generator");
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return { size: qr.getModuleCount(), dark: (r, c) => qr.isDark(r, c) };
}
function draw(canvas: HTMLCanvasElement, m: Matrix, px: number, caption?: string) {
  const quiet = 4, cell = Math.floor(px / (m.size + quiet * 2)), side = cell * (m.size + quiet * 2);
  const captionHeight = caption ? Math.round(side * 0.12) : 0;
  canvas.width = side; canvas.height = side + captionHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#000";
  for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.dark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
  if (caption) {
    ctx.font = "600 " + Math.round(captionHeight * 0.42) + "px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(caption, side / 2, side + captionHeight / 2 - cell);
  }
}

export function LinkQr({ url, title }: { url: string; title: string }) {
  const view = useRef<HTMLCanvasElement>(null);
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  const [issue, setIssue] = useState("");
  useEffect(() => {
    let live = true;
    setMatrix(null); setIssue("");
    makeMatrix(url).then(m => { if (live) setMatrix(m); }).catch(() => { if (live) setIssue("QR code could not be created."); });
    return () => { live = false; };
  }, [url]);
  useEffect(() => { if (matrix && view.current) draw(view.current, matrix, 220); }, [matrix]);
  function download() {
    if (!matrix) return;
    const canvas = document.createElement("canvas");
    draw(canvas, matrix, 1200, "Scan to view: " + title);
    canvas.toBlob(blob => {
      if (!blob) { setIssue("QR image could not be created."); return; }
      const href = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), { href, download: "catalogue-qr-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".png" });
      a.click(); setTimeout(() => URL.revokeObjectURL(href), 1000);
    }, "image/png");
  }
  return <div className="link-qr">
    <canvas ref={view} role="img" aria-label={"QR code for the " + title + " link"} />
    <div className="link-qr-actions">
      <button type="button" className="secondary" disabled={!matrix} onClick={download}>Download QR (PNG)</button>
      <small className="muted">Print size 1200 px. Anyone who scans it can open the link until it expires or you revoke it.</small>
    </div>
    {issue && <p role="alert">{issue}</p>}
  </div>;
}
