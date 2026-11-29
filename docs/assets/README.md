# Assets

Graphics used by the README and the plan. Edit the sources, then rebuild.

| Path | Purpose |
| --- | --- |
| `src/*.svg` | Editable sources; fonts referenced by family name |
| `*.svg` | Built files with subset fonts embedded; do not edit by hand |
| `licenses/` | SIL Open Font License texts for the embedded fonts |

## Build

```bash
# once: fetch the fonts (not committed) into a scratch folder
npm install --ignore-scripts @fontsource/ibm-plex-sans @fontsource/ibm-plex-mono
pip install fonttools brotli

python3 scripts/build-assets.py --fonts node_modules/@fontsource
```

## Visual language

Tokens and the list of avoided patterns are defined in [`PLAN.md` Section 16](../PLAN.md#16-ui-sketches-v01). In short: a formal technical-documentation style with white and light-grey surfaces, thin neutral borders, one blue accent for the Permission Engine and primary actions, status colours only for state, IBM Plex Sans for text and IBM Plex Mono for data. All text in graphics is English. No gradients, glows or glass effects.

## Fonts

IBM Plex Sans and IBM Plex Mono are licensed under the SIL Open Font License 1.1; see `licenses/`. The Instrument and Geist licence files remain from earlier versions of the graphics.
