---
inclusion: always
---

# Structure

## Folders

```
index.html
src/core/picker.js    name parsing, secure pick, remove winner, history
src/core/round.js     several winners in one draw (uses pickWinner, one after another)
src/core/sound.js     sound helper
src/core/winner.js    shared winner screen
src/modes/<mode>.js   one file per mode
src/styles/theme.css  shared theme tokens
src/main.js           mode switcher and wiring
```

## Mode interface

Every mode exports the same three functions:

```js
mount(container)                 // build the mode's DOM/canvas inside container
play(names, winner, options)     // returns a Promise that resolves when the reveal ends
destroy()                        // remove everything the mode created and stop its animations
```

A mode may also export these optional functions:

```js
preview(names)                       // OPTIONAL: show the waiting state for this name list

// OPTIONAL, for modes with several winners per draw (both or neither):
roundSize()                          // how many winners the next draw should have
playRound(names, winners, options)   // Promise; reveals winners[0..N-1] in order
                                     // winners: [{ name, index }], index = position in names
```

- `winner` is already decided by `core/picker.js` before `play` is called. A mode must reveal exactly that winner.
- `preview` only changes what is drawn. It never picks, guesses or stores a winner.
- `winners` for `playRound` are all decided by `core/round.js` (which uses `pickWinner`) before the first spin. A mode must reveal exactly those winners, in that order. When a mode has `playRound`, `main.js` uses it instead of `play`.
- `main.js` calls `preview` right after `mount`, and whenever the name list changes while no draw is running. Modes that don't need it simply don't export it.
- Adding a new mode must NOT change `core/picker.js`.
- To add a mode: create `src/modes/<mode>.js` and add one line to `MODES` in `src/main.js`.
