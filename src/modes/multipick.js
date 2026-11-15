// Multi-pick mode: the wheel spins once per winner, and each winner's
// segment comes off before the next spin.
//
// TEMPORARY STUB (spec 5, Task 1): just enough to test the round flow in
// main.js. N is fixed at 3 and playRound ends straight away. Tasks 3 and 4
// replace this with the real mode.
//
// Mode interface (see structure.md):
//   mount(container), preview(names), destroy()
//   roundSize()                        how many winners the next draw should have
//   playRound(names, winners, options) -> Promise, reveals winners in order
//   play() is not used: main.js calls playRound for this mode.

let root = null;

export function mount(container) {
  root = document.createElement('p');
  root.className = 'stage__placeholder';
  root.textContent = 'Multi-pick (stub): 3 winners per draw';
  container.replaceChildren(root);
}

export function preview() {}

export function roundSize() {
  return 3;
}

export function playRound() {
  return Promise.resolve();
}

export function play() {
  return Promise.resolve();
}

export function destroy() {
  root?.remove();
  root = null;
}
