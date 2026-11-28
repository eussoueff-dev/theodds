// App entry point: connects the page to the core logic and runs the draw.
//
// Draw flow:
//   names -> pickWinner (fair, decided here) -> mode.play -> showWinner -> history
//
// To add a mode: create src/modes/<name>.js with mount / play / destroy,
// then add one line to MODES below. core/picker.js never changes.

// Self-hosted fonts, so the app works on bad venue Wi-Fi.
// (This package's exports add ".css" themselves, so no extension here.)
import '@fontsource/big-shoulders-display/700';
import '@fontsource/big-shoulders-display/900';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/700.css';

import './styles/theme.css';

import { parseNames, parseCsv, pickWinner, removeAt, createHistory } from './core/picker.js';
import { getSound } from './core/sound.js';
import { showWinner, showWinners } from './core/winner.js';
import { pickRound, clampWinners, winnersLabel } from './core/round.js';

// ---------- Modes ----------

// One line per mode. The label shows in the mode switcher.
const MODES = {
  crate: { label: 'Crate', load: () => import('./modes/crate.js') },
  wheel: { label: 'Wheel', load: () => import('./modes/wheel.js') },
  cards: { label: 'Cards', load: () => import('./modes/cards.js') },
  roulette: { label: 'Roulette', load: () => import('./modes/roulette.js') },
  walkout: { label: 'Walkout', load: () => import('./modes/walkout.js') },
};

const DEFAULT_MODE = 'crate';

// ---------- Page elements ----------

const nameBox = document.getElementById('name-box');
const nameCount = document.getElementById('name-count');
const csvInput = document.getElementById('csv-input');
const uploadError = document.getElementById('upload-error');
const drawButton = document.getElementById('draw-btn');
const drawHint = document.getElementById('draw-hint');
const stage = document.getElementById('stage');
const modeContainer = document.getElementById('mode-container');
const modeSelect = document.getElementById('mode-select');
const soundToggle = document.getElementById('sound-toggle');
const removeToggle = document.getElementById('remove-toggle');
const historyList = document.getElementById('history-list');
const historyEmpty = document.getElementById('history-empty');
const fullscreenButton = document.getElementById('fullscreen-btn');
const exitFullscreenButton = document.getElementById('exit-fullscreen-btn');
const winnersControl = document.getElementById('winners-control');
const winnersLess = document.getElementById('winners-less');
const winnersMore = document.getElementById('winners-more');
const winnersLabelEl = document.getElementById('winners-label');

// ---------- State ----------

// The name box is the source of truth. This list is re-read from it on every change.
let names = [];

// True from the moment Draw is pressed until the winner screen is closed.
let isDrawing = false;

const sound = getSound(); // the shared helper, also used by the Cards Shuffle button
const history = createHistory();


// The mode module that is currently mounted on the stage.
let currentMode = null;

// How many winners the host asked for. The number actually used is kept
// inside the limits by winnersPerDraw(), so a short list lowers it and the
// host's choice comes back when the list grows again.
let chosenWinners = 1;

// Biggest CSV we accept. A guest list is a few KB; this stops a wrong file
// (a video, a huge export) from freezing the page.
const MAX_CSV_BYTES = 5 * 1024 * 1024;

// ---------- Names ----------

// Re-read the name box, then update the count, the Draw button and the waiting mode.
function updateNames() {
  names = parseNames(nameBox.value);
  nameCount.value = String(names.length);
  updateDrawButton();
  updateWinnersControl();
  refreshPreview();
}

// Let the current mode show the waiting state for the current list.
// preview() is optional in the mode interface, and is never called during a draw.
function refreshPreview() {
  if (!isDrawing && currentMode) currentMode.preview?.([...names], { winners: winnersPerDraw() });
}

// The Draw button only works with at least 2 names, and not while a draw is running.
function updateDrawButton() {
  const enoughNames = names.length >= 2;
  drawButton.disabled = !enoughNames || isDrawing;
  drawHint.textContent = enoughNames ? '' : 'Add at least 2 names';
}

// ---------- Number of winners ----------

// Only modes that can show several winners at once have maxWinners().
function canDrawSeveral() {
  return typeof currentMode?.maxWinners === 'function' && typeof currentMode?.playRound === 'function';
}

