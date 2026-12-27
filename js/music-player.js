// Музыкальный плеер
(function () {
    'use strict';

    const TRACKS = [
        {
            title: 'Space Ashole',
            artist: 'Space Station 13',
            src: 'audio/Space_Asshole.mp3'
        },
        {
            title: 'Где моя нога',
            artist: 'Серёга Пират',
            src: 'audio/gde_my_leg.mp3'
        },
        {
            title: 'Space Song',
            artist: 'Beach House',
            src: 'audio/Beach House - Space Song.mp3'
        },
        {
            title: 'breakcore',
            artist: 'Неизвестно',
            src: 'audio/breakcore.mp3',
            effect: true
        }
    ];
    const EFFECT_TRACK = 'breakcore';
    const VOLUME_KEY = 'persikvin.player.volume';
    const DEFAULT_VOLUME = 0.7;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function formatTime(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
        const total = Math.floor(seconds);
        const minutes = Math.floor(total / 60);
        const secs = total % 60;
        return minutes + ':' + String(secs).padStart(2, '0');
    }

    function initPlayer() {
        const root = document.getElementById('music-player');
        if (!root) return;

        const playPauseBtn = document.getElementById('play-pause-btn');
        const prevBtn = document.getElementById('prev-btn');
        const nextBtn = document.getElementById('next-btn');
        const progressBar = document.getElementById('progress-bar');
        const progressContainer = document.getElementById('progress-container');
        const currentTimeEl = document.getElementById('current-time');
        const durationEl = document.getElementById('duration');
        const currentTrackEl = document.getElementById('current-track');
        const currentArtistEl = document.getElementById('current-artist');
        const volumeSlider = document.getElementById('volume-slider');
        const volumeLevel = document.getElementById('volume-level');
        const muteBtn = document.getElementById('mute-btn');
        const playlistEl = document.getElementById('playlist');
        if (!playPauseBtn || !progressContainer || !playlistEl) return;

        const audio = new Audio();
        audio.preload = 'metadata';

        let trackIndex = 0;
        let isSeeking = false;
        let playlistButtons = [];

        function safeStorageGet(key) {
            try {
                return window.localStorage.getItem(key);
            } catch (error) {
                return null;
            }
        }

        function safeStorageSet(key, value) {
            try {
                window.localStorage.setItem(key, value);
            } catch (error) {
                // localStorage может быть недоступен (приватный режим и т.п.)
            }
        }

        /* ---------- Плейлист ---------- */

        function renderPlaylist() {
            playlistEl.textContent = '';
            playlistButtons = TRACKS.map(function (track, index) {
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'playlist-item';
                item.dataset.index = String(index);

                const num = document.createElement('span');
                num.className = 'playlist-index';
                num.textContent = String(index + 1).padStart(2, '0');

                const info = document.createElement('span');
                info.className = 'playlist-info';

                const title = document.createElement('span');
                title.className = 'playlist-title';
                title.textContent = track.title;

                const artist = document.createElement('span');
                artist.className = 'playlist-artist';
                artist.textContent = track.artist;

                info.appendChild(title);
                info.appendChild(artist);

                const eq = document.createElement('span');
                eq.className = 'playlist-eq';
                eq.setAttribute('aria-hidden', 'true');
                eq.innerHTML = '<i></i><i></i><i></i>';

                item.appendChild(num);
                item.appendChild(info);
                item.appendChild(eq);

                item.addEventListener('click', function () {
                    if (trackIndex === index) {
                        togglePlay();
                    } else {
                        selectTrack(index, true);
                    }
                });

                playlistEl.appendChild(item);
                return item;
            });
        }

        function updatePlaylistState() {
            playlistButtons.forEach(function (button, index) {
                const active = index === trackIndex;
                button.classList.toggle('active', active);
                if (active) {
                    button.setAttribute('aria-current', 'true');
                } else {
                    button.removeAttribute('aria-current');
                }
            });
        }

        /* ---------- Состояние плеера ---------- */

        function setPlayingUI(playing) {
            root.classList.toggle('is-playing', playing);
            const label = playing ? 'Пауза' : 'Воспроизвести';
            playPauseBtn.setAttribute('aria-label', label);
            playPauseBtn.title = label;
            if ('mediaSession' in navigator) {
                try {
                    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
                } catch (error) {
                    // ignore
                }
            }
        }

        function renderProgress(forcedRatio) {
            const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
            const current = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
            const ratio = forcedRatio !== undefined
                ? clamp(forcedRatio, 0, 1)
                : (duration > 0 ? clamp(current / duration, 0, 1) : 0);
            const time = forcedRatio !== undefined ? ratio * duration : current;

            progressBar.style.width = (ratio * 100).toFixed(2) + '%';
            currentTimeEl.textContent = formatTime(time);
            progressContainer.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
            progressContainer.setAttribute(
                'aria-valuetext',
                formatTime(time) + ' из ' + formatTime(duration)
            );
        }

        function handleDurationChange() {
            durationEl.textContent = formatTime(audio.duration);
            if (!isSeeking) renderProgress();
        }

        function seekFromRatio(ratio) {
            const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
            if (duration <= 0) return;
            const safeRatio = clamp(ratio, 0, 1);
            try {
                audio.currentTime = safeRatio * duration;
            } catch (error) {
                // ignore
            }
            renderProgress(safeRatio);
        }

        function playAudio() {
            const promise = audio.play();
            if (promise && typeof promise.then === 'function') {
                promise.catch(function (error) {
                    if (error && error.name === 'AbortError') return;
                    root.classList.add('has-error');
                    currentArtistEl.textContent = 'Не удалось воспроизвести трек';
                    setPlayingUI(false);
                });
            }
        }

        function pauseAudio() {
            audio.pause();
        }

        function togglePlay() {
            if (audio.paused) {
                playAudio();
            } else {
                pauseAudio();
            }
        }

        function selectTrack(index, autoplay) {
            const nextIndex = ((index % TRACKS.length) + TRACKS.length) % TRACKS.length;
            trackIndex = nextIndex;
            const track = TRACKS[trackIndex];

            root.classList.remove('has-error');
            currentTrackEl.textContent = track.title;
            currentArtistEl.textContent = track.artist;

            isSeeking = false;
            progressContainer.classList.remove('is-scrubbing');

            audio.src = track.src;
            audio.load();

            durationEl.textContent = '0:00';
            renderProgress(0);
            updatePlaylistState();
            updateEffects(track);
            updateMediaSession(track);

            if (autoplay) playAudio();
        }

        function prevTrack() {
            if (audio.currentTime > 3 && Number.isFinite(audio.duration) && audio.duration > 3) {
                audio.currentTime = 0;
                renderProgress();
                return;
            }
            const wasPlaying = !audio.paused && !audio.ended;
            selectTrack(trackIndex - 1, wasPlaying);
        }

        function nextTrack() {
            const wasPlaying = !audio.paused && !audio.ended;
            selectTrack(trackIndex + 1, wasPlaying);
        }

        /* ---------- Управление слайдерами (мышь, тач, клавиатура) ---------- */

        function ratioFromPointer(event, element) {
            const rect = element.getBoundingClientRect();
            if (!rect.width) return 0;
            return clamp((event.clientX - rect.left) / rect.width, 0, 1);
        }

        function bindSlider(element, handlers) {
            element.addEventListener('pointerdown', function (event) {
                if (event.pointerType === 'mouse' && event.button !== 0) return;
                event.preventDefault();
                try {
                    element.setPointerCapture(event.pointerId);
                } catch (error) {
                    // ignore
                }
                element.classList.add('is-scrubbing');
                handlers.start(ratioFromPointer(event, element));
            });

            element.addEventListener('pointermove', function (event) {
                if (!element.classList.contains('is-scrubbing')) return;
                handlers.move(ratioFromPointer(event, element));
            });

            function end(event) {
                if (!element.classList.contains('is-scrubbing')) return;
                element.classList.remove('is-scrubbing');
                try {
                    element.releasePointerCapture(event.pointerId);
                } catch (error) {
                    // ignore
                }
                handlers.end();
            }

            element.addEventListener('pointerup', end);
            element.addEventListener('pointercancel', end);
            element.addEventListener('lostpointercapture', function () {
                if (element.classList.contains('is-scrubbing')) {
                    element.classList.remove('is-scrubbing');
                    handlers.end();
                }
            });
        }

        bindSlider(progressContainer, {
            start: function (ratio) {
                isSeeking = true;
                seekFromRatio(ratio);
            },
            move: function (ratio) {
                seekFromRatio(ratio);
            },
            end: function () {
                isSeeking = false;
                renderProgress();
            }
        });

        progressContainer.addEventListener('keydown', function (event) {
            const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
            if (duration <= 0) return;
            let handled = true;
            switch (event.key) {
                case 'ArrowRight':
                case 'ArrowUp':
                    audio.currentTime = Math.min(duration, audio.currentTime + 5);
                    break;
                case 'ArrowLeft':
                case 'ArrowDown':
                    audio.currentTime = Math.max(0, audio.currentTime - 5);
                    break;
                case 'Home':
                    audio.currentTime = 0;
                    break;
                case 'End':
                    audio.currentTime = Math.max(0, duration - 0.01);
                    break;
                default:
                    handled = false;
            }
            if (handled) {
                event.preventDefault();
                renderProgress();
            }
        });

        /* ---------- Громкость ---------- */

        let lastVolume = DEFAULT_VOLUME;

        function loadVolume() {
            const saved = safeStorageGet(VOLUME_KEY);
            if (saved !== null) {
                const parsed = parseFloat(saved);
                if (Number.isFinite(parsed)) return clamp(parsed, 0, 1);
            }
            return DEFAULT_VOLUME;
        }

        function updateVolumeUI() {
            const effective = audio.muted ? 0 : audio.volume;
            const percent = Math.round(effective * 100);
            volumeLevel.style.width = (effective * 100).toFixed(1) + '%';
            volumeSlider.setAttribute('aria-valuenow', String(percent));
            volumeSlider.setAttribute('aria-valuetext', percent + '%');

            const muted = audio.muted || audio.volume === 0;
            root.classList.toggle('is-muted', muted);
            muteBtn.setAttribute('aria-pressed', String(muted));
            const label = muted ? 'Включить звук' : 'Выключить звук';
            muteBtn.setAttribute('aria-label', label);
            muteBtn.title = label;
        }

        function setVolume(value, persist) {
            const next = clamp(value, 0, 1);
            audio.volume = next;
            if (next > 0) {
                audio.muted = false;
                lastVolume = next;
            }
            if (persist) safeStorageSet(VOLUME_KEY, String(next));
            updateVolumeUI();
        }

        function toggleMute() {
            if (audio.muted || audio.volume === 0) {
                audio.muted = false;
                if (audio.volume === 0) {
                    audio.volume = lastVolume > 0 ? lastVolume : DEFAULT_VOLUME;
                }
            } else {
                lastVolume = audio.volume;
                audio.muted = true;
            }
            updateVolumeUI();
        }

        bindSlider(volumeSlider, {
            start: function (ratio) {
                setVolume(ratio, false);
            },
            move: function (ratio) {
                setVolume(ratio, false);
            },
            end: function () {
                safeStorageSet(VOLUME_KEY, String(audio.volume));
            }
        });

        volumeSlider.addEventListener('keydown', function (event) {
            let next = null;
            switch (event.key) {
                case 'ArrowRight':
                case 'ArrowUp':
                    next = audio.volume + 0.05;
                    break;
                case 'ArrowLeft':
                case 'ArrowDown':
                    next = audio.volume - 0.05;
                    break;
                case 'Home':
                    next = 0;
                    break;
                case 'End':
                    next = 1;
                    break;
                default:
                    return;
            }
            event.preventDefault();
            if (audio.muted && next > 0) audio.muted = false;
            setVolume(next, true);
        });

        /* ---------- Media Session ---------- */

        function updateMediaSession(track) {
            if (!('mediaSession' in navigator)) return;
            try {
                if ('MediaMetadata' in window) {
                    navigator.mediaSession.metadata = new MediaMetadata({
                        title: track.title,
                        artist: track.artist,
                        album: 'Persikvin'
                    });
                }
            } catch (error) {
                // ignore
            }
        }

        function initMediaSession() {
            if (!('mediaSession' in navigator)) return;
            const handlers = {
                play: function () {
                    playAudio();
                },
                pause: function () {
                    pauseAudio();
                },
                previoustrack: function () {
                    prevTrack();
                },
                nexttrack: function () {
                    nextTrack();
                },
                seekto: function (details) {
                    if (typeof details.seekTime === 'number' && Number.isFinite(audio.duration)) {
                        audio.currentTime = clamp(details.seekTime, 0, audio.duration);
                        renderProgress();
                    }
                },
                seekforward: function (details) {
                    const offset = (details && details.seekOffset) || 10;
                    if (Number.isFinite(audio.duration)) {
                        audio.currentTime = Math.min(audio.duration, audio.currentTime + offset);
                    }
                },
                seekbackward: function (details) {
                    const offset = (details && details.seekOffset) || 10;
                    audio.currentTime = Math.max(0, audio.currentTime - offset);
                }
            };
            Object.keys(handlers).forEach(function (action) {
                try {
                    navigator.mediaSession.setActionHandler(action, handlers[action]);
                } catch (error) {
                    // some actions may be unsupported
                }
            });
        }

        /* ---------- Эффекты для breakcore ---------- */

        const glitchCanvas = document.getElementById('fx-glitch');
        const sourceCanvas = document.getElementById('math-canvas');
        const glitchCtx = glitchCanvas ? glitchCanvas.getContext('2d') : null;
        let fxActive = false;
        let fxRaf = 0;
        let fxLast = 0;
        let fxWidth = 0;
        let fxHeight = 0;

        function resizeFx() {
            if (!glitchCanvas) return;
            fxWidth = glitchCanvas.width = Math.max(1, window.innerWidth);
            fxHeight = glitchCanvas.height = Math.max(1, window.innerHeight);
        }

        function drawFx() {
            if (!glitchCtx || !sourceCanvas || !sourceCanvas.width) return;
            const w = fxWidth;
            const h = fxHeight;
            const sw = sourceCanvas.width;
            const sh = sourceCanvas.height;
            if (!sw || !sh) return;

            glitchCtx.clearRect(0, 0, w, h);
            glitchCtx.globalCompositeOperation = 'source-over';
            glitchCtx.globalAlpha = 1;

            // Лёгкое двоение всего кадра
            if (Math.random() < 0.5) {
                const offset = (Math.random() - 0.5) * 20;
                glitchCtx.globalAlpha = 0.28;
                glitchCtx.drawImage(sourceCanvas, 0, 0, sw, sh, offset, 0, w, h);
                glitchCtx.globalAlpha = 1;
            }

            // Сорванные горизонтальные полосы
            const slices = 2 + Math.floor(Math.random() * 4);
            for (let i = 0; i < slices; i++) {
                const sy = Math.random() * h;
                const sliceH = 6 + Math.random() * Math.min(84, h * 0.1);
                const dx = (Math.random() - 0.5) * (24 + Math.random() * 70);
                const srcY = (sy / h) * sh;
                const srcH = (sliceH / h) * sh;
                glitchCtx.globalAlpha = 0.75 + Math.random() * 0.25;
                glitchCtx.drawImage(sourceCanvas, 0, srcY, sw, srcH, dx, sy, w, sliceH);
                glitchCtx.globalAlpha = 1;
            }

            // Цветные полосы
            if (Math.random() < 0.55) {
                const palette = [
                    'rgba(255, 40, 90, ',
                    'rgba(0, 230, 255, ',
                    'rgba(255, 220, 60, ',
                    'rgba(130, 80, 255, ',
                    'rgba(60, 255, 130, '
                ];
                const bars = 1 + Math.floor(Math.random() * 4);
                for (let i = 0; i < bars; i++) {
                    const by = Math.random() * h;
                    const bh = 1 + Math.random() * 9;
                    const color = palette[Math.floor(Math.random() * palette.length)];
                    glitchCtx.fillStyle = color + (0.12 + Math.random() * 0.2).toFixed(2) + ')';
                    glitchCtx.fillRect(0, by, w, bh);
                }
            }

            // Блочные артефакты или цифровой шум
            if (Math.random() < 0.3) {
                const blocks = 2 + Math.floor(Math.random() * 6);
                const palette = [
                    'rgba(255, 100, 120, ',
                    'rgba(100, 240, 255, ',
                    'rgba(255, 230, 110, ',
                    'rgba(170, 120, 255, '
                ];
                for (let i = 0; i < blocks; i++) {
                    const bw = 10 + Math.random() * 50;
                    const bh = 4 + Math.random() * 22;
                    const bx = Math.random() * Math.max(1, w - bw);
                    const by = Math.random() * Math.max(1, h - bh);
                    const dx = (Math.random() - 0.5) * 40;
                    const dy = (Math.random() - 0.5) * 20;
                    glitchCtx.fillStyle = palette[Math.floor(Math.random() * palette.length)] +
                        (0.12 + Math.random() * 0.2).toFixed(2) + ')';
                    glitchCtx.fillRect(bx, by, bw, bh);
                    glitchCtx.drawImage(
                        sourceCanvas,
                        (bx / w) * sw, (by / h) * sh, (bw / w) * sw, (bh / h) * sh,
                        bx + dx, by + dy, bw, bh
                    );
                }
            } else if (Math.random() < 0.5) {
                const specks = 40 + Math.floor(Math.random() * 60);
                for (let i = 0; i < specks; i++) {
                    const r = Math.round(Math.random() * 255);
                    const g = Math.round(Math.random() * 255);
                    const b = Math.round(Math.random() * 255);
                    const alpha = (0.18 + Math.random() * 0.3).toFixed(2);
                    glitchCtx.fillStyle = 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
                    glitchCtx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 1 + Math.random() * 2);
                }
            }

            // Редкая цветовая заливка всего кадра
            if (Math.random() < 0.08) {
                glitchCtx.globalCompositeOperation = 'screen';
                glitchCtx.fillStyle = Math.random() < 0.5
                    ? 'rgba(255, 0, 90, 0.08)'
                    : 'rgba(0, 220, 255, 0.08)';
                glitchCtx.fillRect(0, 0, w, h);
                glitchCtx.globalCompositeOperation = 'source-over';
            }
        }

        function fxLoop(now) {
            if (!fxActive) return;
            fxRaf = window.requestAnimationFrame(fxLoop);
            if (now - fxLast < 38) return;
            fxLast = now;
            drawFx();
        }

        function enableFx() {
            if (fxActive || !glitchCanvas || !glitchCtx) return;
            fxActive = true;
            resizeFx();
            document.body.classList.add('fx-on');
            fxLast = 0;
            fxRaf = window.requestAnimationFrame(fxLoop);
        }

        function disableFx() {
            if (!fxActive) return;
            fxActive = false;
            document.body.classList.remove('fx-on');
            window.cancelAnimationFrame(fxRaf);
            if (glitchCtx && glitchCanvas) {
                glitchCtx.clearRect(0, 0, glitchCanvas.width, glitchCanvas.height);
            }
        }

        function updateEffects(track) {
            const shouldEnable = Boolean(track.effect) ||
                track.title.toLowerCase() === EFFECT_TRACK;
            if (shouldEnable && !reducedMotion.matches) {
                enableFx();
            } else {
                disableFx();
            }
        }

        window.addEventListener('resize', function () {
            if (fxActive) resizeFx();
        }, { passive: true });

        if (typeof reducedMotion.addEventListener === 'function') {
            reducedMotion.addEventListener('change', function () {
                updateEffects(TRACKS[trackIndex]);
            });
        }

        /* ---------- События аудио и инициализация ---------- */

        audio.addEventListener('play', function () {
            setPlayingUI(true);
        });
        audio.addEventListener('pause', function () {
            setPlayingUI(false);
        });
        audio.addEventListener('timeupdate', function () {
            if (!isSeeking) renderProgress();
        });
        audio.addEventListener('loadedmetadata', handleDurationChange);
        audio.addEventListener('durationchange', handleDurationChange);
        audio.addEventListener('ended', function () {
            selectTrack(trackIndex + 1, true);
        });
        audio.addEventListener('error', function () {
            if (!audio.error) return;
            root.classList.add('has-error');
            currentArtistEl.textContent = 'Трек недоступен';
            durationEl.textContent = '0:00';
            setPlayingUI(false);
        });

        playPauseBtn.addEventListener('click', togglePlay);
        prevBtn.addEventListener('click', prevTrack);
        nextBtn.addEventListener('click', nextTrack);
        muteBtn.addEventListener('click', toggleMute);

        renderPlaylist();
        audio.volume = loadVolume();
        lastVolume = audio.volume > 0 ? audio.volume : DEFAULT_VOLUME;
        updateVolumeUI();
        selectTrack(0, false);
        setPlayingUI(false);
        initMediaSession();

        window.PlayerAPI = { pause: pauseAudio };
    }

    window.initPlayer = initPlayer;
})();
