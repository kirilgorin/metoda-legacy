// The PNG keeps its original nine slices. Paint the page's canvas only
// from the inside of each repeating side slice to the first pixel of the ornament.
// Related open-source implementation (found afterwards; no code reused):
// AOSP aapt2's getOutline scans alpha along central axes to estimate 9-patch bounds.
// https://android.googlesource.com/platform/frameworks/base/+/38159ce/tools/aapt2/compile/Png.cpp#890
// This demo instead scans each row or column of the repeating side slices to lay down canvas.
// Canvas compositing reference: https://html.spec.whatwg.org/multipage/canvas.html#compositing
function makeThinFrame(image, slice, {ink, surface, corners, style}) {
  const tile = document.createElement("canvas");
  const w = tile.width = image.naturalWidth;
  const h = tile.height = image.naturalHeight;
  const ctx = tile.getContext("2d");
  ctx.drawImage(image, 0, 0);

  const values = slice.replace(/\bfill\b/, "").trim().split(/\s+/).map(Number);
  const [top, right = top, bottom = top, left = right] = values;
  if (surface && left + right < w && top + bottom < h) {
    const source = ctx.getImageData(0, 0, w, h);
    const hex = surface.slice(1);
    const rgb = (hex.length === 3 ? [...hex].map(ch => ch.repeat(2)) : hex.match(/../g))
      .map(channel => parseInt(channel, 16));
    const paint = [...rgb, 255];
    if (style === "cake") {
      fillCakeInterior(source, paint);
      ctx.putImageData(source, 0, 0);
      return tile.toDataURL("image/png");
    }

    const under = ctx.createImageData(w, h);

    // Each ray is ordered from the page interior towards the outside.
    // Where a whole ray is transparent (e.g. between two dots), interpolate
    // the contour across the opening; side tiles repeat, so wrap at their ends.
    function backRays(rays, bridgeOpenings = true) {
      const depths = rays.map(ray => ray.findIndex(p => source.data[p * 4 + 3] !== 0));
      const hits = depths.flatMap((d, i) => d < 0 ? [] : [i]);
      if (!hits.length) return;
      let next = 0;
      for (let i = 0; i < rays.length; i++) {
        while (next < hits.length && hits[next] < i) next++;
        let depth = depths[i];
        if (depth < 0) {
          if (!bridgeOpenings) continue;
          const n = rays.length;
          const lo = hits[next - 1] ?? (hits.at(-1) - n);
          const hi = hits[next] ?? (hits[0] + n);
          const a = depths[(lo + n) % n], b = depths[hi % n];
          depth = Math.round(a + (b - a) * (i - lo) / (hi - lo));
        }
        for (const p of rays[i].slice(0, depth + 1)) under.data.set(paint, p * 4);
      }
    }

    const range = n => Array.from({length: n}, (_, i) => i);
    const pixel = (x, y) => y * w + x;
    backRays(range(w - left - right).map(i => range(top).map(d => pixel(left + i, top - 1 - d))));
    backRays(range(h - top - bottom).map(i => range(right).map(d => pixel(w - right + d, top + i))));
    // Keep the open slots between Barcode's bottom bars free of canvas.
    backRays(range(w - left - right).map(i => range(bottom).map(d => pixel(left + i, h - bottom + d))),
      style !== "barcode");
    backRays(range(h - top - bottom).map(i => range(left).map(d => pixel(left - 1 - d, top + i))));

    // Corner guides are explicitly drawn for each frame. Rasterize the
    // polygon without antialiasing and only back empty source pixels.
    if (corners) {
      const guides = typeof corners[0]?.[0] === "number" ? Array(4).fill(corners) : corners;
      function backCorner(guide, cw, ch, reflectX, reflectY) {
        if (!guide) return;
        const path = [...guide, [7, 7]];
        function inside(x, y) {
          let pointInside = false;
          for (let i = 0, prev = path.length - 1; i < path.length; prev = i++) {
            const [ix, iy] = path[i], [px, py] = path[prev];
            if ((iy > y) !== (py > y) && x > ix + (px - ix) * (y - iy) / (py - iy)) {
              pointInside = !pointInside;
            }
          }
          return pointInside;
        }
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
          const p = pixel(reflectX ? w - 1 - x : x, reflectY ? h - 1 - y : y) * 4;
          if (!source.data[p + 3] && inside((x + .5) * 7 / cw, (y + .5) * 7 / ch)) {
            under.data.set(paint, p);
          }
        }
      }
      backCorner(guides[0], left, top, false, false);
      backCorner(guides[1], right, top, true, false);
      backCorner(guides[2], right, bottom, true, true);
      backCorner(guides[3], left, bottom, false, true);
    }

    if (ink) {
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = ink;
      ctx.fillRect(0, 0, w, h);
    }
    const backing = document.createElement("canvas");
    backing.width = w;
    backing.height = h;
    backing.getContext("2d").putImageData(under, 0, 0);
    ctx.globalCompositeOperation = "destination-over";
    ctx.drawImage(backing, 0, 0);
  } else if (ink) {
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, w, h);
  }
  return tile.toDataURL("image/png");
}

// Cake only. Inspired by Pillow's four-neighbor ImageDraw.floodfill (no code
// copied, MIT-CMU license): https://pillow.readthedocs.io/en/stable/_modules/PIL/ImageDraw.html#floodfill
// Visit transparent pixels connected to the outside, then color their complement.
function fillCakeInterior({width, height, data}, paint) {
  const outside = new Uint8Array(width * height);
  const frontier = [];
  function visit(x, y) {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const pixel = y * width + x;
    if (outside[pixel] || data[pixel * 4 + 3]) return;
    outside[pixel] = 1;
    frontier.push(pixel);
  }
  for (let x = 0; x < width; x++) {
    visit(x, 0);
    visit(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    visit(0, y);
    visit(width - 1, y);
  }
  for (let i = 0; i < frontier.length; i++) {
    const x = frontier[i] % width;
    const y = Math.floor(frontier[i] / width);
    visit(x - 1, y);
    visit(x + 1, y);
    visit(x, y - 1);
    visit(x, y + 1);
  }
  for (let pixel = 0; pixel < outside.length; pixel++) {
    if (!outside[pixel] && !data[pixel * 4 + 3]) data.set(paint, pixel * 4);
  }
}


// The configurator and standalone pages apply the same palette and guides.
function makeStyledThinFrame(image, slice, {style, ink, canvas, originalColor}) {
  return makeThinFrame(image, slice, {
    style,
    ink: originalColor ? null : ink,
    surface: slice.includes("fill") ? null : canvas,
    corners: Object.hasOwn(frameCornerGuides, style) ? frameCornerGuides[style] : null
  });
}