// How many winners the next draw gives: the host's choice, kept inside the limits.
function winnersPerDraw() {
  if (!canDrawSeveral()) return 1;
  return clampWinners(chosenWinners, names.length, currentMode.maxWinners());
}

function updateWinnersControl() {
  winnersControl.hidden = !canDrawSeveral();
  const n = winnersPerDraw();
  const limit = canDrawSeveral() ? clampWinners(Infinity, names.length, currentMode.maxWinners()) : 1;
  winnersLabelEl.textContent = winnersLabel(n);
  winnersLess.disabled = isDrawing || n <= 1;
  winnersMore.disabled = isDrawing || n >= limit;
}

function changeWinners(by) {
  if (isDrawing || !canDrawSeveral()) return;
  chosenWinners = clampWinners(winnersPerDraw() + by, names.length, currentMode.maxWinners());
  updateWinnersControl();
  refreshPreview();
}

winnersLess.addEventListener('click', () => changeWinners(-1));
winnersMore.addEventListener('click', () => changeWinners(1));

nameBox.addEventListener('input', () => {
  hideUploadError();
  updateNames();
});

// ---------- CSV upload ----------

function showUploadError(message) {
  uploadError.textContent = message;
  uploadError.hidden = false;
}

function hideUploadError() {
  uploadError.textContent = '';
  uploadError.hidden = true;
}

// Read the chosen file, take the first column as names and put them in the name box.
// On any problem, show a message and leave the current names alone.
async function loadCsv(file) {
  hideUploadError();

  if (file.size > MAX_CSV_BYTES) {
    showUploadError(`${file.name} is too large. Choose a CSV under 5 MB.`);
    return;
  }

  let text;
  try {
    text = await file.text();
  } catch {
    showUploadError(`Could not read ${file.name}. Save it again as CSV and retry.`);
    return;
  }

  // Excel (.xlsx) and other binary files contain zero bytes. Plain text never does.
  if (text.includes('\u0000')) {
    showUploadError(`${file.name} is not a CSV. In Excel, use Save As > CSV, then upload that file.`);
    return;
  }

  const loaded = parseCsv(text);
  if (loaded.length === 0) {
    showUploadError(`No names found in ${file.name}. Put one name per row in the first column.`);
    return;
  }

  // Show the names in the box so the host can review and edit them.
  nameBox.value = loaded.join('\n');
  updateNames();
}

csvInput.addEventListener('change', () => {
  const file = csvInput.files[0];
  // Clear the input so choosing the same file again still triggers "change".
  csvInput.value = '';
  if (file) loadCsv(file);
});

// ---------- Sound toggle ----------

soundToggle.addEventListener('click', () => {
  const on = !sound.isEnabled();
  sound.setEnabled(on);
  soundToggle.setAttribute('aria-pressed', String(on));
  soundToggle.textContent = on ? 'Sound on' : 'Sound off';
});

// ---------- Helpers ----------

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Lock or unlock everything that must not change while a draw is running.
// The name box is locked too, so the list can't change between the pick
// and "remove winner".
function setDrawing(on) {
  isDrawing = on;
  nameBox.readOnly = on;
  csvInput.disabled = on;
  modeSelect.disabled = on;
  updateDrawButton();
  updateWinnersControl();
  // After a draw, show the waiting state again (with the shorter list if a winner was removed).
  if (!on) refreshPreview();
}

// ---------- Modes ----------

// Fill the mode switcher from the MODES list, so a new mode shows up automatically.
function buildModeSelect() {
  modeSelect.replaceChildren(
    ...Object.entries(MODES).map(([id, { label }]) => new Option(label, id))
  );
  modeSelect.value = DEFAULT_MODE;
}

// Unmount the current mode (if any) and mount the chosen one on the stage.
async function switchMode(id) {
  const entry = MODES[id] || MODES[DEFAULT_MODE];
  const mode = await entry.load();

  if (currentMode) currentMode.destroy();
  mode.mount(modeContainer);
  currentMode = mode;
  updateWinnersControl();
  refreshPreview();
}

modeSelect.addEventListener('change', () => {
  if (!isDrawing) switchMode(modeSelect.value);
});

// ---------- Winners list ----------

