// Median-cut reference: Pillow's Quant.c (not a runtime dependency).
// https://github.com/python-pillow/Pillow/blob/main/src/libImaging/Quant.c
// Independently implemented here: take representative sampled RGBs rather than the synthetic centers.
function photoPalette(image, limit) {
  const size = Math.min(1, 64 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * size));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * size));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const samples = new Map();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 16) continue;
    const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
    let color = samples.get(key);
    if (!color) samples.set(key, color = {rgb, weight: 0});
    color.weight += pixels[i + 3];
  }
  if (!samples.size) return [];
  function bucket(colors) {
    const min = [255, 255, 255], max = [0, 0, 0];
    let weight = 0;
    for (const color of colors) {
      weight += color.weight;
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], color.rgb[k]);
        max[k] = Math.max(max[k], color.rgb[k]);
      }
    }
    const ranges = max.map((value, k) => value - min[k]);
    const axis = ranges.indexOf(Math.max(...ranges));
    return {colors, weight, axis, score: ranges[axis] * weight};
  }
  const buckets = [bucket([...samples.values()])];
  while (buckets.length < limit) {
    buckets.sort((a, b) => b.score - a.score);
    const {colors, axis, weight, score} = buckets[0];
    if (!score) break;
    colors.sort((a, b) => a.rgb[axis] - b.rgb[axis]);
    let split = 1, left = colors[0].weight;
    while (split < colors.length - 1 && left < weight / 2) left += colors[split++].weight;
    buckets.splice(0, 1, bucket(colors.slice(0, split)), bucket(colors.slice(split)));
  }
  return buckets.map(({colors, weight}) => {
    const center = [0, 0, 0];
    for (const color of colors) color.rgb.forEach((value, k) => { center[k] += value * color.weight / weight; });
    let nearest = colors[0].rgb, best = Infinity;
    for (const {rgb} of colors) {
      const distance = rgb.reduce((sum, value, k) => sum + (value - center[k]) ** 2, 0);
      if (distance < best) { best = distance; nearest = rgb; }
    }
    return "#" + nearest.map(value => value.toString(16).padStart(2, "0")).join("");
  });
}
