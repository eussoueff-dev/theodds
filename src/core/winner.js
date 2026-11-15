// The shared winner screen, used by every mode after its reveal ends.
//
//   await showWinner(stageEl, 'Priya Raman', { sound, drawNumber: 3, reducedMotion: false });
//   await showWinners(stageEl, [{ drawNumber: 4, name: 'Ana' }, ...], { sound, reducedMotion });
//
// It flashes the stage, plays the win sound, fires confetti and shows the
// winner (or, for a Multi-pick round, the list of winners) in big text.
// The Promise resolves when the host dismisses the screen with the
// "Next draw" button, Enter or Escape.
//
// Everything is drawn inside the stage element, so it still shows when only the
// stage is fullscreen. Only transform and opacity are animated.

import { gsap } from 'gsap';
import confetti from 'canvas-confetti';

// Ignore dismiss keys for a moment after the screen appears, so a key press
// that started the draw can't close the screen by accident.
const DISMISS_DELAY_MS = 700;

// Smallest font size for the winner's name. Below this, long names wrap instead.
const MIN_NAME_PX = 44;

const CONFETTI_COLORS = ['#ffc531', '#ffe08a', '#ffffff', '#f3f5fa', '#e8a400'];

// One winner.
export function showWinner(stageEl, name, { sound, drawNumber, reducedMotion = false } = {}) {
  return presentScreen(stageEl, { sound, reducedMotion }, (content, intro) => {
    const label = document.createElement('p');
    label.className = 'winner__label';
    // textContent (not innerHTML) so a name can never inject HTML.
    label.textContent = drawNumber ? `Winner of draw ${drawNumber}` : 'Winner';

    const nameEl = document.createElement('h2');
    nameEl.className = 'winner__name';
    nameEl.id = 'winner-name';
    nameEl.textContent = name;

    content.prepend(label, nameEl);
    fitName(nameEl, content.parentElement);

    if (!reducedMotion) {
      intro
        .fromTo(
          nameEl,
          { scale: 0.8, opacity: 0 },
          { scale: 1, opacity: 1, duration: 0.7, ease: 'back.out(1.6)' },
          0.05
        )
        .fromTo(label, { opacity: 0 }, { opacity: 1, duration: 0.4 }, 0.25);
    }
  });
}

// Several winners from one Multi-pick round, in the order they were picked.
// entries: [{ drawNumber, name }]. Up to 5 in one column, 6 to 10 in two
// (or one, when that gives bigger text; see fitWinnerList).
export function showWinners(stageEl, entries, { sound, reducedMotion = false } = {}) {
  return presentScreen(stageEl, { sound, reducedMotion }, (content, intro) => {
    const title = document.createElement('p');
    title.className = 'winner__label';
    title.id = 'winner-name';
    title.textContent = entries.length === 1 ? 'The winner' : 'The winners';

    const list = document.createElement('ol');
    list.className = 'winner__list';

    const items = entries.map(({ drawNumber, name }) => {
      const item = document.createElement('li');
      item.className = 'winner__item';
      const number = document.createElement('span');
      number.className = 'winner__item-number';
      number.textContent = String(drawNumber);
      const nameEl = document.createElement('span');
      nameEl.className = 'winner__item-name';
      nameEl.textContent = name; // textContent, so a name can't inject HTML
      nameEl.title = name;
      item.append(number, nameEl);
      return item;
    });
    list.replaceChildren(...items);
    content.prepend(title, list);

    fitWinnerList(list, items, content);

    if (!reducedMotion) {
      intro.fromTo(title, { opacity: 0 }, { opacity: 1, duration: 0.4 }, 0.15);
      intro.fromTo(
        items,
        { opacity: 0, y: 18, scale: 0.92 },
        { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: 'back.out(1.6)', stagger: 0.12 },
        0.25
      );
    }
  });
}

