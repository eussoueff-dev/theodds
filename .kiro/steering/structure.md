---
inclusion: always
---

# Structure

## Folders

```
index.html
src/core/picker.js    name parsing, secure pick, remove winner, history
src/core/round.js     several winners in one draw (uses pickWinner, one after another), winner-count limits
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
preview(names, { winners })          // OPTIONAL: show the waiting state for this name list
                                     // winners: how many winners the next draw has (1 if the mode can't show several)

// OPTIONAL, for modes that can show several winners at once (both or neither):
maxWinners()                         // the most winners this mode can show in one draw
playRound(names, winners, options)   // Promise; reveals all winners[0..N-1] in one animation
                                     // winners: [{ name, index }], index = position in names
```

- `winner` is already decided by `core/picker.js` before `play` is called. A mode must reveal exactly that winner.
- `preview` only changes what is drawn. It never picks, guesses or stores a winner.
- `main.js` owns the number of winners (the control next to Draw, shown only for modes with `maxWinners`). With 1 winner it always calls `play`. With 2 or more it calls `playRound`.
- `winners` for `playRound` are all decided by `core/round.js` (which uses `pickWinner`) before the animation starts. A mode must reveal exactly those winners, in that order.
- `main.js` calls `preview` right after `mount`, whenever the name list or the number of winners changes, and after each draw, never during one. Modes that don't need it simply don't export it.
- Adding a new mode must NOT change `core/picker.js`.
- To add a mode: create `src/modes/<mode>.js` and add one line to `MODES` in `src/main.js`.