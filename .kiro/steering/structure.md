---
inclusion: always
---

# Structure

## Folders

```
index.html
src/core/picker.js    name parsing, secure pick, remove winner, history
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

A mode may also export one optional function:

```js
preview(names)                   // OPTIONAL: show the waiting state for this name list
```

- `winner` is already decided by `core/picker.js` before `play` is called. A mode must reveal exactly that winner.
- `preview` only changes what is drawn. It never picks, guesses or stores a winner.
- `main.js` calls `preview` right after `mount`, and whenever the name list changes while no draw is running. Modes that don't need it simply don't export it.
- Adding a new mode must NOT change `core/picker.js`.
- To add a mode: create `src/modes/<mode>.js` and add one line to `MODES` in `src/main.js`.
