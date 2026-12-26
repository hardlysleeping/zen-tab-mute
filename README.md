# Zen Tab Mute

<p align="center">
  <img src="icons/icon.svg" width="96" alt="Zen Tab Mute icon">
</p>

A small browser extension for Zen Browser (and Firefox 140+) that makes tabs start quiet.

## Behavior

- **New tabs start muted.**
- **Tabs resumed from suspension start muted.**
- **Clicking an already-running tab never mutes it.**
- **A tab you manually unmute stays unmuted** — across active/inactive switching, suspension/resumption, and browser restarts — until you close it.
- The toolbar button toggles the extension on/off (badge shows `OFF` when disabled).

Manually unmuted tabs are remembered by URL so restored tabs are re-bound after a restart. Essential tabs are not special-cased.

## Install

Download the latest `.xpi` from [Releases](../../releases), or load the source folder as a temporary extension from Zen's `about:debugging` page.

Requirements: Zen Browser / Firefox 140+, permissions `tabs` and `storage`. No data leaves the browser.

## Icon

Speaker + three-Z glyph: Framework7 Icons `speaker-zzz-fill` (MIT). See [LICENSES.txt](LICENSES.txt).

## License

MIT — see [LICENSE](LICENSE).
