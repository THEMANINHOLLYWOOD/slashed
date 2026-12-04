// The picture a link to Slashed shows when it is pasted somewhere (Open Graph):
// 1200×630, the wordmark and the card over the dunes, nobody's figures on it.
// Open the app with ?debug=1, then:
//
//   const { og } = await import('/dev/og.js?v=' + Date.now());
//   const canvas = await og();          // also laid over the page so it can be looked at
//
// Save the result as slashed/assets/og.jpg (index.html points there).
import { background, wordmark, kicker, font, SERIF } from '/src/share.js';
import { fontsReady } from '/src/util.js';

export async function og() {
  const S = window.slashed;
  if (!S) throw new Error('open the app with ?debug=1 first');
  await fontsReady();
  const W = 1200, H = 630, year = S.year().year;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.drawImage(background(W, H, (year % 7) + 0.3, [0.24, 0.02]), 0, 0);
  // the left third carries the type: take it down toward black
  const wash = g.createLinearGradient(0, 0, W, 0);
  wash.addColorStop(0, 'rgba(6,5,4,.78)'); wash.addColorStop(0.45, 'rgba(6,5,4,.25)'); wash.addColorStop(1, 'rgba(6,5,4,0)');
  g.fillStyle = wash; g.fillRect(0, 0, W, H);

  // the card, on the right
  const cw = 640, ch = 500, cx = 884, cy = 318;
  const card = S.stage.snapshot(cw, ch, { rx: -0.3, ry: 0.42, rz: 0.08, scale: 1.2 });
  const pool = g.createRadialGradient(cx, cy + 40, 0, cx, cy + 40, 400);
  pool.addColorStop(0, 'rgba(255,206,120,.12)'); pool.addColorStop(1, 'rgba(255,206,120,0)');
  g.fillStyle = pool; g.fillRect(cx - 500, cy - 400, 1000, 800);
  if (card) {
    g.save();
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 40; g.shadowOffsetY = 22;
    g.drawImage(card, cx - cw / 2, cy - ch / 2);
    g.restore();
  }

  // the words, on the left
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  kicker(g, 'Your year on Slash', 84, 236, 22);
  wordmark(g, 84, 368, 138, year);
  font(g, 400, 44, SERIF, 'italic');
  g.fillStyle = 'rgba(245,239,226,.62)';
  g.fillText('Replayed.', 84, 446);

  document.getElementById('ogdbg')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'ogdbg';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000;display:flex;align-items:center;justify-content:center';
  c.style.cssText = 'max-width:100vw;max-height:100vh;display:block';
  wrap.appendChild(c);
  document.body.appendChild(wrap);
  return c;
}
