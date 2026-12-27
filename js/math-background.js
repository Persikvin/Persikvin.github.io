// Математические формулы и чёрная дыра
(function () {
    'use strict';

    const canvas = document.getElementById('math-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const TAU = Math.PI * 2;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const FORMULAS = [
        'E = mc²',
        'F = G(m₁m₂)/r²',
        '∇·E = ρ/ε₀',
        '∇×B = μ₀J + μ₀ε₀∂E/∂t',
        'ψ = Ae^(i(kx-ωt))',
        '∫f(z)dz = 2πi∑Res',
        '∂²u/∂t² = c²∇²u',
        'H|ψ⟩ = E|ψ⟩',
        'ds² = -(1-2GM/rc²)dt² + ...',
        'R_{μν} - 1/2g_{μν}R = 8πGT_{μν}',
        'S = -∫d⁴x√(-g)(R/16πG + L_m)',
        '∇²φ = 4πGρ',
        'T_{μν} = (ρ+p)u_μu_ν + pg_{μν}',
        'a = (0, -GMr/|r|³)',
        'L = r × p',
        'S = k_B ln Ω'
    ];
    const FONT_STACK = '"Cascadia Mono", "Cascadia Code", Consolas, "Courier New", monospace';

    const hole = { x: 0, y: 0, radius: 40, mass: 880 };
    const pointer = { x: -9999, y: -9999, active: false };
    const pulses = [];
    let motes = [];

    let pointerEnergy = 0;
    let flareEnergy = 0;
    let animTime = 0;
    let lastPointerFlare = -10;
    let lastPulseAt = -10;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let started = false;
    let rafId = 0;
    let staticRaf = 0;
    let lastTime = 0;
    let resizePending = false;
    let particles = [];

    const gridCanvas = document.createElement('canvas');
    const gridCtx = gridCanvas.getContext('2d');

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function smoothstep(t) {
        const v = clamp(t, 0, 1);
        return v * v * (3 - 2 * v);
    }

    function computeHole() {
        hole.x = width / 2;
        hole.y = height / 2;
        hole.radius = clamp(Math.min(width, height) * 0.048, 24, 42);
        hole.mass = 880 * Math.pow(hole.radius / 42, 2);
    }

    /* ---------- Реакция на курсор и импульсы ---------- */

    function targetPointerEnergy() {
        if (!pointer.active) return 0;
        const dist = Math.hypot(pointer.x - hole.x, pointer.y - hole.y);
        return clamp(1 - dist / (hole.radius * 9), 0, 1);
    }

    function addPulse(amount) {
        const a = clamp(amount, 0, 1);
        if (a <= 0) return;
        flareEnergy = Math.min(1.4, flareEnergy + a * 0.35);
        pulses.push({
            age: 0,
            life: 0.9 + a * 0.4,
            strength: 0.45 + a * 0.55
        });
        if (pulses.length > 6) pulses.shift();
    }

    function pulse(amount) {
        const now = performance.now() / 1000;
        if (now - lastPulseAt < 0.09) {
            addPulse(amount * 0.35);
            return;
        }
        lastPulseAt = now;
        addPulse(amount);
    }

    function getHole() {
        return { x: hole.x, y: hole.y, radius: hole.radius };
    }

    /* ---------- Сетка ---------- */

    // Увлечение сетки вращением дыры: линии закручиваются только рядом с горизонтом
    function fieldPoint(x, y) {
        const dx = x - hole.x;
        const dy = y - hole.y;
        const d2 = dx * dx + dy * dy;
        const hr2 = hole.radius * hole.radius;
        const spin = (2.2 * hr2) / (d2 + hr2 * 0.75);
        const pull = 1 - (0.16 * hr2) / (d2 + hr2 * 0.9);
        const c = Math.cos(spin) * pull;
        const s = Math.sin(spin) * pull;
        return [hole.x + dx * c - dy * s, hole.y + dx * s + dy * c];
    }

    // Сетка статична, поэтому рисуем её один раз в offscreen-канвас
    function buildGrid() {
        if (!gridCtx) return;
        gridCanvas.width = Math.round(width * dpr);
        gridCanvas.height = Math.round(height * dpr);
        gridCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        gridCtx.clearRect(0, 0, width, height);
        gridCtx.lineWidth = 1;

        const spacing = 64;
        const step = 12;
        const xOffset = (width % spacing) / 2;
        const yOffset = (height % spacing) / 2;

        // Вертикальные линии
        for (let gx = xOffset, i = 0; gx <= width + spacing; gx += spacing, i++) {
            const major = i % 4 === 0;
            gridCtx.strokeStyle = major
                ? 'rgba(168, 190, 222, 0.15)'
                : 'rgba(168, 190, 222, 0.075)';
            gridCtx.beginPath();
            let first = true;
            for (let y = -step; y <= height + step; y += step) {
                const p = fieldPoint(gx, y);
                if (first) {
                    gridCtx.moveTo(p[0], p[1]);
                    first = false;
                } else {
                    gridCtx.lineTo(p[0], p[1]);
                }
            }
            gridCtx.stroke();
        }

        // Горизонтальные линии
        for (let gy = yOffset, j = 0; gy <= height + spacing; gy += spacing, j++) {
            const major = j % 4 === 0;
            gridCtx.strokeStyle = major
                ? 'rgba(168, 190, 222, 0.15)'
                : 'rgba(168, 190, 222, 0.075)';
            gridCtx.beginPath();
            let first = true;
            for (let x = -step; x <= width + step; x += step) {
                const p = fieldPoint(x, gy);
                if (first) {
                    gridCtx.moveTo(p[0], p[1]);
                    first = false;
                } else {
                    gridCtx.lineTo(p[0], p[1]);
                }
            }
            gridCtx.stroke();
        }

        // Крестики на пересечениях основных линий
        gridCtx.strokeStyle = 'rgba(190, 210, 240, 0.22)';
        for (let gx = xOffset, i = 0; gx <= width; gx += spacing, i++) {
            if (i % 4 !== 0) continue;
            for (let gy = yOffset, j = 0; gy <= height; gy += spacing, j++) {
                if (j % 4 !== 0) continue;
                const p = fieldPoint(gx, gy);
                gridCtx.beginPath();
                gridCtx.moveTo(p[0] - 2.5, p[1]);
                gridCtx.lineTo(p[0] + 2.5, p[1]);
                gridCtx.moveTo(p[0], p[1] - 2.5);
                gridCtx.lineTo(p[0], p[1] + 2.5);
                gridCtx.stroke();
            }
        }

        // Сетка растворяется у горизонта и к краям экрана
        const maxR = Math.hypot(
            Math.max(hole.x, width - hole.x),
            Math.max(hole.y, height - hole.y)
        ) || 1;
        const clearStop = clamp((hole.radius * 1.7) / maxR, 0, 0.5);
        const fullStop = clamp((hole.radius * 6.2) / maxR, clearStop + 0.01, 0.75);
        const mask = gridCtx.createRadialGradient(hole.x, hole.y, 0, hole.x, hole.y, maxR);
        mask.addColorStop(0, 'rgba(0, 0, 0, 0)');
        mask.addColorStop(clearStop, 'rgba(0, 0, 0, 0)');
        mask.addColorStop(fullStop, 'rgba(0, 0, 0, 1)');
        mask.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
        gridCtx.globalCompositeOperation = 'destination-in';
        gridCtx.fillStyle = mask;
        gridCtx.fillRect(0, 0, width, height);
        gridCtx.globalCompositeOperation = 'source-over';
    }

    /* ---------- Формулы-частицы ---------- */

    class FormulaParticle {
        constructor(randomAge) {
            this.reset(randomAge);
        }

        reset(randomAge) {
            const minDist = hole.radius * 3.2;
            let guard = 0;
            do {
                this.x = Math.random() * width;
                this.y = Math.random() * height;
                guard++;
            } while (Math.hypot(this.x - hole.x, this.y - hole.y) < minDist && guard < 40);

            this.formula = FORMULAS[Math.floor(Math.random() * FORMULAS.length)];
            this.size = 10 + Math.random() * 4.5;
            this.vx = (Math.random() - 0.5) * 1;
            this.vy = (Math.random() - 0.5) * 1;
            this.maxLife = 5 + Math.random() * 5;
            this.age = randomAge ? Math.random() * this.maxLife * 0.65 : 0;
            this.baseAlpha = 0.22 + Math.random() * 0.22;
        }

        update(dt) {
            const step = dt * 60;
            this.age += dt;

            const dx = hole.x - this.x;
            const dy = hole.y - this.y;
            const dist = Math.hypot(dx, dy) || 1;

            if (dist < hole.radius * 1.05) {
                this.reset(false);
                return;
            }

            // Гравитация дыры + закручивание
            const nx = dx / dist;
            const ny = dy / dist;
            const swirl = 0.42;
            const pull = ((hole.mass / (dist * dist)) * 0.08) * step;
            this.vx += (nx - ny * swirl) * pull;
            this.vy += (ny + nx * swirl) * pull;

            // Курсор притягивает и подкручивает формулы рядом с собой
            if (pointer.active) {
                const pdx = pointer.x - this.x;
                const pdy = pointer.y - this.y;
                const pdist = Math.hypot(pdx, pdy) || 1;
                const reach = 230;
                if (pdist < reach) {
                    const strength = 1 - pdist / reach;
                    const pnx = pdx / pdist;
                    const pny = pdy / pdist;
                    const pSwirl = 0.85;
                    const pPull = 0.022 * strength * step;
                    this.vx += (pnx - pny * pSwirl) * pPull;
                    this.vy += (pny + pnx * pSwirl) * pPull;
                }
            }

            const speed = Math.hypot(this.vx, this.vy);
            if (speed > 3.4) {
                this.vx = (this.vx / speed) * 3.4;
                this.vy = (this.vy / speed) * 3.4;
            }

            const damping = Math.pow(0.998, step);
            this.vx *= damping;
            this.vy *= damping;
            this.x += this.vx * step;
            this.y += this.vy * step;

            if (
                this.age >= this.maxLife ||
                this.x < -90 ||
                this.x > width + 90 ||
                this.y < -50 ||
                this.y > height + 50
            ) {
                this.reset(false);
            }
        }

        getAlpha() {
            const fadeIn = smoothstep(this.age / 1.1);
            const fadeOut = smoothstep((this.maxLife - this.age) / 1.6);
            const dist = Math.hypot(this.x - hole.x, this.y - hole.y);
            const nearHorizon = clamp((dist - hole.radius * 1.05) / (hole.radius * 1.2), 0, 1);
            return this.baseAlpha * fadeIn * fadeOut * (0.3 + 0.7 * nearHorizon);
        }

        draw() {
            const alpha = this.getAlpha();
            if (alpha <= 0.004) return;
            ctx.font = `600 ${this.size.toFixed(1)}px ${FONT_STACK}`;
            ctx.fillStyle = `rgba(220, 230, 245, ${alpha.toFixed(3)})`;
            ctx.fillText(this.formula, this.x, this.y);
        }
    }

    function spawnParticles() {
        const count = clamp(Math.round((width * height) / 80000), 10, 22);
        particles = [];
        for (let i = 0; i < count; i++) {
            particles.push(new FormulaParticle(true));
        }
    }

    /* ---------- Искры, падающие на дыру ---------- */

    function spawnMotes() {
        const count = clamp(Math.round((width * height) / 95000), 9, 16);
        motes = [];
        for (let i = 0; i < count; i++) {
            motes.push({
                angle: Math.random() * TAU,
                radius: hole.radius * (1.45 + Math.random() * 3.1),
                speed: 0.45 + Math.random() * 0.6,
                size: 0.9 + Math.random() * 0.8,
                alpha: 0.25 + Math.random() * 0.35
            });
        }
    }

    function updateMotes(dt, live) {
        const R = hole.radius;
        for (const mote of motes) {
            const ratio = R / Math.max(R, mote.radius);
            const speedFactor = Math.pow(ratio, 1.25);
            mote.angle += dt * mote.speed * (0.5 + 2.8 * speedFactor) * (1 + 0.5 * live);
            mote.radius -= dt * (8 + 34 * speedFactor) * (1 + 0.6 * live);
            if (mote.radius < R * 1.1) {
                mote.radius = R * (3.0 + Math.random() * 1.8);
                mote.angle = Math.random() * TAU;
                mote.alpha = 0.25 + Math.random() * 0.35;
            }
        }
    }

    /* ---------- Чёрная дыра ---------- */

    function drawBlackHole(time) {
        const R = hole.radius;
        const cx = hole.x;
        const cy = hole.y;
        const live = Math.min(1, pointerEnergy + flareEnergy);
        const breathe = 1 + 0.011 * Math.sin(time * 1.7) + 0.016 * live;
        const Rv = R * breathe;
        const tilt = -0.15 + 0.02 * Math.sin(time * 0.6);

        // Орбитальная шкала
        const orbitR = R * 2.35;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(animTime * 0.045);
        ctx.lineWidth = 1;
        for (let i = 0; i < 72; i += 2) {
            const angle = (i / 72) * TAU;
            const major = i % 6 === 0;
            const inner = orbitR - (major ? 4.5 : 1.8);
            ctx.strokeStyle = major
                ? `rgba(198, 214, 238, ${(0.24 + 0.2 * live).toFixed(3)})`
                : `rgba(198, 214, 238, ${(0.11 + 0.1 * live).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
            ctx.lineTo(Math.cos(angle) * orbitR, Math.sin(angle) * orbitR);
            ctx.stroke();
        }
        ctx.restore();

        // Аккреционный диск
        const diskRX = Rv * 3.15;
        const diskRY = Rv * 0.56;
        const layers = [
            { scale: 1.0, alpha: 0.16, width: 1 },
            { scale: 0.87, alpha: 0.28, width: 1 },
            { scale: 0.73, alpha: 0.44, width: 1.1 }
        ];
        const boost = 1 + 0.16 * Math.sin(time * 0.9) + 0.75 * live;

        function drawDiskHalf(start, end, mul) {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(tilt);

            for (const layer of layers) {
                ctx.strokeStyle = `rgba(255, 208, 160, ${clamp(layer.alpha * mul * boost, 0, 1).toFixed(3)})`;
                ctx.lineWidth = layer.width;
                ctx.beginPath();
                ctx.ellipse(0, 0, diskRX * layer.scale, diskRY * layer.scale, 0, start, end);
                ctx.stroke();
            }

            // Бегущие по диску сгустки вещества
            for (let k = 0; k < 2; k++) {
                const base = (((animTime * (0.55 + k * 0.28) + k * 2.4) % TAU) + TAU) % TAU;
                const len = 0.7 + k * 0.38;
                const parts = base + len <= TAU
                    ? [[base, base + len]]
                    : [[base, TAU], [0, base + len - TAU]];
                const layer = layers[k === 0 ? 2 : 1];
                const rx = diskRX * layer.scale;
                const ry = diskRY * layer.scale;
                const alpha = clamp((0.5 + k * 0.16) * mul * (1 + 0.7 * live), 0, 0.95);
                for (const part of parts) {
                    const a0 = Math.max(part[0], start);
                    const a1 = Math.min(part[1], end);
                    if (a1 <= a0) continue;
                    ctx.strokeStyle = `rgba(255, 240, 214, ${alpha.toFixed(3)})`;
                    ctx.lineWidth = 1.3;
                    ctx.beginPath();
                    ctx.ellipse(0, 0, rx, ry, 0, a0, a1);
                    ctx.stroke();
                }
            }

            ctx.restore();
        }

        // Задняя половина диска уходит за горизонт
        drawDiskHalf(Math.PI, TAU, 0.45);

        // Искры, затягиваемые в дыру
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        for (const mote of motes) {
            const fade = clamp((mote.radius - R * 1.08) / (R * 0.75), 0, 1);
            if (fade <= 0) continue;
            const mx = Math.cos(mote.angle) * mote.radius;
            const my = Math.sin(mote.angle) * mote.radius * 0.34;
            const alpha = clamp(mote.alpha * fade * (1 + 0.5 * live), 0, 1);
            ctx.fillStyle = `rgba(255, 232, 200, ${alpha.toFixed(3)})`;
            ctx.fillRect(mx - mote.size / 2, my - mote.size / 2, mote.size, mote.size);
        }
        ctx.restore();

        // Горизонт событий
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(cx, cy, Rv, 0, TAU);
        ctx.fill();

        // Передняя половина диска
        drawDiskHalf(0.04, Math.PI - 0.04, 1);

        // Линзированная дуга над горизонтом
        const arcPulse = 1 + 0.12 * Math.sin(time * 1.8) + 0.45 * live;
        const arcs = [
            { r: Rv * 1.16, from: Math.PI * 1.13, to: Math.PI * 1.87, alpha: 0.26, width: 1 },
            { r: Rv * 1.09, from: Math.PI * 1.1, to: Math.PI * 1.9, alpha: 0.82, width: 1.5 }
        ];
        ctx.lineCap = 'round';
        for (const arc of arcs) {
            ctx.strokeStyle = `rgba(255, 228, 190, ${clamp(arc.alpha * arcPulse, 0, 1).toFixed(3)})`;
            ctx.lineWidth = arc.width;
            ctx.beginPath();
            ctx.arc(cx, cy, arc.r, arc.from, arc.to);
            ctx.stroke();
        }

        // Дыра подсвечивает сторону, с которой к ней подошёл курсор
        if (pointer.active && pointerEnergy > 0.03) {
            const pa = Math.atan2(pointer.y - cy, pointer.x - cx);
            ctx.strokeStyle = `rgba(255, 238, 210, ${(0.65 * pointerEnergy).toFixed(3)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(cx, cy, Rv * 1.1, pa - 0.45, pa + 0.45);
            ctx.stroke();
        }

        // Слабое нижнее эхо-кольцо
        ctx.lineCap = 'butt';
        ctx.strokeStyle = `rgba(255, 214, 170, ${(0.2 + 0.05 * Math.sin(time * 1.3) + 0.15 * live).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, Rv * 1.06, Math.PI * 0.18, Math.PI * 0.82);
        ctx.stroke();

        // Волны от «кормления» дыры (поглощённые цифры, клик рядом)
        if (pulses.length) {
            ctx.save();
            const ext = Rv * 8;
            ctx.beginPath();
            ctx.rect(cx - ext, cy - ext, ext * 2, ext * 2);
            ctx.arc(cx, cy, Rv * 1.02, 0, TAU, true);
            ctx.clip('evenodd');
            for (const p of pulses) {
                const t = clamp(p.age / p.life, 0, 1);
                const e = 1 - Math.pow(1 - t, 2);
                const rr = Rv * (1.45 + e * 2.6);
                ctx.save();
                ctx.translate(cx, cy);
                ctx.rotate(tilt);
                ctx.strokeStyle = `rgba(255, 222, 180, ${((1 - t) * p.strength * 0.55).toFixed(3)})`;
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.ellipse(0, 0, rr, rr * 0.4, 0, 0, TAU);
                ctx.stroke();
                ctx.restore();
            }
            ctx.restore();
        }
    }

    function drawScene(time, dt, animate) {
        ctx.clearRect(0, 0, width, height);
        if (gridCanvas.width && gridCanvas.height) {
            ctx.drawImage(gridCanvas, 0, 0, width, height);
        }

        ctx.save();
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';

        if (animate) {
            for (const particle of particles) {
                particle.update(dt);
                particle.draw();
            }
        } else {
            for (const particle of particles) {
                particle.draw();
            }
        }
        ctx.restore();

        drawBlackHole(time);
    }

    function resizeCanvas() {
        width = window.innerWidth;
        height = window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        computeHole();
        buildGrid();
    }

    function handleResize() {
        if (resizePending) return;
        resizePending = true;
        window.requestAnimationFrame(function () {
            resizePending = false;
            if (!started) return;
            resizeCanvas();
            spawnParticles();
            spawnMotes();
            if (reducedMotion.matches) {
                pointerEnergy = targetPointerEnergy();
                drawScene(0, 0, false);
            }
        });
    }

    function frame(now) {
        if (!started || reducedMotion.matches) return;
        rafId = window.requestAnimationFrame(frame);
        let dt = (now - lastTime) / 1000;
        lastTime = now;
        if (!Number.isFinite(dt) || dt <= 0) dt = 1 / 60;
        dt = Math.min(dt, 0.05);

        pointerEnergy += (targetPointerEnergy() - pointerEnergy) * Math.min(1, dt * 5);
        flareEnergy *= Math.exp(-dt * 1.9);
        if (flareEnergy < 0.002) flareEnergy = 0;

        for (let i = pulses.length - 1; i >= 0; i--) {
            pulses[i].age += dt;
            if (pulses[i].age >= pulses[i].life) pulses.splice(i, 1);
        }

        const live = Math.min(1, pointerEnergy + flareEnergy);
        animTime += dt * (1 + 1.8 * live);
        updateMotes(dt, live);

        drawScene(now / 1000, dt, true);
    }

    function requestStaticDraw() {
        if (staticRaf || !started) return;
        staticRaf = window.requestAnimationFrame(function () {
            staticRaf = 0;
            if (!started || !reducedMotion.matches) return;
            pointerEnergy = targetPointerEnergy();
            flareEnergy = 0;
            pulses.length = 0;
            drawScene(0, 0, false);
        });
    }

    function handlePointerMove(event) {
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
            pointer.active = true;
        } else {
            pointer.active = event.buttons > 0 || event.pressure > 0;
        }

        if (!reducedMotion.matches) {
            const now = performance.now() / 1000;
            const dist = Math.hypot(pointer.x - hole.x, pointer.y - hole.y);
            if (dist < hole.radius * 1.6 && now - lastPointerFlare > 0.85) {
                lastPointerFlare = now;
                addPulse(0.4);
            }
        }
    }

    function handlePointerDown(event) {
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.active = true;
        if (!reducedMotion.matches) {
            const dist = Math.hypot(pointer.x - hole.x, pointer.y - hole.y);
            if (dist < hole.radius * 4.5) addPulse(0.5);
        }
    }

    function handlePointerUp(event) {
        if (event.pointerType !== 'mouse') {
            pointer.active = false;
        }
    }

    function handlePointerLeave() {
        pointer.active = false;
    }

    function handleMotionChange() {
        window.cancelAnimationFrame(rafId);
        if (reducedMotion.matches) {
            pointerEnergy = targetPointerEnergy();
            flareEnergy = 0;
            pulses.length = 0;
            requestStaticDraw();
        } else {
            lastTime = performance.now();
            rafId = window.requestAnimationFrame(frame);
        }
    }

    function start() {
        if (started) return;
        started = true;
        resizeCanvas();
        spawnParticles();
        spawnMotes();

        window.addEventListener('pointermove', handlePointerMove, { passive: true });
        window.addEventListener('pointerdown', handlePointerDown, { passive: true });
        window.addEventListener('pointerup', handlePointerUp, { passive: true });
        window.addEventListener('pointercancel', handlePointerUp, { passive: true });
        window.addEventListener('pointerout', function (event) {
            if (!event.relatedTarget) handlePointerLeave();
        }, { passive: true });
        window.addEventListener('blur', handlePointerLeave);
        window.addEventListener('resize', handleResize, { passive: true });
        if (typeof reducedMotion.addEventListener === 'function') {
            reducedMotion.addEventListener('change', handleMotionChange);
        }

        if (reducedMotion.matches) {
            drawScene(0, 0, false);
        } else {
            lastTime = performance.now();
            rafId = window.requestAnimationFrame(frame);
        }
    }

    window.MathBackground = {
        start: start,
        getHole: getHole,
        pulse: pulse
    };
})();