// The parts every winner screen shares: the overlay, flash, confetti, win
// sound, and dismissing with the button, Enter or Escape.
// fillContent(contentEl, introTimeline) adds the screen's own text in front
// of the "Next draw" button and adds its own animations to the intro.
function presentScreen(stageEl, { sound, reducedMotion = false }, fillContent) {
  return new Promise((resolve) => {
    // Remember what had focus, so we can give it back when the screen closes.
    const previousFocus = document.activeElement;

    // ----- Build the screen -----
    const screen = document.createElement('div');
    screen.className = 'winner';
    screen.setAttribute('role', 'dialog');
    screen.setAttribute('aria-modal', 'true');
    screen.setAttribute('aria-labelledby', 'winner-name');
    screen.innerHTML = `
      <div class="winner__backdrop"></div>
      <canvas class="winner__confetti" aria-hidden="true"></canvas>
      <div class="winner__flash" aria-hidden="true"></div>
      <div class="winner__content">
        <button class="btn winner__next" type="button">Next draw</button>
      </div>
    `;

    const backdrop = screen.querySelector('.winner__backdrop');
    const flash = screen.querySelector('.winner__flash');
    const canvas = screen.querySelector('.winner__confetti');
    const content = screen.querySelector('.winner__content');
    const nextButton = screen.querySelector('.winner__next');

    stageEl.appendChild(screen);

    // ----- The reveal moment -----
    const intro = gsap.timeline();
    intro.fromTo(backdrop, { opacity: 0 }, { opacity: 1, duration: 0.25 }, 0);
    fillContent(content, intro);

    // Confetti on a canvas inside the stage. No worker: canvas-confetti shares
    // one worker between all canvases, and a resize while a canvas measures
    // 0x0 (e.g. just removed) crashes that worker's animation loop. A few
    // hundred particles are cheap enough to draw on the main thread.
    const fire = confetti.create(canvas, { resize: true, useWorker: false });
    fireConfetti(fire, reducedMotion);

    if (sound) sound.play('win');

    if (reducedMotion) {
      // A calm fade, no flash and no zoom.
      intro.fromTo(content, { opacity: 0 }, { opacity: 1, duration: 0.3 }, 0);
    } else {
      intro
        .fromTo(flash, { opacity: 0 }, { opacity: 1, duration: 0.07, ease: 'power1.in' }, 0)
        .to(flash, { opacity: 0, duration: 0.45, ease: 'power2.out' }, 0.07)
        .fromTo(nextButton, { opacity: 0 }, { opacity: 1, duration: 0.4 }, 0.5);
    }

    // ----- Dismissing -----
    let canDismiss = false;
    let closed = false;
    const delayTimer = setTimeout(() => {
      canDismiss = true;
    }, DISMISS_DELAY_MS);

    function onKey(event) {
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    }

    function close() {
      if (!canDismiss || closed) return;
      closed = true;
      clearTimeout(delayTimer);
      document.removeEventListener('keydown', onKey);
      intro.kill();

      gsap.to(screen, {
        opacity: 0,
        duration: reducedMotion ? 0.15 : 0.3,
        onComplete: () => {
          fire.reset();
          screen.remove();
          if (previousFocus && previousFocus.isConnected) previousFocus.focus();
          resolve();
        },
      });
    }

    nextButton.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    nextButton.focus({ preventScroll: true });
  });
}

// Smallest font size for the winners list. Below this, names end in "…"
// (the full name stays in the tooltip). A 1080p projector never gets near it.
const MIN_LIST_PX = 16;

