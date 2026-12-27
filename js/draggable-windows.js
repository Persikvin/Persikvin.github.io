// Управление окнами (перетаскивание, кнопки, адаптивная раскладка) и цифры за курсором
(function () {
    'use strict';

    const desktopQuery = window.matchMedia('(min-width: 901px) and (min-height: 560px)');
    const states = new Map();
    let isDesktopLayout = false;
    let zCounter = 20;
    let dockEl = null;
    let resizeRaf = 0;

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function bringToFront(state) {
        zCounter += 1;
        state.el.style.zIndex = String(zCounter);
    }

    function updateControlLabels(state) {
        const el = state.el;
        const minBtn = el.querySelector('.control-btn[data-action="minimize"]');
        const maxBtn = el.querySelector('.control-btn[data-action="maximize"]');

        if (minBtn) {
            const label = state.minimized ? 'Развернуть окно' : 'Свернуть окно';
            minBtn.setAttribute('aria-label', label);
            minBtn.title = label;
            minBtn.setAttribute('aria-expanded', String(!state.minimized));
        }

        if (maxBtn) {
            const label = state.maximized ? 'Восстановить размер' : 'Развернуть окно';
            maxBtn.setAttribute('aria-label', label);
            maxBtn.title = label;
        }
    }

    function setBodyInert(state, inert) {
        const body = state.el.querySelector('.window-body');
        if (!body) return;
        try {
            body.inert = inert;
        } catch (error) {
            // ignore
        }
    }

    function placeDefault(state) {
        const el = state.el;
        if (!isDesktopLayout) return;

        el.style.transform = 'none';
        const width = el.offsetWidth;
        const height = el.offsetHeight;
        const gutter = window.innerWidth >= 1200 ? 50 : 32;
        const left = state.side === 'left' ? gutter : window.innerWidth - width - gutter;
        const top = Math.max(12, Math.round((window.innerHeight - height) / 2));

        el.style.left = Math.round(left) + 'px';
        el.style.top = top + 'px';
        state.placed = true;
    }

    function clampWindow(el, fitAll) {
        if (!isDesktopLayout) return;
        const state = states.get(el);
        if (!state) return;

        const width = el.offsetWidth;
        const height = el.offsetHeight;
        const left = parseFloat(el.style.left);
        const top = parseFloat(el.style.top);

        if (!Number.isFinite(left) || !Number.isFinite(top)) {
            placeDefault(state);
            return;
        }

        const margin = 8;
        const minLeft = fitAll ? margin : -(width - 120);
        const maxLeft = fitAll ? Math.max(margin, window.innerWidth - width - margin) : window.innerWidth - 120;
        const minTop = fitAll ? margin : 0;
        const maxTop = fitAll ? Math.max(margin, window.innerHeight - height - margin) : window.innerHeight - 36;

        el.style.left = Math.round(clamp(left, minLeft, maxLeft)) + 'px';
        el.style.top = Math.round(clamp(top, minTop, maxTop)) + 'px';
    }

    function centerMaximized(state) {
        const el = state.el;
        const left = Math.max(8, Math.round((window.innerWidth - el.offsetWidth) / 2));
        const top = Math.max(8, Math.round((window.innerHeight - el.offsetHeight) / 2));
        el.style.left = left + 'px';
        el.style.top = top + 'px';
    }

    function expandImmediately(state) {
        if (!state.minimized) return;
        state.minimized = false;
        const el = state.el;
        el.classList.add('no-transition');
        el.classList.remove('is-minimized');
        setBodyInert(state, false);
        void el.offsetHeight;
        el.classList.remove('no-transition');
        updateControlLabels(state);
    }

    function toggleMinimize(state) {
        if (state.closed) return;
        state.minimized = !state.minimized;
        state.el.classList.toggle('is-minimized', state.minimized);
        setBodyInert(state, state.minimized);
        updateControlLabels(state);

        if (isDesktopLayout) {
            window.setTimeout(function () {
                if (!isDesktopLayout || state.closed || state.maximized) return;
                clampWindow(state.el, true);
            }, 300);
        }
    }

    function toggleMaximize(state) {
        if (!isDesktopLayout || state.closed) return;
        const el = state.el;
        expandImmediately(state);

        if (!state.maximized) {
            state.savedLeft = el.style.left;
            state.savedTop = el.style.top;
            state.maximized = true;
            el.classList.add('is-maximized');
            centerMaximized(state);
        } else {
            state.maximized = false;
            el.classList.remove('is-maximized');
            if (state.savedLeft) el.style.left = state.savedLeft;
            if (state.savedTop) el.style.top = state.savedTop;
            clampWindow(el, true);
        }

        bringToFront(state);
        updateControlLabels(state);
    }

    function closeWindow(state) {
        if (state.closed) return;
        state.closed = true;
        state.el.classList.add('is-closed');
        updateDock();

        if (state.el.dataset.window === 'player' && window.PlayerAPI) {
            try {
                window.PlayerAPI.pause();
            } catch (error) {
                // ignore
            }
        }
    }

    function restoreWindow(state) {
        if (!state.closed) return;
        state.closed = false;
        state.el.classList.remove('is-closed');
        expandImmediately(state);

        if (isDesktopLayout) {
            if (state.maximized) {
                centerMaximized(state);
            } else if (!state.placed) {
                placeDefault(state);
            } else {
                clampWindow(state.el, true);
            }
        }

        bringToFront(state);
        updateDock();
        updateControlLabels(state);
    }

    function updateDock() {
        if (!dockEl) return;
        let hasClosed = false;
        states.forEach(function (state) {
            if (state.dockChip) state.dockChip.hidden = !state.closed;
            if (state.closed) hasClosed = true;
        });
        dockEl.hidden = !hasClosed;
    }

    function buildDock() {
        dockEl = document.getElementById('dock');
        if (!dockEl) return;
        states.forEach(function (state) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'dock-chip';
            chip.dataset.accent = state.accent;
            chip.hidden = true;

            const dot = document.createElement('span');
            dot.className = 'dock-dot';
            dot.setAttribute('aria-hidden', 'true');

            const label = document.createElement('span');
            label.textContent = state.title;

            chip.appendChild(dot);
            chip.appendChild(label);
            chip.addEventListener('click', function () {
                restoreWindow(state);
            });

            dockEl.appendChild(chip);
            state.dockChip = chip;
        });
    }

    function bindControls(state) {
        const controls = state.el.querySelector('.window-controls');
        if (controls) {
            controls.addEventListener('click', function (event) {
                const button = event.target.closest('.control-btn');
                if (!button) return;
                const action = button.dataset.action;
                if (action === 'minimize') {
                    toggleMinimize(state);
                } else if (action === 'maximize') {
                    toggleMaximize(state);
                } else if (action === 'close') {
                    closeWindow(state);
                }
            });
        }

        if (state.titleBar) {
            state.titleBar.addEventListener('dblclick', function (event) {
                if (event.target.closest('.control-btn')) return;
                if (state.suppressDblClick) {
                    state.suppressDblClick = false;
                    return;
                }
                if (state.minimized) return;
                toggleMaximize(state);
            });
        }
    }

    function attachDrag(state) {
        const el = state.el;
        const titleBar = state.titleBar;
        if (!titleBar) return;

        let drag = null;

        titleBar.addEventListener('pointerdown', function (event) {
            state.dragMoved = false;
            if (!isDesktopLayout || state.maximized) return;
            if (event.pointerType === 'mouse' && event.button !== 0) return;
            if (event.target.closest('.control-btn')) return;

            const rect = el.getBoundingClientRect();
            drag = {
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                left: rect.left,
                top: rect.top,
                width: rect.width,
                moved: false
            };

            try {
                titleBar.setPointerCapture(event.pointerId);
            } catch (error) {
                // ignore
            }
            bringToFront(state);
        });

        titleBar.addEventListener('pointermove', function (event) {
            if (!drag || event.pointerId !== drag.pointerId) return;
            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;

            if (!drag.moved) {
                if (Math.hypot(dx, dy) < 4) return;
                drag.moved = true;
                state.dragMoved = true;
                el.classList.add('is-dragging');
                document.body.classList.add('is-dragging-window');
                el.style.left = drag.left + 'px';
                el.style.top = drag.top + 'px';
                el.style.transform = 'none';
            }

            event.preventDefault();
            const minLeft = -(drag.width - 120);
            const maxLeft = window.innerWidth - 120;
            el.style.left = Math.round(clamp(drag.left + dx, minLeft, maxLeft)) + 'px';
            el.style.top = Math.round(clamp(drag.top + dy, 0, window.innerHeight - 36)) + 'px';
            state.placed = true;
        });

        function endDrag(event) {
            if (!drag || event.pointerId !== drag.pointerId) return;
            drag = null;

            try {
                titleBar.releasePointerCapture(event.pointerId);
            } catch (error) {
                // ignore
            }
            el.classList.remove('is-dragging');
            document.body.classList.remove('is-dragging-window');
        }

        titleBar.addEventListener('pointerup', endDrag);
        titleBar.addEventListener('pointercancel', endDrag);
        titleBar.addEventListener('lostpointercapture', function (event) {
            if (drag && drag.pointerId === event.pointerId) {
                drag = null;
                el.classList.remove('is-dragging');
                document.body.classList.remove('is-dragging-window');
            }
        });

        // Клик по свёрнутому окну разворачивает его (работает и на мобильных)
        titleBar.addEventListener('click', function (event) {
            if (event.target.closest('.control-btn')) return;
            if (state.dragMoved) {
                state.dragMoved = false;
                return;
            }
            if (state.minimized) {
                state.suppressDblClick = true;
                toggleMinimize(state);
            }
        });
    }

    function syncLayout() {
        const nowDesktop = desktopQuery.matches;

        if (nowDesktop) {
            const enteringDesktop = !isDesktopLayout;
            isDesktopLayout = true;

            if (enteringDesktop) {
                states.forEach(function (state) {
                    if (state.closed) return;
                    if (state.maximized) {
                        state.maximized = false;
                        state.el.classList.remove('is-maximized');
                    }
                    state.placed = false;
                    placeDefault(state);
                    updateControlLabels(state);
                });
            } else {
                states.forEach(function (state) {
                    if (state.closed) return;
                    if (state.maximized) {
                        centerMaximized(state);
                    } else if (state.placed) {
                        clampWindow(state.el, true);
                    } else {
                        placeDefault(state);
                    }
                });
            }
        } else {
            isDesktopLayout = false;
            states.forEach(function (state) {
                state.maximized = false;
                state.placed = false;
                state.el.classList.remove('is-maximized', 'is-dragging');
                state.el.style.left = '';
                state.el.style.top = '';
                state.el.style.transform = '';
                updateControlLabels(state);
            });
            document.body.classList.remove('is-dragging-window');
        }
    }

    function initWindows() {
        const windowEls = Array.prototype.slice.call(document.querySelectorAll('.window'));
        if (!windowEls.length) return;

        windowEls.forEach(function (el) {
            const state = {
                el: el,
                side: el.dataset.window === 'player' ? 'left' : 'right',
                accent: el.dataset.accent || 'red',
                title: el.getAttribute('aria-label') || 'Окно',
                titleBar: el.querySelector('.window-title'),
                minimized: false,
                maximized: false,
                closed: false,
                placed: false,
                savedLeft: '',
                savedTop: '',
                dockChip: null,
                suppressDblClick: false,
                dragMoved: false
            };

            states.set(el, state);
            bindControls(state);
            attachDrag(state);
            el.addEventListener('pointerdown', function () {
                bringToFront(state);
            }, true);
        });

        buildDock();
        syncLayout();
        updateDock();

        if (typeof desktopQuery.addEventListener === 'function') {
            desktopQuery.addEventListener('change', syncLayout);
        } else if (typeof desktopQuery.addListener === 'function') {
            desktopQuery.addListener(syncLayout);
        }

        window.addEventListener('resize', function () {
            if (resizeRaf) return;
            resizeRaf = window.requestAnimationFrame(function () {
                resizeRaf = 0;
                syncLayout();
            });
        }, { passive: true });
    }

    /* ---------- Цифры, осыпающиеся за курсором ---------- */

    // Цифры, осыпающиеся за курсором, притягиваются к чёрной дыре и закручиваются в неё
    function initCursorDigits() {
        if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        const colors = ['#0c6b3a', '#128347', '#0f9a55', '#0a5c33', '#17a860'];
        const MAX_ACTIVE = 70;
        const particles = [];
        let activeCount = 0;
        let rafId = 0;
        let lastFrame = 0;
        let lastSpawnTime = 0;
        let lastX = 0;
        let lastY = 0;
        let prevX = 0;
        let prevY = 0;
        let prevMoveTime = 0;

        function getHole() {
            if (window.MathBackground && typeof window.MathBackground.getHole === 'function') {
                return window.MathBackground.getHole();
            }
            return null;
        }

        function removeParticle(index) {
            const particle = particles[index];
            if (particle.el.parentNode) particle.el.remove();
            activeCount -= 1;
            particles[index] = particles[particles.length - 1];
            particles.pop();
        }

        function tick(now) {
            rafId = 0;
            let dt = (now - lastFrame) / 1000;
            lastFrame = now;
            if (!Number.isFinite(dt) || dt <= 0) dt = 1 / 60;
            dt = Math.min(dt, 0.05);

            const hole = getHole();
            const hx = hole ? hole.x : -99999;
            const hy = hole ? hole.y : -99999;
            const hr = hole ? hole.radius : 1;

            for (let i = particles.length - 1; i >= 0; i--) {
                const p = particles[i];
                p.age += dt;

                const dx = hx - p.x;
                const dy = hy - p.y;
                const dist = Math.hypot(dx, dy) || 1;

                // Долетевшая до горизонта цифра поглощается и «подкармливает» дыру
                if (dist < hr * 1.06) {
                    if (window.MathBackground && typeof window.MathBackground.pulse === 'function') {
                        window.MathBackground.pulse(0.55);
                    }
                    removeParticle(i);
                    continue;
                }

                if (p.age >= p.life) {
                    removeParticle(i);
                    continue;
                }

                // Тяготение к дыре + закручивание по спирали
                const nx = dx / dist;
                const ny = dy / dist;
                const pull = Math.min(115, 9000 / (dist * 0.35 + 60));
                const swirl = 0.78;
                p.vx += (nx - ny * swirl) * pull * dt;
                p.vy += (ny + nx * swirl) * pull * dt;

                const damp = Math.pow(0.991, dt * 60);
                p.vx *= damp;
                p.vy *= damp;
                p.x += p.vx * dt;
                p.y += p.vy * dt;

                const near = clamp(1 - (dist - hr) / (hr * 2.2), 0, 1);
                p.rot += (p.spin + (p.spin >= 0 ? 1 : -1) * near * 6) * dt;

                const lifeLeft = p.life - p.age;
                const fadeIn = clamp(p.age / 0.12, 0, 1);
                const fadeOut = clamp(lifeLeft / 0.55, 0, 1);
                const horizonFade = clamp((dist - hr * 1.05) / (hr * 0.9), 0, 1);
                const opacity = fadeIn * fadeOut * (0.35 + 0.65 * horizonFade) * p.alpha;
                const scale = (1 - near * 0.35) * (0.85 + 0.15 * fadeIn);

                p.el.style.opacity = opacity.toFixed(3);
                p.el.style.transform =
                    'translate3d(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px,0) ' +
                    'rotate(' + p.rot.toFixed(2) + 'rad) scale(' + scale.toFixed(2) + ')';
            }

            if (particles.length) {
                rafId = window.requestAnimationFrame(tick);
            }
        }

        function spawnDigit(x, y, vx, vy) {
            const el = document.createElement('span');
            el.className = 'digit';
            el.textContent = String(Math.floor(Math.random() * 10));
            el.setAttribute('aria-hidden', 'true');
            el.style.color = colors[Math.floor(Math.random() * colors.length)];
            el.style.fontSize = (11 + Math.random() * 7).toFixed(1) + 'px';

            const particle = {
                el: el,
                x: x + (Math.random() - 0.5) * 10,
                y: y + (Math.random() - 0.5) * 10,
                vx: clamp(vx * 0.1 + (Math.random() - 0.5) * 40, -180, 180),
                vy: clamp(vy * 0.1 + 16 + Math.random() * 34, -160, 200),
                age: 0,
                life: 1.8 + Math.random() * 0.6,
                alpha: 0.7 + Math.random() * 0.3,
                rot: (Math.random() - 0.5) * 0.4,
                spin: (Math.random() - 0.5) * 1.6
            };

            el.style.transform =
                'translate3d(' + particle.x.toFixed(1) + 'px,' + particle.y.toFixed(1) + 'px,0)';

            particles.push(particle);
            activeCount += 1;
            document.body.appendChild(el);

            if (!rafId) {
                lastFrame = performance.now();
                rafId = window.requestAnimationFrame(tick);
            }
        }

        window.addEventListener('pointermove', function (event) {
            if (event.pointerType !== 'mouse') return;
            if (document.body.classList.contains('is-dragging-window')) return;

            const now = performance.now();
            const moveDt = Math.max(0.008, (now - prevMoveTime) / 1000);
            const mx = clamp((event.clientX - prevX) / moveDt, -900, 900);
            const my = clamp((event.clientY - prevY) / moveDt, -900, 900);
            prevX = event.clientX;
            prevY = event.clientY;
            prevMoveTime = now;

            if (now - lastSpawnTime < 55) return;
            const dist = Math.hypot(event.clientX - lastX, event.clientY - lastY);
            if (dist < 6) return;
            lastSpawnTime = now;
            lastX = event.clientX;
            lastY = event.clientY;

            if (activeCount >= MAX_ACTIVE) return;
            spawnDigit(event.clientX, event.clientY, mx, my);
        }, { passive: true });
    }

    window.initWindows = initWindows;
    window.initCursorDigits = initCursorDigits;
})();
