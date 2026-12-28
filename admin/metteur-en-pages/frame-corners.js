// Hand-traced inner edge guides, not part of the source artwork (see borders/SOURCE.md).
// Each polyline runs clockwise from the horizontal join (x = 7) to the
// vertical join (y = 7). The center-facing vertex (7, 7) closes the fill.
// All coordinates face the same way: (0, 0) is the outside corner, (7, 7)
// touches the content. The renderer mirrors the guide for each corner.
// Arrays list top-left, top-right, bottom-right, bottom-left. Null keeps
// an intentional opening; one guide may be reused on symmetric corners.
const frameCornerGuides = (() => {
  const elbow = (x, y) => [[7, y], [x, y], [x, 7]];
  const insetDiagonal = elbow(6.5, 6.5);
  const ouroJoin = [[7, 5.5], [6.4, 5.5], [5.5, 6.25], [5.5, 7]];
  const qrFinder = [[7, 5.5], [6.25, 5.5], [5.75, 6], [5.75, 7]];
  const box = [[7, 1], [1, 1], [1, 7]];
  const round = [[7, 1], [4, 1], [2, 2.5], [1.5, 4], [1.5, 7]];
  const goopA = [[7, 3.5], [6.4, 3.3], [5.9, 2.5], [3.7, 2.5], [2.8, 3.7], [3.9, 4.7], [5.4, 5.3], [4.5, 7]];
  const goopB = [[7, 4.5], [5.5, 5.3], [4.5, 3.7], [3.5, 2.4], [2.6, 3.5], [2.6, 5.8], [3.5, 7]];
  const holesLeft = [[7, 1], [3, 1], [3, 3.1], [2.2, 4.2], [2.7, 5.3], [2.5, 7]];
  const quote = [[7, 4.2], [5.6, 4.4], [5.7, 5.2], [4.4, 5.5], [4.4, 7]];
  const miriam = [[7, 2.9], [5.2, 1.8], [3.7, 1.8], [2, 3.2], [1.8, 5.2], [2.6, 7]];
  const broider7 = [[7, 2.6], [5.2, 2.6], [2.5, 5.2], [2.5, 7]];
  const bubble = [[7, 1], [4, 1], [2.1, 2.4], [1, 4.4], [1, 7]];
  const heart = [[7, 3], [6.3, 4.3], [3.6, 6.3], [2.5, 7]];
  const riddleV = [[7, 1.9], [4.6, 1.9], [4.6, 5.8], [2, 5.8], [2, 7]];
  const riddleH = [[7, 2.4], [4.9, 2.4], [4.9, 4.7], [1.6, 4.7], [1.6, 7]];
  return {
    goop: [goopA, goopB, goopA, goopB],
    awawa: [holesLeft, box, box, holesLeft],
    journal: [
      elbow(3.5, .5),
      [[7, .5], [6.3, .5], [5.5, 1.5], [5.5, 7]],
      elbow(5.5, 5.5),
      [[7, 5.5], [3.7, 5.5], [2.5, 6], [2.5, 7]],
    ],
    ouroboros: [ouroJoin, insetDiagonal, ouroJoin, ouroJoin],
    stamp: insetDiagonal,
    "i-like-people": [
      [[7, 5.5], [5.5, 5.5], [4.5, 4.5], [2.5, 4.5], [2.5, 7]],
      [[7, 5.5], [4.5, 5.5], [3, 5], [2.5, 7]],
      [[7, 4.5], [4, 4.5], [3.5, 5.5], [2.5, 7]],
      [[7, 5.5], [4.5, 5.5], [3.5, 6.5], [2.5, 7]],
    ],
    notebook: [
      elbow(3.5, .5),
      [[7, .5], [4.5, .5], [2.5, 2.5], [2.5, 7]],
      [[7, .5], [4.5, .5], [2.5, 2.5], [2.5, 7]],
      elbow(3.5, .5),
    ],
    sticky: [[[7, 3.5], [6.5, 3.5], [6.5, 6.5], [3.5, 6.5], [3.5, 7]], elbow(3.5, 3.5), elbow(3.5, 3.5), elbow(3.5, 3.5)],
    "3d-button": [
      [[7, .5], [2.5, .5], [.5, 2.5], [.5, 7]],
      [[7, .5], [2.5, .5], [1.5, 2.5], [1.5, 7]],
      [[7, 1.5], [3, 1.5], [1.5, 2.5], [1.5, 7]],
      elbow(.5, 1.5),
    ],
    mmmmashooonka: [
      [[7, 1.5], [6.5, 1.5], [3.5, 4.5], [1.5, 7]],
      [[7, 1.5], [6.5, 1.5], [3.5, 4.5], [1.5, 7]],
      [[7, 5.5], [5.5, 5.5], [4, 2.5], [3.5, 1.5], [1.5, 7]],
      [[7, 5.5], [5.5, 5.5], [4, 2.5], [3.5, 1.5], [1.5, 7]],
    ],
    frame: box,
    barcode: [elbow(6.5, .5), elbow(6.5, .5), insetDiagonal, insetDiagonal],
    "scan-it": [qrFinder, [[7, 6.25], [6.25, 6.25], [5.75, 7]], [[7, 6.5], [6.5, 6.5], [5.5, 6], [5.5, 7]], qrFinder],
    quote: [quote, null, quote, null],
    "a-frame-inside-cube": insetDiagonal,
    miriam,
    "broider-7": [broider7, broider7, broider7, [[7, 2.5], [5, 1.5], [3, 1.5], [2.5, 3.7], [2.7, 7]]],
    nick: [elbow(.5, 6.5), insetDiagonal, elbow(.5, 6.5), elbow(.5, 6.5)],
    papavoi: elbow(4.5, 4.5),
    cube: [elbow(.5, 6.5), insetDiagonal, elbow(6.5, .5), elbow(.5, .5)],
    bubble: [bubble, bubble, [[7, 1], [3.5, 1], [1.7, 2], [1.1, 4.5], [1.1, 7]], bubble],
    "popup-in-popup-in-popup-mac": [elbow(5.5, 6.5), insetDiagonal, elbow(6.5, 5.5), [[7, 5.5], [5.5, 5.5], [5.5, 7]]],
    "another-window": [elbow(1.5, 5.5), elbow(1.5, 5.5), elbow(1.5, 1.5), elbow(1.5, 1.5)],
    "laundry-lint": [
      [[7, 4.5], [5.5, 4.5], [4.5, 5.5], [4.5, 7]],
      [[7, 4.5], [5.5, 4.5], [4.5, 5.5], [4.5, 7]],
      [[7, 5.5], [5.5, 5.5], [4.5, 6.5], [4.5, 7]],
      [[7, 5.5], [5.5, 5.5], [4.5, 6.5], [4.5, 7]],
    ],
    heartbutt: heart,
    riddleme: [riddleV, riddleH, riddleV, riddleH],
    imadeathing: insetDiagonal,
    kitten: [
      [[7, 4.5], [5.6, 4.5], [5.6, 1.5], [1.8, 1.5], [.5, 2.5], [.5, 7]],
      [[7, 4.5], [4.5, 4.5], [3.2, 3.5], [1.25, 3.5], [.5, 4.5], [.5, 7]],
      [[7, 2.5], [6.4, 2.5], [5.5, 3.5], [3.5, 2.5], [1.5, 3.5], [.5, 6.5], [.5, 7]],
      [[7, 3.5], [5.6, 3.5], [4.5, 2.5], [2.5, 2.5], [.5, 6.5], [.5, 7]],
    ],
    daeva: [elbow(2, 2), elbow(2, 2), elbow(2, 6), elbow(2, 6)],
    ditherish: insetDiagonal
  };
})();
