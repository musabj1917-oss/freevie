(function () {
  'use strict';

  const navToggle = document.querySelector('.nav-toggle');
  const siteNav = document.getElementById('site-nav');
  if (navToggle && siteNav) {
    navToggle.addEventListener('click', () => {
      const open = siteNav.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
  }

  document.querySelectorAll('[data-autosubmit]').forEach((element) => {
    element.addEventListener('change', () => {
      const form = element.closest('form');
      if (form) form.submit();
    });
  });

  document.querySelectorAll('form[data-confirm]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      if (!window.confirm(form.dataset.confirm || 'Are you sure?')) {
        event.preventDefault();
      }
    });
  });

  const typeSelect = document.querySelector('[data-type-select]');
  if (typeSelect) {
    const syncTypeFields = () => {
      document.querySelectorAll('[data-show-for]').forEach((element) => {
        element.hidden = element.dataset.showFor !== typeSelect.value;
      });
    };
    typeSelect.addEventListener('change', syncTypeFields);
    syncTypeFields();
  }

  const accentInput = document.querySelector('[data-accent-input]');
  const accentPreview = document.querySelector('[data-accent-preview]');
  if (accentInput && accentPreview) {
    const syncAccent = () => {
      const value = accentInput.value.trim();
      const valid = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value);
      accentPreview.style.background = valid ? value : '#ffffff';
    };
    accentInput.addEventListener('input', syncAccent);
    syncAccent();
  }

  /* ---------- Interface sound effects (Web Audio, no audio files) ---------- */

  const SFX_KEY = 'freevie-sfx';
  let audioCtx = null;
  let sfxEnabled = true;
  try {
    sfxEnabled = window.localStorage.getItem(SFX_KEY) !== 'off';
  } catch (error) {
    sfxEnabled = true;
  }

  function ensureAudio() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;
      try {
        audioCtx = new AudioContextClass();
      } catch (error) {
        return null;
      }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(options) {
    if (!sfxEnabled) return;
    const audio = ensureAudio();
    if (!audio) return;

    const duration = options.duration || 0.06;
    const start = audio.currentTime + (options.delay || 0);
    const volume = options.volume || 0.04;

    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = options.type || 'sine';
    oscillator.frequency.setValueAtTime(options.freq, start);
    if (options.endFreq) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, options.endFreq), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  function syncSfxUi() {
    document.querySelectorAll('[data-sfx-toggle]').forEach((button) => {
      button.setAttribute('aria-pressed', String(sfxEnabled));
      button.classList.toggle('is-muted', !sfxEnabled);
      const label = button.querySelector('[data-sfx-label]');
      if (label) label.textContent = sfxEnabled ? 'SFX on' : 'SFX off';
    });
  }

  const sfx = {
    tick(value) {
      playTone({
        freq: 480 + Math.min(28, Math.abs(Number(value) || 0)) * 14,
        duration: 0.035,
        type: 'triangle',
        volume: 0.03,
      });
    },
    season(value) {
      playTone({
        freq: 300 + Math.min(40, Math.abs(Number(value) || 0)) * 10,
        endFreq: 560 + Math.min(40, Math.abs(Number(value) || 0)) * 12,
        duration: 0.11,
        type: 'sine',
        volume: 0.045,
      });
    },
    play() {
      playTone({ freq: 440, endFreq: 880, duration: 0.14, type: 'triangle', volume: 0.05 });
      playTone({ freq: 660, endFreq: 1320, duration: 0.16, type: 'sine', volume: 0.035, delay: 0.07 });
    },
    toggle() {
      sfxEnabled = !sfxEnabled;
      try {
        window.localStorage.setItem(SFX_KEY, sfxEnabled ? 'on' : 'off');
      } catch (error) {
        /* storage may be unavailable */
      }
      syncSfxUi();
      if (sfxEnabled) {
        playTone({ freq: 520, endFreq: 900, duration: 0.12, type: 'triangle', volume: 0.04 });
      }
    },
  };

  document.querySelectorAll('[data-sfx-toggle]').forEach((button) => {
    button.addEventListener('click', () => sfx.toggle());
  });

  /* ---------- Episode slider picker ---------- */

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function bump(element) {
    if (!element) return;
    element.classList.remove('bump');
    void element.offsetWidth;
    element.classList.add('bump');
  }

  const pickers = document.querySelectorAll('[data-episode-picker]');
  if (pickers.length) {
    syncSfxUi();
  }

  pickers.forEach((form) => {
    const seasonSlider = form.querySelector('[data-season-slider]');
    const episodeSlider = form.querySelector('[data-episode-slider]');
    if (!seasonSlider || !episodeSlider) return;

    const seasons = Math.max(1, parseInt(form.dataset.seasons, 10) || 1);
    const seasonEpisodes = String(form.dataset.seasonEpisodes || '')
      .split(',')
      .map((part) => parseInt(part, 10))
      .filter((count) => Number.isFinite(count) && count > 0);
    const pickerLabel = form.dataset.pickerLabel || 'Play';

    const seasonValue = form.querySelector('[data-season-value]');
    const episodeValue = form.querySelector('[data-episode-value]');
    const seasonBadge = form.querySelector('[data-season-badge]');
    const episodeBadge = form.querySelector('[data-episode-badge]');
    const seasonBadgeValue = form.querySelector('[data-season-badge-value]');
    const episodeBadgeValue = form.querySelector('[data-episode-badge-value]');
    const submitLabel = form.querySelector('[data-picker-submit-label]');
    const seasonTicks = form.querySelector('[data-season-ticks]');
    const episodeTicks = form.querySelector('[data-episode-ticks]');

    const maxForSeason = (season) => {
      const count = seasonEpisodes[season - 1] || seasonEpisodes[seasonEpisodes.length - 1] || 12;
      return Math.min(999, Math.max(1, count));
    };

    const paintSlider = (input) => {
      const min = Number(input.min) || 1;
      const max = Number(input.max) || min;
      const value = Number(input.value);
      const percent = max > min ? ((value - min) / (max - min)) * 100 : 100;
      input.style.setProperty('--fill', percent.toFixed(2) + '%');
    };

    const buildTicks = (container, max) => {
      if (!container) return;
      container.textContent = '';
      if (max < 2) {
        container.hidden = true;
        return;
      }
      container.hidden = false;
      const slots = Math.min(max, 17);
      for (let index = 0; index < slots; index += 1) {
        const tick = document.createElement('span');
        const fraction = slots === 1 ? 0 : index / (slots - 1);
        tick.style.left = 'calc(11px + (100% - 22px) * ' + fraction.toFixed(4) + ')';
        container.appendChild(tick);
      }
    };

    const render = () => {
      seasonSlider.max = String(seasons);
      let season = Math.round(Number(seasonSlider.value) || 1);
      season = Math.min(seasons, Math.max(1, season));
      seasonSlider.value = String(season);

      const maxEpisode = maxForSeason(season);
      episodeSlider.max = String(maxEpisode);
      let episode = Math.round(Number(episodeSlider.value) || 1);
      episode = Math.min(maxEpisode, Math.max(1, episode));
      episodeSlider.value = String(episode);

      if (seasonValue) seasonValue.textContent = String(season);
      if (episodeValue) episodeValue.textContent = String(episode);
      if (seasonBadgeValue) seasonBadgeValue.textContent = pad2(season);
      if (episodeBadgeValue) episodeBadgeValue.textContent = pad2(episode);
      if (submitLabel) submitLabel.textContent = `${pickerLabel} S${pad2(season)} E${pad2(episode)}`;

      paintSlider(seasonSlider);
      paintSlider(episodeSlider);
      buildTicks(seasonTicks, seasons);
      buildTicks(episodeTicks, maxEpisode);
    };

    let lastSeason = Math.round(Number(seasonSlider.value) || 1);
    let lastEpisode = Math.round(Number(episodeSlider.value) || 1);

    seasonSlider.addEventListener('input', () => {
      render();
      const season = Number(seasonSlider.value);
      const episode = Number(episodeSlider.value);
      if (season !== lastSeason) {
        lastSeason = season;
        lastEpisode = episode;
        bump(seasonBadge);
        sfx.season(season);
      }
    });

    episodeSlider.addEventListener('input', () => {
      render();
      const episode = Number(episodeSlider.value);
      if (episode !== lastEpisode) {
        lastEpisode = episode;
        bump(episodeBadge);
        sfx.tick(episode);
      }
    });

    form.addEventListener('submit', () => {
      sfx.play();
    });

    render();
    lastSeason = Number(seasonSlider.value);
    lastEpisode = Number(episodeSlider.value);
  });
})();
