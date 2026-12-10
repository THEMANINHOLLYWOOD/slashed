#!/usr/bin/env python3
"""Wrapped on this machine's real GPU, mode by mode, through Chrome's DevTools protocol.

    python3 tools/perf_trace.py                         # every mode: 3 minutes at 4x, 40 s at 6x
    python3 tools/perf_trace.py --modes reel,court      # some of them
    python3 tools/perf_trace.py --soak 20 --short 0     # a quick look
    python3 tools/perf_trace.py --profile 15            # …and where the main thread's time goes (a CPU profile)
    python3 tools/perf_trace.py --trace 8               # …and a trace to open in DevTools' Performance panel
    python3 tools/perf_trace.py --device desktop --rates 1

Nothing to install: it starts serve.py on a free port and a real Chrome (a window, not headless, with a throwaway
profile, so the picture is drawn by this machine's GPU and presented at the screen's own rate), and talks to it over
the DevTools protocol with the standard library alone. Each mode is opened the way a visitor would open it, under
DevTools' own phone emulation (screen, touch, user agent) and CPU throttle, and then used: taps, drags and the
buttons, sent as real input.

What is measured, per mode and per throttle:
  frames     the time between one drawn frame and the next (ms): median, p95, p99, worst; how many ran over 16.7 and
             33.4 ms; frames a second. A frame is a screen refresh in which the page drew something with WebGL.
  work       the main thread's time inside the frame's callbacks (ms): what the throttle multiplies.
  long tasks tasks over 50 ms (the browser's own count): how many, and their total.
  calls      WebGL draw calls and triangles a frame, every pass and every canvas (counted at the context).
  memory     the JS heap after a forced collection at the start and at the end, three.js's geometries, textures and
             programs, DOM nodes, and the renderer's and the GPU process's resident memory, sampled every 5 s.
  heat       no sensor can be read without root, so what makes heat is: CPU seconds a second in the renderer and in
             the GPU process (from Chrome's own accounting), the GPU's utilisation (ioreg, the whole machine's, so
             only as good as the machine is otherwise idle), and macOS's thermal warning level.

Results go to --out (default exports/perf/<label>/): one JSON per mode, summary.json and summary.md.
`--compare A B` prints two runs side by side.
"""
import argparse
import base64
import json
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')

# DevTools' own presets, as its device toolbar sets them.
DEVICES = {
    'pixel7': dict(width=412, height=915, dpr=2.625, mobile=True,
                   ua='Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Mobile Safari/537.36'),
    'iphone14': dict(width=390, height=844, dpr=3, mobile=True,
                     ua='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/{v}.0.0.0 Mobile/15E148 Safari/604.1'),
    'small': dict(width=360, height=740, dpr=3, mobile=True, memory=4,
                  ua='Mozilla/5.0 (Linux; Android 12; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Mobile Safari/537.36'),
    'desktop': dict(width=1440, height=900, dpr=2, mobile=False, ua=None),
}

# ------------------------------------------------------------------------------------------------ the wire


