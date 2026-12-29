# Royal Accord

Run `rive design/royal-accord/rive --verify` and then
`python design/royal-forge/export.py royal-accord` from the repo root to
regenerate the local motion asset. The client samples **Agreement** on the
**Royal Accord** artboard at 60 fps. It draws the gloves in
`client/src/components/hud/royalAccordArt.ts`.

| Frames | Motion |
| --- | --- |
| 0–42 | The blue glove offers a hand and the red glove waits for input. |
| 42–168 | The hands close, shake and settle under the crown. |
| 180–195 | The red glove lifts and winds up. |
| 196–236 | The red glove slaps down, the blue wrist recoils and both hands pull back. |

Both seats see the same colors. The responder always controls red.
In a live room the server confirms a response against the current offer ID.
Moving or withdrawing clears the offer silently. A declined draw leaves both
clocks under the usual game rules. The incoming offer supports a left swipe
on the red glove and keyboard-accessible buttons. Reduced motion uses still poses.