// Make the winners list as big as possible while every name fits, both in
// height and in width. Up to 5 winners use one column. With 6 to 10, two
// columns are the default, but one column is used when it gives bigger text
// (for example on a narrow phone screen).
function fitWinnerList(list, items, content) {
  const box = content.parentElement.getBoundingClientRect();
  const style = getComputedStyle(content);
  const maxWidth = content.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);

  // Measure every row once at 100px. All list sizes are in em, so widths
  // scale in a straight line with the font size.
  list.style.fontSize = '100px';
  const rowWidthsEm = items.map((item) => {
    const number = item.querySelector('.winner__item-number');
    const name = item.querySelector('.winner__item-name');
    // The name's scrollWidth includes its 0.3em glow padding on each side,
    // which its negative margin takes back. 0.35em is the gap after the number.
    return (number.offsetWidth + name.scrollWidth) / 100 - 0.6 + 0.35;
  });

  function sizeFor(cols) {
    const rows = Math.ceil(items.length / cols);
    const byHeight = (box.height * 0.6) / rows / 1.2;
    // Width of each column is its widest row. Items fill the grid row by row.
    let neededEm = (cols - 1) * 1.2; // column gap
    for (let col = 0; col < cols; col++) {
      neededEm += Math.max(...rowWidthsEm.filter((_, i) => i % cols === col));
    }
    const byWidth = maxWidth / neededEm;
    return Math.min(byHeight, byWidth, cols === 1 ? 110 : 64);
  }

  let cols = 1;
  if (items.length > 5 && sizeFor(2) >= sizeFor(1)) cols = 2;
  list.style.setProperty('--cols', String(cols));
  list.style.fontSize = `${Math.floor(Math.max(MIN_LIST_PX, sizeFor(cols)))}px`;
}

// Make the name as big as possible while it still fits:
// 1. On one line, if that keeps it at least MIN_NAME_PX.
// 2. Otherwise wrapped between words, shrunk until the longest word fits
//    and the whole name takes at most half the stage height.
// Words are only broken in the middle as a last resort (see .winner__name CSS).
function fitName(nameEl, screen) {
  const box = screen.getBoundingClientRect();
  const maxWidth = nameEl.clientWidth || box.width * 0.9; // .winner__name is full width in CSS
  const maxHeight = box.height * 0.5;
  // Never taller than about a third of the stage.
  const maxSize = Math.min(box.height * 0.3, 260);

  // Step 1: one line.
  nameEl.style.whiteSpace = 'nowrap';
  nameEl.style.fontSize = `${maxSize}px`;
  const oneLineSize = Math.floor(maxSize * Math.min(1, maxWidth / nameEl.scrollWidth));
  if (oneLineSize >= Math.min(MIN_NAME_PX, maxSize)) {
    nameEl.style.fontSize = `${oneLineSize}px`;
    return;
  }

  // Step 2: wrap between words.
  nameEl.style.whiteSpace = 'normal';
  nameEl.style.overflowWrap = 'normal'; // measure the longest word without breaking it
  nameEl.style.fontSize = `${maxSize}px`;
  let size = maxSize * Math.min(1, maxWidth / nameEl.scrollWidth);
  nameEl.style.fontSize = `${size}px`;
  if (nameEl.scrollHeight > maxHeight) size *= maxHeight / nameEl.scrollHeight;

  nameEl.style.fontSize = `${Math.floor(size)}px`;
  nameEl.style.overflowWrap = ''; // back to the CSS last resort
}

// Two cannons from the bottom corners, then a burst from the middle.
// With reduced motion: a single small burst.
function fireConfetti(fire, reducedMotion) {
  if (reducedMotion) {
    fire({ particleCount: 60, spread: 70, startVelocity: 30, origin: { y: 0.6 }, colors: CONFETTI_COLORS });
    return;
  }

  const cannon = { particleCount: 120, spread: 55, startVelocity: 70, ticks: 260, colors: CONFETTI_COLORS };
  fire({ ...cannon, angle: 60, origin: { x: 0, y: 0.95 } });
  fire({ ...cannon, angle: 120, origin: { x: 1, y: 0.95 } });

  setTimeout(() => {
    fire({
      particleCount: 160,
      spread: 120,
      startVelocity: 45,
      scalar: 1.2,
      ticks: 300,
      origin: { x: 0.5, y: 0.45 },
      colors: CONFETTI_COLORS,
    });
  }, 250);
}