class WS:
    """A WebSocket client, enough of one for the DevTools protocol (text frames, any length, pings answered)."""

    def __init__(self, url):
        m = re.match(r'ws://([^:/]+):(\d+)(/.*)', url)
        host, port, path = m.group(1), int(m.group(2)), m.group(3)
        self.s = socket.create_connection((host, port))
        self.s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f'GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
                        f'Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n').encode())
        buf = b''
        while b'\r\n\r\n' not in buf:
            chunk = self.s.recv(4096)
            if not chunk:
                raise ConnectionError('closed during the handshake')
            buf += chunk
        head, rest = buf.split(b'\r\n\r\n', 1)
        if b' 101 ' not in head.split(b'\r\n')[0]:
            raise ConnectionError(head.decode(errors='replace'))
        self.buf = bytearray(rest)
        self.lock = threading.Lock()

    def _read(self, n):
        while len(self.buf) < n:
            chunk = self.s.recv(1 << 18)
            if not chunk:
                raise ConnectionError('closed')
            self.buf += chunk
        out = bytes(self.buf[:n])
        del self.buf[:n]
        return out

    def recv(self):
        data = bytearray()
        while True:
            b0, b1 = self._read(2)
            fin, op, n = b0 & 0x80, b0 & 0x0F, b1 & 0x7F
            if n == 126:
                n = struct.unpack('>H', self._read(2))[0]
            elif n == 127:
                n = struct.unpack('>Q', self._read(8))[0]
            mask = self._read(4) if b1 & 0x80 else None
            payload = self._read(n)
            if mask:
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
            if op == 8:
                raise ConnectionError('closed by Chrome')
            if op == 9:
                self._send(10, payload)
                continue
            if op == 10:
                continue
            data += payload
            if fin:
                return data.decode('utf-8')

    def _send(self, op, payload):
        n = len(payload)
        head = bytes([0x80 | op])
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += bytes([0x80 | 126]) + struct.pack('>H', n)
        else:
            head += bytes([0x80 | 127]) + struct.pack('>Q', n)
        mask = os.urandom(4)
        if n:
            key = (mask * (n // 4 + 1))[:n]
            payload = (int.from_bytes(payload, 'big') ^ int.from_bytes(key, 'big')).to_bytes(n, 'big')
        with self.lock:
            self.s.sendall(head + mask + payload)

    def send(self, text):
        self._send(1, text.encode())

    def close(self):
        try:
            self.s.close()
        except OSError:
            pass


class CDP:
    """One DevTools connection: `call(method, params)` waits for its answer; events go to `on[method]`."""

    def __init__(self, url):
        self.ws = WS(url)
        self.n = 0
        self.answers = {}
        self.on = {}
        self.cv = threading.Condition()
        self.dead = None
        threading.Thread(target=self._pump, daemon=True).start()

    def _pump(self):
        try:
            while True:
                msg = json.loads(self.ws.recv())
                if 'id' in msg:
                    with self.cv:
                        self.answers[msg['id']] = msg
                        self.cv.notify_all()
                else:
                    fn = self.on.get(msg.get('method'))
                    if fn:
                        try:
                            fn(msg.get('params', {}))
                        except Exception as err:  # a handler's own trouble must not end the connection
                            sys.stderr.write(f'[perf] {msg.get("method")}: {err}\n')
        except Exception as err:
            with self.cv:
                self.dead = err
                self.cv.notify_all()

    def call(self, method, params=None, timeout=90):
        with self.cv:
            self.n += 1
            i = self.n
        self.ws.send(json.dumps({'id': i, 'method': method, 'params': params or {}}))
        end = time.time() + timeout
        with self.cv:
            while i not in self.answers:
                if self.dead:
                    raise self.dead
                left = end - time.time()
                if left <= 0:
                    raise TimeoutError(method)
                self.cv.wait(left)
            msg = self.answers.pop(i)
        if 'error' in msg:
            raise RuntimeError(f'{method}: {msg["error"].get("message")}')
        return msg.get('result', {})

    def js(self, expr, timeout=90):
        """Evaluate in the page (a promise is awaited) and return its value."""
        r = self.call('Runtime.evaluate', {'expression': expr, 'awaitPromise': True, 'returnByValue': True, 'userGesture': True}, timeout)
        if 'exceptionDetails' in r:
            d = r['exceptionDetails']
            raise RuntimeError('page: ' + str((d.get('exception') or {}).get('description') or d.get('text')))
        return r.get('result', {}).get('value')

    def close(self):
        self.ws.close()


# ------------------------------------------------------------------------------------------------ in the page

# Put in before any of the page's own code. It counts, and changes nothing: what the page draws and when is its own.
PROBE = r"""
(() => {
  if (window.__perf) return;
  const P = window.__perf = { on: false, frames: [], long: [], n: 0 };
  let calls = 0, tris = 0;
  // Draw calls and triangles, at the context: every pass of every canvas, whoever makes them.
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    const p = C && C.prototype;
    if (!p) continue;
    const de = p.drawElements, da = p.drawArrays, dei = p.drawElementsInstanced, dai = p.drawArraysInstanced;
    p.drawElements = function (m, c, t, o) { calls++; if (m === 4) tris += c / 3; return de.call(this, m, c, t, o); };
    p.drawArrays = function (m, f, c) { calls++; if (m === 4) tris += c / 3; return da.call(this, m, f, c); };
    if (dei) p.drawElementsInstanced = function (m, c, t, o, n) { calls++; if (m === 4) tris += (c / 3) * n; return dei.call(this, m, c, t, o, n); };
    if (dai) p.drawArraysInstanced = function (m, f, c, n) { calls++; if (m === 4) tris += (c / 3) * n; return dai.call(this, m, f, c, n); };
  }
  // Frames: every callback of one screen refresh is timed; a refresh in which something was drawn is a frame.
  const raf = window.requestAnimationFrame.bind(window);
  let cur = -1, work = 0, c0 = 0, t0 = 0;
  const flush = () => {
    if (cur >= 0 && calls > c0) { P.n++; if (P.on) P.frames.push(cur, work, calls - c0, tris - t0); }
  };
  window.requestAnimationFrame = (cb) => raf((now) => {
    if (now !== cur) { flush(); cur = now; work = 0; c0 = calls; t0 = tris; }
    const s = performance.now();
    try { cb(now); } finally { work += performance.now() - s; }
  });
  try {
    new PerformanceObserver((list) => { if (P.on) for (const e of list.getEntries()) P.long.push(e.startTime, e.duration); }).observe({ entryTypes: ['longtask'] });
  } catch (_) { /* no long-task timing here */ }
  P.start = () => { P.frames = []; P.long = []; P.on = true; P.t0 = performance.now(); };
  P.stop = () => { P.on = false; return { frames: P.frames, long: P.long, ms: performance.now() - P.t0 }; };
  // What three.js holds, and where the page is.
  P.state = () => {
    const S = window.slashed, st = S && S.stage, R = st && st.renderer, I = R && R.info;
    const cv = st && st.canvas;
    return {
      view: document.body.dataset.view || '', shot: st ? st.shotName : null,
      px: cv ? [cv.width, cv.height] : null, ratio: st ? +(st.px || st.dpr).toFixed(3) : null, dpr: st ? st.dpr : null,
      post: st && st.post ? !!st.post.enabled : null,
      geometries: I ? I.memory.geometries : null, textures: I ? I.memory.textures : null, programs: I && I.programs ? I.programs.length : null,
      heap: performance.memory ? performance.memory.usedJSHeapSize : null, drawn: P.n,
    };
  };
  /**
   * What the stage's picture costs the GPU, from the GPU's own clock: a timer query round each of the next `frames`
   * draws of the page's own loop (every pass of the frame; nothing is held or stepped). Milliseconds a frame.
   */
  P.gpu = async (frames = 120) => {
    const S = window.slashed, st = S && S.stage;
    if (!st) return null;
    const gl = st.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return { error: 'no timer queries here' };
    const proto = Object.getPrototypeOf(st), qs = [];
    let n = 0, busy = false;
    st.draw = function () {
      if (busy || n >= frames) return proto.draw.call(this);
      busy = true;
      const q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      try { return proto.draw.call(this); } finally { gl.endQuery(ext.TIME_ELAPSED_EXT); qs.push(q); n++; busy = false; }
    };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let k = 0; k < 300 && n < frames; k++) await wait(100);
    delete st.draw;
    await wait(300);
    const ms = [];
    for (const q of qs) {
      for (let k = 0; k < 50 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await wait(20);
      if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(ext.GPU_DISJOINT_EXT)) ms.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(q);
    }
    if (!ms.length) return { error: 'no results' };
    ms.sort((a, b) => a - b);
    const r2 = (v) => Math.round(v * 100) / 100;
    return { n: ms.length, avg: r2(ms.reduce((a, b) => a + b, 0) / ms.length), med: r2(ms[ms.length >> 1]), p90: r2(ms[Math.floor(ms.length * 0.9)]) };
  };
  const seen = (n) => { if (!n || n.hidden || n.disabled) return false; const r = n.getBoundingClientRect(), cs = getComputedStyle(n); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && cs.pointerEvents !== 'none'; };
  /** The middle of the first thing matching `sel` that is on screen and can be pressed: [x, y], or null. */
  P.at = (sel, k = 0) => { const all = [...document.querySelectorAll(sel)].filter(seen); const n = all[Math.min(k, all.length - 1)]; if (!n) return null; const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  P.count = (sel) => [...document.querySelectorAll(sel)].filter(seen).length;
  /** The same, for the first one whose words contain `text`. */
  P.atText = (sel, text) => { const n = [...document.querySelectorAll(sel)].filter(seen).find((q) => q.textContent.includes(text)); if (!n) return null; const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
})();
"""

# ------------------------------------------------------------------------------------------------ the browser


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    p = s.getsockname()[1]
    s.close()
    return p


def get_json(url, timeout=5):
    with urllib.request.urlopen(url, timeout=timeout) as r:
        return json.loads(r.read().decode())


class Browser:
    def __init__(self, device, online=False, window=None):
        self.dev = DEVICES[device]
        self.profile = tempfile.mkdtemp(prefix='slashed-perf-chrome-')
        w, h = (self.dev['width'] + 40, self.dev['height'] + 140) if self.dev['mobile'] else (self.dev['width'], self.dev['height'] + 90)
        args = [
            CHROME, f'--user-data-dir={self.profile}', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
            # Kept drawing whatever else is on the screen: a window behind another is otherwise slowed to a crawl.
            '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
            '--disable-features=CalculateNativeWinOcclusion,Translate,MediaRouter', '--disable-sync', '--disable-extensions',
            '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--hide-crash-restore-bubble',
            f'--window-size={w},{h}', f'--window-position={window or "60,60"}', 'about:blank',
        ]
        self.proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        port_file = os.path.join(self.profile, 'DevToolsActivePort')
        for _ in range(200):
            if os.path.exists(port_file) and os.path.getsize(port_file) > 0:
                break
            time.sleep(0.1)
        else:
            raise RuntimeError('Chrome did not open its DevTools port')
        with open(port_file) as f:
            self.port = int(f.read().split()[0])
        ver = get_json(f'http://127.0.0.1:{self.port}/json/version')
        self.version = ver.get('Browser', '')
        self.major = (re.search(r'/(\d+)', self.version) or [0, '0'])[1]
        self.browser = CDP(ver['webSocketDebuggerUrl'])
        page = next(t for t in get_json(f'http://127.0.0.1:{self.port}/json/list') if t['type'] == 'page')
        self.page = CDP(page['webSocketDebuggerUrl'])
        p = self.page
        for d in ('Page', 'Runtime', 'Performance'):
            p.call(d + '.enable')
        p.call('Page.addScriptToEvaluateOnNewDocument', {'source': PROBE})
        d = self.dev
        if d.get('memory'):
            p.call('Page.addScriptToEvaluateOnNewDocument', {'source': f"Object.defineProperty(Navigator.prototype, 'deviceMemory', {{ get: () => {d['memory']} }});"})
        if d['mobile']:
            p.call('Emulation.setDeviceMetricsOverride', {'width': d['width'], 'height': d['height'], 'deviceScaleFactor': d['dpr'], 'mobile': True,
                                                           'screenOrientation': {'type': 'portraitPrimary', 'angle': 0}})
            p.call('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
            p.call('Emulation.setUserAgentOverride', {'userAgent': d['ua'].format(v=self.major), 'platform': 'Linux armv81' if 'Android' in d['ua'] else 'iPhone'})
        else:
            p.call('Emulation.setDeviceMetricsOverride', {'width': d['width'], 'height': d['height'], 'deviceScaleFactor': d['dpr'], 'mobile': False})
        # Out of the public lobby (presence.js, room.js: PeerJS's server introduces every open page to every other, and
        # anyone listed can be joined or brought into a party without being asked): a page being measured is nobody
        # to meet, and must not be taken somewhere else mid-run. The party is played with its bots.
        if not online:
            p.call('Network.enable')
            p.call('Network.setBlockedURLs', {'urls': ['*0.peerjs.com*']})
        # The page draws half as often while its window is not the one in front (main.js `away`): it is told it is.
        p.call('Emulation.setFocusEmulationEnabled', {'enabled': True})
        self.touch = d['mobile']

    # ---- input, as a hand's

    def tap(self, x, y, hold=0.06):
        p = self.page
        if self.touch:
            p.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
            time.sleep(hold)
            p.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        else:
            p.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y})
            p.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})
            time.sleep(hold)
            p.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1})

    def drag(self, x0, y0, x1, y1, secs=0.5, steps=14):
        p = self.page
        if self.touch:
            p.call('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y0}]})
        else:
            p.call('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x0, 'y': y0, 'button': 'left', 'clickCount': 1})
        for i in range(1, steps + 1):
            k = i / steps
            x, y = x0 + (x1 - x0) * k, y0 + (y1 - y0) * k
            time.sleep(secs / steps)
            if self.touch:
                p.call('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y}]})
            else:
                p.call('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'button': 'left', 'buttons': 1})
        if self.touch:
            p.call('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        else:
            p.call('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x1, 'y': y1, 'button': 'left', 'clickCount': 1})

    def key(self, key, code=None, vk=0):
        p = self.page
        base = {'key': key, 'code': code or ('Key' + key.upper() if len(key) == 1 else key), 'windowsVirtualKeyCode': vk or (ord(key.upper()) if len(key) == 1 else 0)}
        p.call('Input.dispatchKeyEvent', {'type': 'keyDown', **base, **({'text': key} if len(key) == 1 else {})})
        p.call('Input.dispatchKeyEvent', {'type': 'keyUp', **base})

    def press(self, sel, k=0):
        """Tap the first thing matching `sel` that is on screen. Returns whether there was one."""
        at = self.page.js(f'__perf.at({json.dumps(sel)}, {k})')
        if not at:
            return False
        self.tap(at[0], at[1])
        return True

    def press_text(self, sel, text):
        at = self.page.js(f'__perf.atText({json.dumps(sel)}, {json.dumps(text)})')
        if not at:
            return False
        self.tap(at[0], at[1])
        return True

    def type(self, text):
        self.page.call('Input.insertText', {'text': text})

    def size(self):
        return self.dev['width'], self.dev['height']

    # ---- the visit

    def open(self, url, rate=1, boot=90):
        p = self.page
        p.call('Emulation.setCPUThrottlingRate', {'rate': 1})          # loaded at full speed: the load is not what is judged
        p.call('Page.navigate', {'url': url})
        end = time.time() + boot
        ok = False
        while time.time() < end:
            time.sleep(0.5)
            try:
                ok = p.js("!!(window.slashed && window.slashed.stage) && !document.body.classList.contains('loading')")
            except Exception:
                ok = False
            if ok:
                break
        if not ok:
            raise RuntimeError('the page did not come up: ' + url)
        time.sleep(1.5)
        if rate != 1:
            p.call('Emulation.setCPUThrottlingRate', {'rate': rate})

    def procs(self):
        """Chrome's own accounting: { pid: { type, cpu (seconds so far) } }."""
        out = {}
        try:
            for q in self.browser.call('SystemInfo.getProcessInfo').get('processInfo', []):
                out[q['id']] = {'type': q['type'], 'cpu': q['cpuTime']}
        except Exception:
            pass
        return out

    def close(self):
        try:
            self.browser.call('Browser.close', timeout=5)
        except Exception:
            pass
        try:
            self.proc.wait(timeout=8)
        except Exception:
            self.proc.kill()
        self.page.close()
        self.browser.close()
        shutil.rmtree(self.profile, ignore_errors=True)


# ------------------------------------------------------------------------------------------------ the modes
#
# Each: where it opens, how it is got into (`enter`, at full speed), and what a visitor does there (`act`, called
# about once a second with the seconds so far and a notebook of its own). Everything is real input or a real button,
# except where the app's own menu is two taps deep for one call: then the call the menu's line makes is made.

def _wait(b, expr, secs=30, every=0.4):
    end = time.time() + secs
    while time.time() < end:
        try:
            if b.page.js(expr):
                return True
        except Exception:
            pass
        time.sleep(every)
    return False


def _ride_open(b):
    """Story, with the train standing at its first stop and its words up."""
    _wait(b, "(() => { const S = slashed, j = S.journey, st = S.stage; return st.shotName === 'rails' && !st.pending && j.active && !j.move && j.cap && j.cap.stop === j.at && st.state.arrive == null; })()", 60)
    time.sleep(1.0)


def _reel_loop(b, t, n):
    """The reel plays itself. A tap on the right now and then, as someone does; from the last screen, round again."""
    w, h = b.size()
    if t - n.get('tap', 0) > 22:
        n['tap'] = t
        b.tap(w * 0.84, h * 0.5)
    st = b.page.js('(() => { const s = slashed.story; return [s.i, s.count, s.elapsed || 0]; })()')
    if st and st[0] >= st[1] - 1:
        n['end'] = n.get('end', 0) + 1
        if n['end'] > 8:
            n['end'] = 0
            b.page.js('slashed.story.go(0)')


def enter_reel(b):
    time.sleep(1.0)


def enter_story(b):
    _ride_open(b)


def act_story(b, t, n):
    w, h = b.size()
    # Someone looks round with a finger now and then; at the end of the line, they ride again.
    if t - n.get('drag', 0) > 17:
        n['drag'] = t
        b.drag(w * 0.3, h * 0.45, w * 0.7, h * 0.4, 0.6)
    if b.page.js('slashed.journey.done'):
        n['done'] = n.get('done', 0) + 1
        if n['done'] > 6:
            n['done'] = 0
            b.page.js('slashed.journey.go(0)')


def enter_gondola(b):
    _ride_open(b)
    _wait(b, 'slashed.journey.canGondola()', 20)
    b.page.js('slashed.journey.takeGondola()')          # the menu's "Take the gondola"
    time.sleep(2.5)


def act_gondola(b, t, n):
    act_story(b, t, n)
    if not b.page.js('slashed.journey.gond') and b.page.js('slashed.journey.canGondola()'):
        b.page.js('slashed.journey.takeGondola()')


def enter_court(b):
    _ride_open(b)
    b.page.js('slashed.journey.getOut()')               # "Get out" at the foot
    time.sleep(4.0)


def act_court(b, t, n):
    w, h = b.size()
    if not b.page.js('slashed.journey.out'):
        if b.page.js('(() => { const j = slashed.journey; return j.active && !j.move && !j.done && j.cap.stop === j.at; })()'):
            b.page.js('slashed.journey.getOut()')
        return
    # The one round button when it shows (shoot, kick, putt, bowl); otherwise a tap on the court walks there.
    if t - n.get('go', 0) > 3.2 and b.press('.ct .ct-go'):
        n['go'] = t
        return
    if t - n.get('walk', 0) > 2.4:
        n['walk'] = t
        k = n['k'] = n.get('k', 0) + 1
        xs, ys = [0.3, 0.68, 0.5, 0.22, 0.78, 0.45], [0.6, 0.56, 0.68, 0.64, 0.62, 0.52]
        b.tap(w * xs[k % 6], h * ys[k % 6])


RIDE_KINDS = ['balloon', 'plane', 'buggy', 'scooter', 'skate']


def enter_vehicles(b):
    enter_court(b)
    time.sleep(2.0)


def act_vehicles(b, t, n):
    w, h = b.size()
    if not b.page.js('slashed.journey.out'):
        if b.page.js('(() => { const j = slashed.journey; return j.active && !j.move && !j.done && j.cap.stop === j.at; })()'):
            b.page.js('slashed.journey.getOut()')
        return
    riding = b.page.js("document.documentElement.classList.contains('riding')")
    if not riding:
        if t - n.get('pick', -9) < 4:
            return
        n['pick'] = t
        kind = RIDE_KINDS[n.get('k', 0) % len(RIDE_KINDS)]
        if not b.press(f'.vh-tray [data-k="{kind}"]'):
            # The slash in the corner, then "Ride something": the tray of the five.
            if not b.press('.vh .vh-go'):
                b.press('#app > .slash-menu .slash-btn')
                time.sleep(0.9)
                b.press_text('.slash-menu .mn-act', 'Ride something')
            time.sleep(0.7)
            if not b.press(f'.vh-tray [data-k="{kind}"]'):
                return
        n['k'] = n.get('k', 0) + 1
        n['on'] = t
        return
    # On it: its trick now and then, a tap to steer once, and off after a while for the next one.
    if t - n.get('on', t) > 32:
        n['on'] = t + 999
        if not b.press('.vh .vh-go'):                   # "Get out" (or the menu's "Get off the …")
            b.press('#app > .slash-menu .slash-btn')
            time.sleep(0.9)
            b.press_text('.slash-menu .mn-act', 'Get off')
        n['pick'] = t
        return
    if t - n.get('trick', 0) > 7:
        n['trick'] = t
        b.press('.vh .vh-trick')
    elif t - n.get('steer', 0) > 13:
        n['steer'] = t
        b.tap(w * 0.62, h * 0.58)


def enter_party(b):
    time.sleep(1.5)
    if b.press('#party .party-input'):                  # "What should we call you?"
        time.sleep(0.4)
        b.type('Perf Probe')
        time.sleep(0.3)
        b.press('#party .party-form button[type="submit"]')
        time.sleep(1.5)
    # It takes two: three bots, then Start. "Add a bot" has moved about the menu from one version to the next (a line
    # of the slash menu, then a line under the people in the party), so it is asked for as that line asks: addBot().
    for _ in range(3):
        b.page.js('slashed.party.addBot()')
        time.sleep(0.7)
    time.sleep(1.0)


def act_party(b, t, n):
    # The table's own buttons, whichever is up: start, an answer, on to the next, another game.
    for sel in ('[data-act="start"]', '[data-act="next"]', '[data-act="again"]'):
        if t - n.get(sel, -9) > 2.5 and b.press('#party ' + sel):
            n[sel] = t
            return
    if t - n.get('guess', -9) > 1.5:
        c = b.page.js("__perf.count('#party [data-act=\"guess\"]')")
        if c:
            n['guess'] = t
            n['g'] = n.get('g', 0) + 1
            b.press('#party [data-act="guess"]', n['g'] % c)


def enter_spatial(b):
    _wait(b, "document.body.classList.contains('aloft') && slashed.flight && slashed.flight.aloft.on", 40)
    time.sleep(2.0)


def act_spatial(b, t, n):
    w, h = b.size()
    # A drag flies the plane; let go, and it finds its loop again. The reel plays on under it.
    if t - n.get('fly', 0) > 12:
        n['fly'] = t
        k = n['k'] = n.get('k', 0) + 1
        b.drag(w * 0.5, h * 0.5, w * (0.72 if k % 2 else 0.3), h * (0.42 if k % 3 else 0.6), 0.9)
    st = b.page.js('(() => { const s = slashed.story; return [s.i, s.count]; })()')
    if st and st[0] >= st[1] - 1:
        n['end'] = n.get('end', 0) + 1
        if n['end'] > 8:
            n['end'] = 0
            b.page.js('slashed.story.go(0)')


def enter_camera(b):
    time.sleep(6.0)                                     # a chapter in, with its set standing
    b.page.js('slashed.menu.camera.fn()')               # the camera beside the slash
    _wait(b, "__perf.count('.camx .camx-shut') > 0", 20)
    time.sleep(1.0)


def act_camera(b, t, n):
    w, h = b.size()
    if b.page.js("__perf.count('.camx [data-c=\"again\"]') > 0"):
        if t - n.get('shot', 0) > 6:                    # what was taken is up: looked at, then back for another
            b.press('.camx [data-c="again"]')
        return
    if not b.page.js("__perf.count('.camx .camx-shut') > 0"):
        return
    # A photo early, a five-second video later (its ten-second loop is made in the browser), framing in between.
    if not n.get('photo') and t > 25:
        n['photo'] = n['shot'] = t
        b.press('.camx [data-c="shoot"]')
        return
    if not n.get('video') and t > 70:
        n['video'] = n['shot'] = t
        b.press('.camx [data-m="video"]')
        time.sleep(0.4)
        b.press('.camx [data-c="shoot"]')
        return
    if t - n.get('orbit', 0) > 5:
        n['orbit'] = t
        k = n['k'] = n.get('k', 0) + 1
        b.drag(w * 0.5, h * 0.42, w * (0.8 if k % 2 else 0.2), h * (0.36 if k % 3 else 0.5), 0.8)


MODES = {
    'reel': dict(name='Highlight reel', q='view=reel', view='story', enter=enter_reel, act=_reel_loop),
    'story': dict(name='Story (the train)', q='view=story', view='journey', enter=enter_story, act=act_story),
    'spatial': dict(name='Spatial (planes over the reel)', q='view=space', view='story', enter=enter_spatial, act=act_spatial),
    'gondola': dict(name='Story: gondola', q='view=story', view='journey', enter=enter_gondola, act=act_gondola),
    'vehicles': dict(name='Story: vehicles', q='view=story', view='journey', enter=enter_vehicles, act=act_vehicles),
    'party': dict(name='Party', q='view=party', view='party', enter=enter_party, act=act_party),
    'court': dict(name='Story: court', q='view=story', view='journey', enter=enter_court, act=act_court),
    'camera': dict(name='Camera', q='view=reel', view='story', enter=enter_camera, act=act_camera),
}

# ------------------------------------------------------------------------------------------------ measuring


def gpu_util():
    try:
        out = subprocess.run(['ioreg', '-r', '-d', '1', '-w', '0', '-c', 'IOAccelerator'], capture_output=True, text=True, timeout=5).stdout
        m = re.search(r'"Device Utilization %"=(\d+)', out)
        return int(m.group(1)) if m else None
    except Exception:
        return None


def thermal():
    try:
        out = subprocess.run(['pmset', '-g', 'therm'], capture_output=True, text=True, timeout=5).stdout
        m = re.search(r'CPU_Speed_Limit\s*=\s*(\d+)', out)
        w = re.search(r'thermal warning level[^\n]*?(\d+)', out, re.I)
        return {'speed_limit': int(m.group(1)) if m else 100, 'warning': int(w.group(1)) if w and 'No thermal' not in out else 0}
    except Exception:
        return None


def rss_kb(pid):
    try:
        return int(subprocess.run(['ps', '-o', 'rss=', '-p', str(pid)], capture_output=True, text=True, timeout=5).stdout.strip() or 0)
    except Exception:
        return 0


def pct(sorted_vals, p):
    if not sorted_vals:
        return 0
    return sorted_vals[min(len(sorted_vals) - 1, int(len(sorted_vals) * p))]


def frame_stats(rec):
    f = rec['frames']
    ts, work, calls, tris = f[0::4], f[1::4], f[2::4], f[3::4]
    gaps = sorted(b - a for a, b in zip(ts, ts[1:]) if b - a < 2000)
    n = len(gaps)
    if not n:
        return {'n': 0}
    w = sorted(work)
    c = sorted(calls)
    long = rec['long'][1::2]
    secs = rec['ms'] / 1000
    r1 = lambda v: round(v, 1)
    return {
        'n': n, 'secs': r1(secs), 'fps': r1(n / secs),
        'ms': {'p50': r1(pct(gaps, 0.5)), 'avg': r1(sum(gaps) / n), 'p95': r1(pct(gaps, 0.95)), 'p99': r1(pct(gaps, 0.99)), 'max': r1(gaps[-1])},
        'over16': round(100 * sum(1 for g in gaps if g > 17.5) / n, 1), 'over33': round(100 * sum(1 for g in gaps if g > 34.5) / n, 1),
        'over50': round(100 * sum(1 for g in gaps if g > 51) / n, 2),
        'work': {'avg': round(sum(w) / len(w), 2), 'p50': round(pct(w, 0.5), 2), 'p95': round(pct(w, 0.95), 2), 'max': r1(w[-1])},
        'calls': {'avg': round(sum(c) / len(c)), 'p95': pct(c, 0.95), 'max': c[-1]},
        'ktris': {'avg': round(sum(tris) / len(tris) / 1000, 1), 'max': round(max(tris) / 1000, 1)},
        'long': {'n': len(long), 'ms': round(sum(long)), 'worst': round(max(long)) if long else 0, 'per_min': r1(len(long) / secs * 60)},
    }


def snap(b, path):
    """The page as it stands, as a picture (to see that a mode is where it should be)."""
    try:
        d = b.page.call('Page.captureScreenshot', {'format': 'png'}, timeout=30)['data']
        with open(path, 'wb') as f:
            f.write(base64.b64decode(d))
    except Exception as err:
        sys.stderr.write(f'[perf] no picture: {err}\n')


def measure(b, mode, secs, rate, sample=5.0, profile=0, trace=0, out=None, tag='', shots=False):
    """Use `mode` for `secs` seconds at this throttle and say what it cost."""
    M = MODES[mode]
    p = b.page
    notes = {}
    shot_at = [secs * 0.35, secs * 0.8]
    samples = []
    p.call('HeapProfiler.enable')
    p.call('HeapProfiler.collectGarbage')
    time.sleep(0.3)
    heap0 = p.js('performance.memory.usedJSHeapSize')
    s0 = p.js('__perf.state()')
    procs0 = b.procs()
    wall0 = time.time()
    p.js('__perf.start()')
    t0 = time.time()
    next_sample = 0
    lost = 0
    while True:
        t = time.time() - t0
        if t >= secs:
            break
        try:
            M['act'](b, t, notes)
        except Exception as err:
            lost += 1
            if lost < 4:
                sys.stderr.write(f'[perf] {mode}: {err}\n')
        if shots and out and len(shot_at) and t >= shot_at[0]:
            shot_at.pop(0)
            snap(b, os.path.join(out, f'{mode}{tag}-{rate}x-{int(t)}s.png'))
        if t >= next_sample:
            next_sample += sample
            st = p.js('__perf.state()')
            pr = b.procs()
            row = {'t': round(t, 1), **st, 'gpu_util': gpu_util()}
            row['rss_renderer'] = max([rss_kb(pid) for pid, q in pr.items() if q['type'] == 'renderer'] or [0])
            row['rss_gpu'] = max([rss_kb(pid) for pid, q in pr.items() if q['type'] == 'GPU'] or [0])
            samples.append(row)
        time.sleep(max(0.05, min(0.9, secs - (time.time() - t0))))
    rec = p.js('__perf.stop()', timeout=120)
    wall = time.time() - wall0
    procs1 = b.procs()
    p.call('HeapProfiler.collectGarbage')
    time.sleep(0.3)
    heap1 = p.js('performance.memory.usedJSHeapSize')
    s1 = p.js('__perf.state()')
    cpu = {}
    for pid, q in procs1.items():
        d = q['cpu'] - procs0.get(pid, {'cpu': 0})['cpu']
        if q['type'] == 'GPU':
            cpu['gpu_process'] = round(d / wall, 3)
        elif q['type'] == 'renderer':
            cpu['renderer'] = max(cpu.get('renderer', 0), round(d / wall, 3))
        elif q['type'] == 'browser':
            cpu['browser'] = round(d / wall, 3)
    util = [r['gpu_util'] for r in samples if r['gpu_util'] is not None]
    res = {
        'mode': mode, 'name': M['name'], 'rate': rate, 'secs': secs, **frame_stats(rec),
        'memory': {
            'heap_mb': [round(heap0 / 1048576, 1), round(heap1 / 1048576, 1)], 'heap_growth_mb': round((heap1 - heap0) / 1048576, 2),
            'geometries': [s0['geometries'], s1['geometries']], 'textures': [s0['textures'], s1['textures']], 'programs': [s0['programs'], s1['programs']],
            'rss_renderer_mb': [round(samples[0]['rss_renderer'] / 1024), round(samples[-1]['rss_renderer'] / 1024)] if samples else None,
            'rss_gpu_mb': [round(samples[0]['rss_gpu'] / 1024), round(samples[-1]['rss_gpu'] / 1024)] if samples else None,
        },
        'heat': {'cpu': cpu, 'gpu_util': {'avg': round(sum(util) / len(util)) if util else None, 'max': max(util) if util else None}, 'thermal': thermal()},
        'stage': {'px': s1['px'], 'ratio': [s0['ratio'], s1['ratio']], 'post': s1['post'], 'view': s1['view'], 'shot': s1['shot']},
        'stayed': all(r['view'] == M['view'] for r in samples),
        'samples': samples,
    }
    try:
        res['gpu_ms'] = p.js('__perf.gpu(120)', timeout=60)
    except Exception as err:
        res['gpu_ms'] = {'error': str(err)}
    if profile:
        res['hot'] = cpu_profile(b, mode, profile, notes, secs)
    if trace and out:
        res['trace'] = take_trace(b, mode, trace, notes, secs, os.path.join(out, f'{mode}{tag}-{rate}x.trace.json'))
    return res


def cpu_profile(b, mode, secs, notes, t_base):
    """Where the main thread's time goes: the functions with the most time of their own, and by file."""
    p = b.page
    p.call('Profiler.enable')
    p.call('Profiler.setSamplingInterval', {'interval': 200})
    p.call('Profiler.start')
    t0 = time.time()
    while time.time() - t0 < secs:
        try:
            MODES[mode]['act'](b, t_base + time.time() - t0, notes)
        except Exception:
            pass
        time.sleep(0.5)
    prof = p.call('Profiler.stop', timeout=120)['profile']
    nodes = {n['id']: n for n in prof['nodes']}
    self_t = {}
    deltas = prof.get('timeDeltas', [])
    for nid, dt in zip(prof.get('samples', []), deltas):
        self_t[nid] = self_t.get(nid, 0) + dt
    total = sum(deltas) or 1
    by_fn, by_file = {}, {}
    for nid, us in self_t.items():
        cf = nodes[nid]['callFrame']
        url = cf.get('url', '')
        file = url.rsplit('/', 1)[-1].split('?')[0] if url else f'({cf.get("functionName") or "native"})'
        name = cf.get('functionName') or '(anonymous)'
        key = f'{name} {file}:{cf.get("lineNumber", 0) + 1}' if url else f'({name})'
        by_fn[key] = by_fn.get(key, 0) + us
        by_file[file] = by_file.get(file, 0) + us
    top = lambda d, n: [[k, round(100 * v / total, 1), round(v / 1000)] for k, v in sorted(d.items(), key=lambda kv: -kv[1])[:n]]
    return {'secs': secs, 'functions': top(by_fn, 45), 'files': top(by_file, 25), 'stalls': stalls(prof)}


def stalls(prof, least_ms=50, most=12):
    """The longest unbroken stretches of work in a CPU profile (what a long task was doing): for each, how long, the
    page's own function it was under, and the functions with the most time of their own inside it."""
    nodes = {n['id']: n for n in prof['nodes']}
    parent = {}
    for n in prof['nodes']:
        for c in n.get('children', []):
            parent[c] = n['id']
    label = {}
    for nid, n in nodes.items():
        cf = n['callFrame']
        url = cf.get('url', '')
        file = url.rsplit('/', 1)[-1].split('?')[0] if url else ''
        label[nid] = f"{cf.get('functionName') or '(anonymous)'} {file}:{cf.get('lineNumber', 0) + 1}" if url else f"({cf.get('functionName') or 'native'})".replace('((', '(').replace('))', ')')
    idle = {nid for nid, n in nodes.items() if n['callFrame'].get('functionName') in ('(idle)', '(root)')}

    def entry(nid):
        # the outermost of the page's own functions this sample was under (not three.js, not the probe)
        chain = []
        while nid in nodes:
            chain.append(nid)
            nid = parent.get(nid)
        for q in reversed(chain):
            url = nodes[q]['callFrame'].get('url', '')
            if url and 'three' not in url and '/src/' in url:
                return label[q]
        return label[chain[-2]] if len(chain) > 1 else label[chain[0]]

    runs, cur = [], None
    for nid, dt in zip(prof.get('samples', []), prof.get('timeDeltas', [])):
        if nid in idle:
            if cur:
                runs.append(cur)
                cur = None
            continue
        if cur is None:
            cur = {'us': 0, 'self': {}, 'entry': {}}
        cur['us'] += dt
        cur['self'][nid] = cur['self'].get(nid, 0) + dt
        e = entry(nid)
        cur['entry'][e] = cur['entry'].get(e, 0) + dt
    if cur:
        runs.append(cur)
    out = []
    for r in sorted(runs, key=lambda r: -r['us'])[:most]:
        if r['us'] < least_ms * 1000:
            break
        by = {}
        for nid, us in r['self'].items():
            by[label[nid]] = by.get(label[nid], 0) + us
        out.append({'ms': round(r['us'] / 1000), 'under': [[k, round(v / 1000)] for k, v in sorted(r['entry'].items(), key=lambda kv: -kv[1])[:3]],
                    'self': [[k, round(v / 1000)] for k, v in sorted(by.items(), key=lambda kv: -kv[1])[:6]]})
    return out


def take_trace(b, mode, secs, notes, t_base, path):
    """A trace DevTools' Performance panel opens (Load profile…)."""
    p = b.page
    events = []
    done = threading.Event()
    p.on['Tracing.dataCollected'] = lambda d: events.extend(d.get('value', []))
    p.on['Tracing.tracingComplete'] = lambda d: done.set()
    cats = ['-*', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'v8.execute',
            'disabled-by-default-v8.cpu_profiler', 'gpu', 'viz', 'cc', 'latencyInfo', 'blink.user_timing', 'toplevel', 'loading']
    p.call('Tracing.start', {'transferMode': 'ReportEvents', 'traceConfig': {'includedCategories': [c for c in cats if not c.startswith('-')], 'excludedCategories': ['*']}})
    t0 = time.time()
    while time.time() - t0 < secs:
        try:
            MODES[mode]['act'](b, t_base + time.time() - t0, notes)
        except Exception:
            pass
        time.sleep(0.5)
    p.call('Tracing.end')
    done.wait(120)
    with open(path, 'w') as f:
        json.dump({'traceEvents': events}, f)
    return {'path': os.path.relpath(path, REPO), 'events': len(events), 'mb': round(os.path.getsize(path) / 1048576, 1)}


# ------------------------------------------------------------------------------------------------ the report


def line(r):
    if not r.get('n'):
        return f"| {r['name']} | {r['rate']}x | no frames | | | | | | | | |"
    m, h = r['memory'], r['heat']
    return (f"| {r['name']} | {r['rate']}x | {r['fps']} | {r['ms']['p50']} / {r['ms']['p95']} / {r['ms']['p99']} / {r['ms']['max']} | {r['over33']}% | "
            f"{r['work']['avg']} / {r['work']['p95']} | {r['long']['n']} ({r['long']['ms']} ms) | {r['calls']['avg']} / {r['calls']['max']} | "
            f"{m['heap_growth_mb']:+.1f} | {(r.get('gpu_ms') or {}).get('med', '–')} | {h['cpu'].get('renderer', 0):.2f} / {h['cpu'].get('gpu_process', 0):.2f} |")


HEAD = ('| Mode | CPU | fps | frame ms p50 / p95 / p99 / max | over 33 ms | work ms avg / p95 | long tasks | draw calls avg / max | heap growth MB | GPU ms a frame | CPU s/s renderer / GPU proc |\n'
        '|---|---|---|---|---|---|---|---|---|---|---|')


def report(results, meta):
    out = [f"# Wrapped, measured on {meta['gpu']}", '',
           f"{meta['chrome']} · {meta['device']} ({meta['viewport']}) · WebGL: {meta['renderer']} · {meta['when']}", '', HEAD]
    out += [line(r) for r in results]
    return '\n'.join(out) + '\n'


def compare(a_dir, b_dir):
    A = {(r['mode'], r['rate']): r for r in json.load(open(os.path.join(a_dir, 'summary.json')))['results']}
    B = {(r['mode'], r['rate']): r for r in json.load(open(os.path.join(b_dir, 'summary.json')))['results']}
    print('| Mode | CPU | fps | frame p95 ms | over 33 ms | work ms avg | long tasks | draw calls avg | heap growth MB | GPU proc CPU s/s |')
    print('|---|---|---|---|---|---|---|---|---|---|')
    ch = lambda x, y, f='{}': f'{f.format(x)} → {f.format(y)}'
    for k in A:
        if k not in B or not A[k].get('n') or not B[k].get('n'):
            continue
        a, b = A[k], B[k]
        print(f"| {a['name']} | {a['rate']}x | {ch(a['fps'], b['fps'])} | {ch(a['ms']['p95'], b['ms']['p95'])} | {ch(a['over33'], b['over33'], '{}%')} | "
              f"{ch(a['work']['avg'], b['work']['avg'])} | {ch(a['long']['n'], b['long']['n'])} | {ch(a['calls']['avg'], b['calls']['avg'])} | "
              f"{ch(a['memory']['heap_growth_mb'], b['memory']['heap_growth_mb'], '{:+.1f}')} | {ch(a['heat']['cpu'].get('gpu_process', 0), b['heat']['cpu'].get('gpu_process', 0), '{:.2f}')} |")


# ------------------------------------------------------------------------------------------------ main


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--modes', default=','.join(MODES))
    ap.add_argument('--device', default='pixel7', choices=list(DEVICES))
    ap.add_argument('--rates', default='4,6', help='CPU throttles; the first is soaked for --soak seconds, the rest run --short')
    ap.add_argument('--soak', type=float, default=180)
    ap.add_argument('--short', type=float, default=40)
    ap.add_argument('--profile', type=float, default=0, help='seconds of CPU profile after the soak')
    ap.add_argument('--trace', type=float, default=0, help='seconds of DevTools trace after the soak')
    ap.add_argument('--label', default=time.strftime('%Y%m%d-%H%M%S'))
    ap.add_argument('--out', default=None)
    ap.add_argument('--port', type=int, default=0, help='a server already running (default: start serve.py on a free port)')
    ap.add_argument('--root', default=REPO, help='another checkout to serve and measure (one with a serve.py), e.g. main beside a branch')
    ap.add_argument('--query', default='', help='extra query for every page, e.g. fx=0')
    ap.add_argument('--online', action='store_true', help='let the page into the public lobby (PeerJS); off, so nobody can join or bring a page being measured')
    ap.add_argument('--shots', action='store_true', help='keep two pictures of each run (a third of the way in, and near the end)')
    ap.add_argument('--compare', nargs=2, metavar=('BEFORE', 'AFTER'))
    a = ap.parse_args()
    if a.compare:
        return compare(*a.compare)

    out = a.out or os.path.join(REPO, 'exports', 'perf', a.label)
    os.makedirs(out, exist_ok=True)
    server = None
    port = a.port
    if not port:
        port = free_port()
        root = os.path.abspath(a.root)
        server = subprocess.Popen([sys.executable, os.path.join(root, 'serve.py'), str(port)], cwd=root, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(50):
            try:
                urllib.request.urlopen(f'http://127.0.0.1:{port}/index.html', timeout=1).read(64)
                break
            except Exception:
                time.sleep(0.1)
    rates = [float(r) if '.' in r else int(r) for r in a.rates.split(',')]
    results, meta = [], None
    try:
        for mode in [m for m in a.modes.split(',') if m in MODES]:
            # A new browser for each mode: nothing one leaves behind (a heap, a cache of programs) is counted in the next.
            b = Browser(a.device, online=a.online)
            try:
                M = MODES[mode]
                url = f'http://localhost:{port}/?debug=1&{M["q"]}' + (f'&{a.query}' if a.query else '')
                for k, rate in enumerate(rates):
                    secs = a.soak if k == 0 else a.short
                    if secs <= 0:
                        continue
                    b.open(url)
                    M['enter'](b)
                    if meta is None:
                        info = b.page.js("(() => { const gl = slashed.stage.renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return { renderer: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), coarse: matchMedia('(pointer: coarse)').matches, dpr: devicePixelRatio, mem: navigator.deviceMemory, w: innerWidth, h: innerHeight, hz: null }; })()")
                        chip = subprocess.run(['sysctl', '-n', 'machdep.cpu.brand_string'], capture_output=True, text=True).stdout.strip()
                        meta = {'gpu': chip, 'chrome': b.version, 'device': a.device, 'viewport': f"{info['w']}×{info['h']} @{info['dpr']}", 'renderer': info['renderer'],
                                'coarse': info['coarse'], 'deviceMemory': info['mem'], 'when': time.strftime('%Y-%m-%d %H:%M'), 'query': a.query}
                        print(json.dumps(meta), flush=True)
                    b.page.call('Emulation.setCPUThrottlingRate', {'rate': rate})
                    time.sleep(1.0)
                    r = measure(b, mode, secs, rate, profile=a.profile if k == 0 else 0, trace=a.trace if k == 0 else 0, out=out, shots=a.shots)
                    results.append(r)
                    with open(os.path.join(out, f'{mode}-{rate}x.json'), 'w') as f:
                        json.dump(r, f, indent=1)
                    print(line(r), flush=True)
                    if not r['stayed']:
                        print(f'  (!) {mode} did not stay in its view: {sorted(set(s["view"] for s in r["samples"]))}', flush=True)
            except Exception as err:
                print(f'| {mode} | failed: {err} |', flush=True)
            finally:
                b.close()
    finally:
        if server:
            server.terminate()
    slim = [{k: v for k, v in r.items() if k != 'samples'} for r in results]
    with open(os.path.join(out, 'summary.json'), 'w') as f:
        json.dump({'meta': meta, 'results': slim}, f, indent=1)
    md = report(results, meta or {'gpu': '?', 'chrome': '?', 'device': a.device, 'viewport': '?', 'renderer': '?', 'when': ''})
    with open(os.path.join(out, 'summary.md'), 'w') as f:
        f.write(md)
    print('\n' + md)
    print('written to', os.path.relpath(out, REPO))


if __name__ == '__main__':
    main()
