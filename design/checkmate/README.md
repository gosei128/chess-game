# Royal Ribbon

The game loads [royal-ribbon.riv](../../client/src/assets/royal-ribbon.riv) with the Rive Canvas runtime. The binary contains only the chosen artboard, its one-shot timeline, and the embedded fonts. The [editable project](rive/scene.rml) also keeps Knockout and Pixel Rush for reference.

Run `rive design/checkmate/rive --verify` from the repository root to validate the source. To preview a settled frame, run `rive design/checkmate/rive --artboard="Royal Ribbon" --advance=54 --screenshot`.

When re-exporting the artboard, preserve these names and settings.

- Artboard `Royal Ribbon`, 960 × 540, transparent background.
- Timeline `Checkmate`, 54 frames at 60 fps. The board sets the playhead from the finisher clock and holds the last frame on skip or completion.
- Text run `Result`, centered and auto-sized. The game sets this to the winner and the attacking piece’s finisher title.

Keep the fonts embedded. Their license is in [OFL.txt](OFL.txt). Replace the client asset and run the client build after an export.