// Show the history, newest first, with each draw number.
function renderHistory() {
  const entries = history.list();
  historyList.replaceChildren(
    ...entries.map(({ drawNumber, name }) => {
      const item = document.createElement('li');
      item.className = 'history__item';

      const number = document.createElement('span');
      number.className = 'history__number';
      number.textContent = String(drawNumber);

      const label = document.createElement('span');
      label.className = 'history__name';
      label.textContent = name; // textContent, so a name can't inject HTML
      label.title = name; // full name on hover if it is cut off

      item.append(number, label);
      return item;
    })
  );
  historyEmpty.hidden = entries.length > 0;
}

// ---------- The draw ----------

async function runDraw() {
  if (isDrawing || !currentMode || names.length < 2) return;

  // Several winners at once (Wheel and Crate): one round, one animation.
  // With 1 winner every mode uses play(), exactly as before.
  const winnerCount = winnersPerDraw();
  if (winnerCount > 1) return runRound(winnerCount);

  // Take a copy of the list, so this draw works on a fixed set of names.
  const drawNames = [...names];

  // FAIRNESS: the winner is decided here, before any animation starts.
  // The mode below only shows this result.
  const { index, name } = pickWinner(drawNames);

  setDrawing(true);
  const reducedMotion = prefersReducedMotion();

  try {
    await currentMode.play(drawNames, name, { sound, reducedMotion });

    const { drawNumber } = history.add(name);
    renderHistory();

    await showWinner(stage, name, { sound, drawNumber, reducedMotion });

    // After the reveal: take out exactly the entry that won (only one copy
    // if the name is listed twice), and write the rest back to the name box.
    if (removeToggle.checked) {
      nameBox.value = removeAt(drawNames, index).join('\n');
      updateNames();
    }
  } catch (error) {
    console.error('The draw failed:', error);
  } finally {
    setDrawing(false);
    // Ready for the next draw from the keyboard (if there are still enough names).
    if (!drawButton.disabled) drawButton.focus();
  }
}

// A round: several winners from one press of Draw, revealed together.
async function runRound(winnerCount) {
  const drawNames = [...names];

  // FAIRNESS: all winners of the round are decided here, before any
  // animation starts, one after another from the entries not picked yet.
  // The mode below only shows them, in this order.
  const winners = pickRound(drawNames, winnerCount);

  setDrawing(true);
  const reducedMotion = prefersReducedMotion();

  try {
    await currentMode.playRound(drawNames, winners, { sound, reducedMotion });

    // Every winner gets their own line and draw number, in pick order.
    const entries = winners.map(({ name }) => history.add(name));
    renderHistory();

    await showWinners(stage, entries, { sound, reducedMotion });

    // After the round: take out exactly the entries that won. Highest
    // position first, so removing one doesn't shift the others.
    if (removeToggle.checked) {
      let left = drawNames;
      for (const index of winners.map((w) => w.index).sort((a, b) => b - a)) {
        left = removeAt(left, index);
      }
      nameBox.value = left.join('\n');
      updateNames();
    }
  } catch (error) {
    console.error('The round failed:', error);
  } finally {
    setDrawing(false);
    if (!drawButton.disabled) drawButton.focus();
  }
}

drawButton.addEventListener('click', runDraw);

// ---------- Fullscreen ----------

// Fullscreen shows only the stage, so the audience doesn't see the host panel.
// Esc (or the small exit button on the stage) leaves fullscreen.
function updateFullscreenButtons() {
  const isFullscreen = document.fullscreenElement === stage;
  fullscreenButton.textContent = isFullscreen ? 'Exit fullscreen' : 'Fullscreen';
  exitFullscreenButton.hidden = !isFullscreen;
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await stage.requestFullscreen();
    }
  } catch (error) {
    console.error('Fullscreen failed:', error);
  }
}

if (document.fullscreenEnabled) {
  fullscreenButton.addEventListener('click', toggleFullscreen);
  exitFullscreenButton.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', updateFullscreenButtons);
} else {
  // Some browsers (like Safari on iPhone) can't make a page element fullscreen.
  fullscreenButton.hidden = true;
}

// ---------- Start ----------

buildModeSelect();
renderHistory();
updateNames();
switchMode(DEFAULT_MODE);
