/* The circuit-board animations. All decoration: nothing here carries information.
 *   1. Hero: traces leave the pins of the code window (the chip) and carry signals to LEDs.
 *   2. About: a pick-and-place robot assembles a board, or follows the pointer.
 *   3. Experience: the timeline trace lights up as the reader scrolls.
 */
(function () {
    'use strict';
    const html = document.documentElement;
    const moving = html.dataset.motion !== 'off';
    const TAU = Math.PI * 2;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    let ink = {};
    function readInk() {
        const css = getComputedStyle(html);
        for (const name of ['mask', 'pour', 'trace', 'silk', 'silk-2', 'pad', 'led', 'robot', 'chip']) {
            ink[name] = css.getPropertyValue('--' + name).trim();
        }
    }
    readInk();

    /** Size a canvas to its CSS box and return a context that draws in CSS pixels. */
    function fit(canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = canvas.clientWidth, h = canvas.clientHeight;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { ctx, w, h, dpr };
    }

    /** Call draw(dt) every frame, but only while `el` is on screen. */
    function animate(el, draw) {
        if (!moving) return;
        let on = false, last = 0;
        const frame = (t) => {
            if (!on) return;
            draw(Math.min(t - last, 60) / 1000);
            last = t;
            requestAnimationFrame(frame);
        };
        new IntersectionObserver(([e]) => {
            if (e.isIntersecting === on) return;
            on = e.isIntersecting;
            if (on) requestAnimationFrame(t => { last = t; frame(t); });
        }).observe(el);
    }

    const redraws = [];
    const repaint = () => { readInk(); redraws.forEach(f => f()); };
    new MutationObserver(repaint).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', repaint);

    // ── 1. Hero traces ───────────────────────────────────────────────────────

    (function hero() {
        const section = document.querySelector('.hero');
        const canvas = section && section.querySelector('.hero-board');
        if (!canvas) return;
        const chip = section.querySelector('.cw');
        let view, still, traces = [], pulses = [], grown = moving ? 0 : 1, untilNext = 0;

        /** A trace is a list of points; `at(d)` finds the point d pixels along it. */
        function makeTrace(points, led) {
            const lengths = [0];
            for (let i = 1; i < points.length; i++) {
                lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
            }
            const total = lengths[lengths.length - 1];
            return {
                points, total, led, glow: 0, hot: 0,
                at(d) {
                    d = clamp(d, 0, total);
                    let i = 1;
                    while (i < lengths.length - 1 && lengths[i] < d) i++;
                    const k = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
                    const [a, b] = [points[i - 1], points[i]];
                    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
                },
            };
        }

        function route() {
            const { w, h } = view;
            traces = [];
            const shown = chip && chip.offsetParent;
            const box = section.getBoundingClientRect();
            const c = shown ? chip.getBoundingClientRect() : null;
            // On phones the chip is hidden, so the traces come in from beyond the right edge.
            const L = c ? c.left - box.left - 13 : w + 60, R = c ? c.right - box.left + 13 : w + 60;
            const T = c ? c.top - box.top : h * 0.3, B = c ? c.bottom - box.top : h * 0.7;
            const mid = (T + B) / 2, lanes = c ? 6 : 4, gap = 11, cut = 14;
            const topBand = 84, bottomBand = h - 26;

            // Left pins fan out up and down the gutter, then run left above and below the text.
            for (let i = 0; i < lanes; i++) {
                const lane = L - 14 - i * gap;
                const end = [0.62, 0.16, 0.44, 0.05, 0.3, -0.05][i] * (c ? L : w);
                for (const up of [true, false]) {
                    const pinY = c ? (up ? T + 14 + 4.5 + i * 22 : T + 14 + 4.5 + (Math.floor((B - T - 28) / 22) - 1 - i) * 22) : mid;
                    const y = up ? topBand + i * gap : bottomBand - i * gap;
                    const s = up ? -1 : 1, x = up ? end : end * 0.8 + 30;
                    traces.push(makeTrace([
                        [L, pinY], [lane + cut, pinY], [lane, pinY + s * cut],
                        [lane, y - s * cut], [lane - cut, y], [x, y],
                    ], x > 0));
                }
            }
            if (c) {
                // Right, top and bottom pins run off the board, with one 45° jog each.
                const rows = Math.floor((B - T - 28) / 22);
                for (let i = 0; i < rows; i += 2) {
                    const y = T + 18.5 + i * 22, jog = (y < mid ? -1 : 1) * (14 + Math.abs(i - rows / 2) * 3);
                    const x = R + 16 + Math.abs(i - rows / 2) * 3, stop = i % 6 === 2;
                    traces.push(makeTrace([[R, y], [x, y], [x + Math.abs(jog), y + jog], [stop ? x + Math.abs(jog) + 22 : w + 20, y + jog]], stop));
                }
                const cols = Math.floor((R - L - 26 - 28) / 22);
                for (let i = 1; i < cols; i += 2) {
                    const x = L + 13 + 18.5 + i * 22, up = i % 4 === 1, s = up ? -1 : 1;
                    const from = up ? T - 13 : B + 13, reach = 26 + (i % 5) * 9, stop = i % 3 === 0;
                    traces.push(makeTrace([[x, from], [x, from + s * reach], [x + 18, from + s * (reach + 18)],
                        [x + 18, stop ? from + s * (reach + 34) : (up ? -10 : h + 10)]], stop));
                }
            }
        }

        function stroke(ctx, trace, upTo) {
            ctx.beginPath();
            trace.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
            ctx.setLineDash(upTo < 1 ? [trace.total * upTo, trace.total] : []);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        function dot(ctx, x, y, r, color) {
            ctx.fillStyle = color;
            ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        }

        /** Traces and pads, which only change on resize or theme change. */
        function paintStill(ctx, upTo) {
            ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
            ctx.strokeStyle = ink.trace;
            traces.forEach(t => stroke(ctx, t, upTo));
            if (upTo < 1) return;
            traces.filter(t => t.led).forEach(t => {
                const [x, y] = t.points[t.points.length - 1];
                dot(ctx, x, y, 7, ink.pad);
                dot(ctx, x, y, 3, ink.mask);
            });
        }

        function layout() {
            view = fit(canvas);
            route();
            pulses = [];
            still = document.createElement('canvas');
            still.width = canvas.width; still.height = canvas.height;
            const ctx = still.getContext('2d');
            ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
            paintStill(ctx, 1);
            draw(0);
        }

        const send = (trace) => pulses.push({ trace, d: 0, speed: 230 + Math.random() * 170 });

        function draw(dt) {
            const { ctx, w, h } = view;
            ctx.clearRect(0, 0, w, h);
            if (grown < 1) {
                grown = Math.min(1, grown + dt / 1.4);
                paintStill(ctx, 1 - Math.pow(1 - grown, 3) || 0.001);
                return;
            }
            ctx.drawImage(still, 0, 0, w, h);
            if (!moving) return;

            untilNext -= dt;
            if (untilNext <= 0 && pulses.length < 14) {
                send(traces[Math.floor(Math.random() * traces.length)]);
                untilNext = 0.12 + Math.random() * 0.3;
            }
            ctx.lineWidth = 3; ctx.lineCap = 'round';
            pulses = pulses.filter(p => {
                p.d += p.speed * dt;
                const tail = 70;
                ctx.strokeStyle = ink.pad;
                for (let i = 0; i < 7; i++) {
                    const a = p.trace.at(p.d - i * tail / 7), b = p.trace.at(p.d - (i + 1) * tail / 7);
                    ctx.globalAlpha = 1 - i / 7;
                    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
                }
                ctx.globalAlpha = 1;
                if (p.d < p.trace.total) {
                    ctx.shadowColor = ink.pad; ctx.shadowBlur = 12;
                    dot(ctx, ...p.trace.at(p.d), 3, ink.silk);
                    ctx.shadowBlur = 0;
                } else if (!p.arrived) {
                    p.arrived = true;
                    p.trace.glow = 1;
                }
                return p.d - tail < p.trace.total;
            });
            traces.forEach(t => {
                t.hot = Math.max(0, t.hot - dt);
                if (!t.led || t.glow <= 0) return;
                t.glow = Math.max(0, t.glow - dt * 1.1);
                const [x, y] = t.points[t.points.length - 1];
                ctx.globalAlpha = t.glow;
                ctx.shadowColor = ink.led; ctx.shadowBlur = 20;
                dot(ctx, x, y, 6, ink.led);
                ctx.shadowBlur = 0; ctx.globalAlpha = 1;
            });
        }

        // Moving the pointer across a trace sends a signal down it.
        if (moving) section.addEventListener('pointermove', (e) => {
            const box = section.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
            for (const t of traces) {
                if (t.hot > 0 || pulses.length > 40) continue;
                for (let d = 0; d <= t.total; d += 12) {
                    const [px, py] = t.at(d);
                    if (Math.abs(px - x) < 9 && Math.abs(py - y) < 9) { t.hot = 0.8; send(t); break; }
                }
            }
        });

        redraws.push(layout);
        new ResizeObserver(layout).observe(section);
        animate(section, draw);
    })();

    // ── 2. Pick-and-place robot ──────────────────────────────────────────────

    (function robot() {
        const canvas = document.querySelector('.robot');
        if (!canvas) return;
        const W = 520, H = 440, BASE = { x: 285, y: 52 }, L1 = 195, L2 = 195;
        const FEED = { x: 452, y: 330 };
        const BOARD = { x: 40, y: 168, w: 290, h: 236 };
        // Where each part goes, in the order the robot places them.
        const PARTS = [
            { kind: 'chip', x: 185, y: 286, w: 84, h: 84 },
            { kind: 'soic', x: 87, y: 232, w: 50, h: 34 },
            { kind: 'can', x: 284, y: 224, w: 34, h: 34 },
            { kind: 'res', x: 86, y: 300, w: 30, h: 14 },
            { kind: 'res', x: 86, y: 328, w: 30, h: 14 },
            { kind: 'led', x: 288, y: 306, w: 18, h: 14 },
            { kind: 'led', x: 288, y: 338, w: 18, h: 14 },
        ];
        const WIRES = [
            [[112, 232], [132, 252], [143, 252]], [[101, 300], [143, 300]], [[101, 328], [130, 328], [143, 315]],
            [[227, 262], [246, 262], [267, 241]], [[227, 298], [271, 298], [279, 306]], [[227, 318], [250, 318], [270, 338], [279, 338]],
            [[165, 244], [165, 196], [150, 181], [60, 181]], [[205, 244], [205, 190], [310, 190]], [[170, 328], [170, 392]], [[186, 328], [186, 392]], [[202, 328], [202, 392]],
        ];
        let view, hand = { x: 330, y: 200 }, from = null, lift = 1, pointer = null;
        let placed = 0, holding = false, slide = 0, clock = 0, queue = [];

        function joints(p) {
            const dx = p.x - BASE.x, dy = p.y - BASE.y;
            const d = clamp(Math.hypot(dx, dy), 40, L1 + L2 - 1);
            const a = Math.atan2(dy, dx) - Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
            const elbow = { x: BASE.x + L1 * Math.cos(a), y: BASE.y + L1 * Math.sin(a) };
            const b = Math.atan2(dy, dx), tip = { x: BASE.x + d * Math.cos(b), y: BASE.y + d * Math.sin(b) };
            return { a, b: Math.atan2(tip.y - elbow.y, tip.x - elbow.x), elbow, tip };
        }

        const ease = (k) => k * k * (3 - 2 * k);
        // Each step is { time, run(progress 0..1), done() }.
        function moveTo(target) {
            let start;
            return {
                time: 0.75,
                run(k) {
                    // Swing the joints rather than sliding in a straight line: it looks like a real arm.
                    if (!start) { start = joints(hand); this.end = joints(target); }
                    const turn = (p, q) => p + Math.atan2(Math.sin(q - p), Math.cos(q - p)) * ease(k);
                    const a = turn(start.a, this.end.a), b = turn(start.b, this.end.b);
                    hand = { x: BASE.x + L1 * Math.cos(a) + L2 * Math.cos(b), y: BASE.y + L1 * Math.sin(a) + L2 * Math.sin(b) };
                },
            };
        }
        const press = (done) => ({ time: 0.34, run(k) { const was = lift; lift = Math.abs(1 - 2 * k); if (lift > was && !this.hit) { this.hit = true; done(); } }, done() { if (!this.hit) done(); lift = 1; } });
        const pause = (time) => ({ time, run() { } });

        function plan() {
            if (placed < PARTS.length) {
                const part = PARTS[placed];
                if (!holding) queue.push(moveTo(FEED), press(() => { holding = true; }));
                queue.push(moveTo(part), press(() => { holding = false; placed++; }));
            } else {
                queue.push(moveTo({ x: 455, y: 215 }), pause(3.2),
                    { time: 0.7, run(k) { slide = -ease(k) * 380; }, done() { placed = 0; } },
                    { time: 0.7, run(k) { slide = -(1 - ease(k)) * 380; }, done() { slide = 0; } });
            }
        }

        function step(dt) {
            clock += dt;
            if (pointer) {
                queue = []; from = null; lift = 1; slide = 0;
                const k = 1 - Math.pow(0.0008, dt);
                hand = { x: hand.x + (pointer.x - hand.x) * k, y: hand.y + (pointer.y - hand.y) * k };
                hand = joints(hand).tip;
                return;
            }
            if (!queue.length) { if (placed > PARTS.length) placed = 0; plan(); from = 0; }
            const job = queue[0];
            from = (from || 0) + dt;
            job.run(clamp(from / job.time, 0, 1));
            if (from >= job.time) { if (job.done) job.done(); queue.shift(); from = 0; }
        }

        function rect(ctx, x, y, w, h, r, fill) {
            ctx.fillStyle = fill;
            ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, r); ctx.fill();
        }

        function footprint(ctx, p, color) {
            if (p.kind === 'chip') for (let i = -30; i <= 30; i += 12) {
                rect(ctx, p.x + i, p.y - 45, 6, 12, 1, color); rect(ctx, p.x + i, p.y + 45, 6, 12, 1, color);
                rect(ctx, p.x - 45, p.y + i, 12, 6, 1, color); rect(ctx, p.x + 45, p.y + i, 12, 6, 1, color);
            } else if (p.kind === 'soic') for (let i = -18; i <= 18; i += 12) {
                rect(ctx, p.x + i, p.y - 20, 6, 10, 1, color); rect(ctx, p.x + i, p.y + 20, 6, 10, 1, color);
            } else {
                rect(ctx, p.x - p.w / 2, p.y, 9, p.h + 3, 1, color); rect(ctx, p.x + p.w / 2, p.y, 9, p.h + 3, 1, color);
            }
        }

        function body(ctx, p, x, y, lit) {
            if (p.kind === 'chip' || p.kind === 'soic') {
                rect(ctx, x, y, p.w, p.h, 3, ink.chip);
                ctx.fillStyle = '#5d6862';
                ctx.beginPath(); ctx.arc(x - p.w / 2 + 9, y - p.h / 2 + 9, 3, 0, TAU); ctx.fill();
            } else if (p.kind === 'can') {
                ctx.fillStyle = '#c9d0cc'; ctx.beginPath(); ctx.arc(x, y, 17, 0, TAU); ctx.fill();
                ctx.fillStyle = ink.chip; ctx.beginPath(); ctx.arc(x, y, 17, 0.6, 2.2); ctx.fill();
            } else if (p.kind === 'res') {
                rect(ctx, x, y, p.w, p.h, 1, '#d5dad7'); rect(ctx, x, y, p.w - 12, p.h, 0, ink.chip);
            } else {
                if (lit) { ctx.shadowColor = '#7ef0a6'; ctx.shadowBlur = 22; }
                rect(ctx, x, y, p.w, p.h, 2, lit ? '#7ef0a6' : '#e8ece9');
                ctx.shadowBlur = 0;
            }
        }

        function link(ctx, a, b, w1, w2) {
            const t = Math.atan2(b.y - a.y, b.x - a.x);
            ctx.beginPath();
            ctx.arc(a.x, a.y, w1, t + Math.PI / 2, t - Math.PI / 2);
            ctx.arc(b.x, b.y, w2, t - Math.PI / 2, t + Math.PI / 2);
            ctx.closePath(); ctx.fill();
        }

        function draw() {
            const { ctx, w, h } = view, k = w / W;
            ctx.clearRect(0, 0, w, h);
            ctx.save();
            ctx.scale(k, k);

            // the board being assembled
            const powered = placed >= PARTS.length;
            ctx.save();
            ctx.translate(slide, 0);
            ctx.fillStyle = ink.mask; ctx.strokeStyle = ink.pad; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.roundRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h, 10); ctx.fill(); ctx.stroke();
            ctx.lineWidth = 4; ctx.lineJoin = ctx.lineCap = 'round';
            WIRES.forEach((wire, i) => {
                ctx.beginPath(); wire.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
                ctx.strokeStyle = ink.trace; ctx.stroke();
                if (!powered) return;
                ctx.setLineDash([12, 34]); ctx.lineDashOffset = -clock * 70 - i * 9;
                ctx.strokeStyle = ink.pad; ctx.stroke(); ctx.setLineDash([]);
            });
            for (const [x, y] of [[56, 184], [314, 184], [56, 388], [314, 388]]) {
                ctx.fillStyle = ink.pad; ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fill();
                ctx.fillStyle = ink.pour; ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill();
            }
            PARTS.forEach((p, i) => {
                footprint(ctx, p, ink.pad);
                if (i < placed) body(ctx, p, p.x, p.y, powered && (!moving || Math.sin(clock * 7 + i * Math.PI) > -0.2));
            });
            ctx.restore();

            // the tape that feeds parts
            rect(ctx, FEED.x, FEED.y + 10, 62, 210, 4, ink.chip);
            for (let y = -84; y <= 100; y += 16) rect(ctx, FEED.x + 24, FEED.y + 10 + y, 5, 5, 2.5, ink.pour);
            for (let i = 0; i < 4; i++) {
                const next = PARTS[(placed + i + (holding ? 1 : 0)) % PARTS.length], y = FEED.y + (i - 0) * 44 - 0;
                if (y > FEED.y + 96) break;
                rect(ctx, FEED.x - 5, y, 38, 34, 2, '#34415a');
                ctx.save(); ctx.translate(FEED.x - 5, y); const s = Math.min(1, 28 / next.w); ctx.scale(s, s);
                body(ctx, next, 0, 0); ctx.restore();
            }

            // the arm, with a shadow that closes in as the tool goes down
            const j = joints(hand), drop = 6 + lift * 12;
            const part = PARTS[placed % PARTS.length];
            ctx.save(); ctx.translate(drop * 0.6, drop); ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
            link(ctx, BASE, j.elbow, 28, 20); link(ctx, j.elbow, j.tip, 20, 13); ctx.restore();
            if (holding) {
                rect(ctx, j.tip.x + drop * 0.5, j.tip.y + drop * 0.8, part.w, part.h, 3, 'rgba(0, 0, 0, 0.25)');
                body(ctx, part, j.tip.x, j.tip.y);
            }
            const paint = '#f58a45', shade = '#c9642a';
            rect(ctx, BASE.x, BASE.y, 92, 78, 10, '#34415a');
            ctx.fillStyle = shade; link(ctx, BASE, j.elbow, 28, 20);
            ctx.fillStyle = paint; link(ctx, j.elbow, j.tip, 20, 13);
            for (const [p, r] of [[BASE, 15], [j.elbow, 11]]) {
                ctx.fillStyle = ink.chip; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
                ctx.fillStyle = '#c9d0cc'; ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.42, 0, TAU); ctx.fill();
            }
            ctx.fillStyle = ink.chip; ctx.beginPath(); ctx.arc(j.tip.x, j.tip.y, 6 + (1 - lift) * 2, 0, TAU); ctx.fill();
            ctx.restore();
        }

        const setup = () => { view = fit(canvas); draw(); };
        if (!moving) placed = 4; // a still frame, half way through a board
        else {
            canvas.addEventListener('pointermove', (e) => {
                if (e.pointerType === 'touch') return;
                const box = canvas.getBoundingClientRect(), k = W / box.width;
                pointer = { x: (e.clientX - box.left) * k, y: (e.clientY - box.top) * k };
            });
            canvas.addEventListener('pointerleave', () => { pointer = null; });
        }
        redraws.push(draw);
        new ResizeObserver(setup).observe(canvas);
        animate(canvas, (dt) => { step(dt); draw(); });
    })();

    // ── 3. Timeline ──────────────────────────────────────────────────────────

    (function timeline() {
        const list = document.querySelector('.tl');
        if (!list) return;
        const items = [...list.querySelectorAll('.tl-item')];
        let queued = false;
        function update() {
            queued = false;
            const box = list.getBoundingClientRect(), line = window.innerHeight * 0.62;
            list.style.setProperty('--lit', moving ? clamp((line - box.top) / box.height, 0, 1).toFixed(4) : 1);
            items.forEach(i => i.classList.toggle('lit', !moving || i.getBoundingClientRect().top + 14 < line));
        }
        const ask = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
        if (moving) { window.addEventListener('scroll', ask, { passive: true }); window.addEventListener('resize', ask); }
        update();
    })();
})();
