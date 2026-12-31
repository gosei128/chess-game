# Royal Accord

The draw dialogs play the **Agreement** timeline on the **Royal Accord**
artboard. The hand silhouettes, moving Bézier handles, sleeve gradients,
grip and sparkles are native Rive objects. The runtime seeks this timeline
directly, so a swipe can bring the hands together before the game confirms
a result.

## Edit and export

`author.mjs` contains the illustration in reference coordinates and the
animation keys. It generates the editable RML project. Run these commands
from the repository root to rebuild the client asset.

```sh
node design/royal-accord/author.mjs
rive design/royal-accord/rive --verify
python design/royal-forge/export.py royal-accord
```

The first command overwrites `rive/scene.rml`. Skip it when previewing direct
RML edits. The local exporter writes the vectors and timeline into
`client/src/assets/royal-accord.riv`. The RML preview state machine is for
authoring only. The client selects the frame in `RoyalAccord.tsx`.

## Timing

| Frames at 60 fps | Motion |
| --- | --- |
| 0–36 | Gold reaches out, then orange follows. |
| 36–50 | The responder can drag the orange sleeve to bring the fingertips together. |
| 50–65 | The palms meet and the responder's fingers wrap around the grip. |
| 65–144 | Two shakes, a burst of gold glints and a held clasp. |
| 150–170 | Orange winds up, then swings across the offered hand. |
| 171–186 | A brief impact hold, gold burst and stars punctuate the slap. Yellow recoils. |
| 187–228 | Yellow sneaks back, then flees when orange feints a second slap. |
| 240–360 | The open pose loops while an answer is pending. |

The server confirms live responses against the current offer ID. Moving
or withdrawing clears the offer. The buttons also work with a keyboard,
and Escape cancels an unsent offer or declines an incoming one. Reduced
motion displays a single still from the same Rive file for each phase.
