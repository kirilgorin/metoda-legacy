# Background tiles

The PNGs in this folder are local copies of the original repeating textures or local wall samples.

- [Ribo Zone background gallery](https://ribo.zone/free/graphics/backgrounds):
  [x2.png](https://ribo.zone/free/graphics/bg/x2.png),
  [binarydark.png](https://ribo.zone/free/graphics/bg/binarydark.png),
  [gingham.png](https://ribo.zone/free/graphics/bg/gingham.png).
  - Bayer Dark (previously labelled Ribo) uses the existing SVG traced from Ribo Zone’s Bayer tiles,
    including [bayerdark.png](https://ribo.zone/free/graphics/bg/bayerdark.png).
  - X2 and Gingham map lighter and darker pixels to paper and ink. Gingham keeps its original
    transparency and uses a base mixed from the same two colors so both sets of cells stay visible.
    Binary Dark uses the color opposite the selected base.
- [Shley Tree 1](https://www.transparenttextures.com/shley-tree-1.html)
  by Derek Ramsey, via Transparent Textures ([original PNG](https://www.transparenttextures.com/patterns/shley-tree-1.png)).
- [Twin Peaks Red Room Floor Pattern](https://codepen.io/jruel/pen/YzKmzrL) by jruel,
  redrawn locally as a seamless SVG mask. The zigzags use ink over a paper background.
- `wide-wall-texture.png` and `quadruple-wall-texture.png`: local samples taken from the wall in the
  photograph accompanying the Sunflowers entry page. Originally committed under
  `features/wall-texture/` in `29bc3a0`; moved to these names without altering the PNGs. Kept as source assets, not as selectable presets.

The X2 and Gingham ink/paper masks derive from those original PNGs, splitting by red-channel value (59 and 128 respectively) and preserving each original alpha.
