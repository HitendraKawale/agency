// A name typed in place of a drawn signature, for someone who can't draw one. It becomes the same thing a drawn one is,
// moves and lines in a 358 by 148 box (components/platform/proposal/signature.tsx): the name is written in a script hand and
// every row of it is a line, a little short at both ends because the pen is round.
const [W, H] = [358, 148];
/** how finely the name is read before it is traced, and how far the pen's round end reaches past a line */
const FINE = 4;
const REACH = 0.8;

/** The ink in a picture `w` by `h`, read `fine` times finer across, as path data. `inked` says whether a point has ink. */
export function rowsToPath(w: number, h: number, inked: (x: number, y: number) => boolean, fine = FINE): string {
  const out: string[] = [];
  const at = (n: number) => String(Math.round(n * 10) / 10);
  for (let y = 0; y < h; y++) {
    let from = -1;
    for (let x = 0; x <= w * fine; x++) {
      const on = x < w * fine && inked(x, y);
      if (on && from < 0) from = x;
      if (on || from < 0) continue;
      const [a, b] = [from / fine + REACH, x / fine - REACH];
      const middle = (a + b) / 2;
      out.push(a < b ? `M${at(a)} ${y} L${at(b)} ${y}` : `M${at(middle)} ${y} L${at(middle + 0.1)} ${y}`);
      from = -1;
    }
  }
  return out.join(" ");
}

export function typedSignature(name: string): string {
  const canvas = Object.assign(document.createElement("canvas"), { width: W * FINE, height: H * FINE });
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) return "";
  const hand = (px: number) => `${px * FINE}px "Snell Roundhand", "Segoe Script", "Brush Script MT", cursive`;
  pen.font = hand(64);
  pen.font = hand(Math.min(64, (64 * (W - 56) * FINE) / Math.max(1, pen.measureText(name).width)));
  pen.textAlign = "center";
  pen.fillText(name, (W / 2) * FINE, H * 0.68 * FINE);
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
  return rowsToPath(W, H, (x, y) => (data[(y * FINE * canvas.width + x) * 4 + 3] ?? 0) > 110);
}
