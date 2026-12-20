// 本番と同じ方法で「お題（ブリーフ）」を組み立てる。
// 技法 × モチーフ × 配色 × 明るさ × 構図 × タッチ反応 の表から、直近の作品と重ならないようにコードで選ぶ。
// 選んだ技法には向いている描画方式の候補があるが、最終的な描画方式はモデルが選ぶ。

export const TECHNIQUES = [
  { id: "flow-field", text: "particles advected by a noise flow field, leaving fading trails", renderers: ["p5"] },
  { id: "metaballs", text: "soft metaballs / blobby shapes drawn as layered contours on a low-resolution grid", renderers: ["p5"] },
  { id: "reaction-diffusion", text: "reaction-diffusion (Gray-Scott) pattern on a low-resolution grid", renderers: ["p5"] },
  { id: "voronoi", text: "Voronoi cells that drift and re-tessellate", renderers: ["p5"] },
  { id: "instanced-grid-3d", text: "a field of many instanced 3D objects (columns, tiles or petals) with lighting", renderers: ["three"] },
  { id: "terrain-3d", text: "a slowly scrolling low-poly 3D landscape or ocean surface", renderers: ["three"] },
  { id: "point-cloud-3d", text: "a 3D point cloud or particle nebula seen with a slowly drifting camera", renderers: ["three"] },
  { id: "floating-forms-3d", text: "a few large, softly lit 3D geometric forms floating and rotating", renderers: ["three"] },
  { id: "circle-packing", text: "growing circle packing", renderers: ["p5"] },
  { id: "recursive-subdivision", text: "recursive rectangle or triangle subdivision (Mondrian / origami-like)", renderers: ["p5"] },
  { id: "l-system", text: "branching growth (L-system or space colonization) that grows and withers", renderers: ["p5"] },
  { id: "cellular-automata", text: "cellular automata (life-like or cyclic) rendered as soft colored cells", renderers: ["p5"] },
  { id: "spring-mesh", text: "a spring-mass mesh / cloth that can be pushed and plucked", renderers: ["p5", "three"] },
  { id: "string-harmonics", text: "vibrating strings / harmonic lines stretched across the width", renderers: ["p5"] },
  { id: "lissajous-orbits", text: "orbits, Lissajous curves and phase-shifted pendulums", renderers: ["p5", "three"] },
  { id: "stipple-halftone", text: "halftone / stippled dots driven by an invisible moving image of noise", renderers: ["p5"] },
  { id: "contour-lines", text: "topographic contour lines (marching squares) of a moving height field", renderers: ["p5"] },
  { id: "boids", text: "flocking boids or fish schools", renderers: ["p5", "three"] },
  { id: "kaleidoscope", text: "kaleidoscopic mirrored symmetry", renderers: ["p5"] },
  { id: "weave-pattern", text: "woven threads / textile pattern that warps", renderers: ["p5"] },
  { id: "light-rays", text: "light shafts or caustics on a surface", renderers: ["three", "p5"] },
  { id: "sand-dunes", text: "sand grains, dunes and wind ripples", renderers: ["p5"] },
  // 2026-12 追加
  { id: "truchet-tiles", text: "Truchet tiles (arcs or diagonals) that flip and re-connect into long paths", renderers: ["p5"] },
  { id: "moire-interference", text: "wave interference and moiré from overlapping line or ring patterns", renderers: ["p5"] },
  { id: "geometric-lattice", text: "a geometric lattice pattern (kumiko / asanoha / Islamic star grid) that folds and shifts", renderers: ["p5"] },
  { id: "op-art-rings", text: "op-art concentric rings or stripes that bend and pulse", renderers: ["p5"] },
  { id: "crystal-growth", text: "crystal or frost growth (diffusion-limited aggregation on a coarse grid)", renderers: ["p5"] },
  { id: "physarum", text: "slime-mold (physarum) agents laying and following trails on a low-resolution grid", renderers: ["p5"] },
  { id: "bubbles-foam", text: "soap bubbles and foam that merge, wobble and pop", renderers: ["p5", "three"] },
  { id: "brush-strokes", text: "sumi-e ink brush strokes that are drawn, bleed slightly and fade", renderers: ["p5"] },
  { id: "paper-layers", text: "stacked paper cut-out layers with soft shadows and parallax", renderers: ["p5", "three"] },
  { id: "constellation-network", text: "points linked by lines into a slowly changing constellation network (plexus)", renderers: ["p5", "three"] },
  { id: "ribbon-trails-3d", text: "3D ribbons or tubes trailing through space and twisting", renderers: ["three"] },
  { id: "voxel-city-3d", text: "a small voxel or block city / landscape that builds itself", renderers: ["three"] },
  { id: "crystal-forms-3d", text: "faceted low-poly crystals or gems catching light", renderers: ["three"] },
  { id: "wave-spheres-3d", text: "rows of spheres or bars rising and falling like a wave", renderers: ["three"] },
  { id: "pendulum-wave", text: "a pendulum wave: a row of pendulums with slightly different periods", renderers: ["p5", "three"] },
  // 2026-12 追加：だまし絵・トリックアート
  { id: "tessellation-metamorphosis", text: "an Escher-like tessellation whose tiles gradually morph into other shapes or creatures across the width", renderers: ["p5"] },
  { id: "impossible-figures", text: "impossible figures (Penrose triangle, endless staircase, impossible cubes) drawn in isometric projection", renderers: ["p5", "three"] },
  { id: "motion-illusion", text: "an optical motion illusion (peripheral drift, café-wall or Ouchi-style pattern) that seems to move while it is still", renderers: ["p5"] },
  { id: "anamorphic-depth", text: "a flat pattern that reads as deep 3D space (forced perspective, ambiguous cube or reversible depth)", renderers: ["p5", "three"] },
  // 2026-12 追加：数学・物理のアート
  { id: "julia-mandelbrot", text: "a Mandelbrot or Julia set fractal computed progressively on a low-resolution buffer and scaled up", renderers: ["p5"] },
  { id: "strange-attractor", text: "a strange attractor (Clifford, de Jong or Lorenz) accumulated as a soft density map", renderers: ["p5", "three"] },
  { id: "fourier-epicycles", text: "Fourier epicycles: chains of rotating circles whose tips trace a figure", renderers: ["p5"] },
  { id: "chladni-plate", text: "Chladni plate patterns: sand gathering on the nodal lines of a vibrating plate", renderers: ["p5"] },
  { id: "phyllotaxis", text: "phyllotaxis spirals and the golden angle (sunflower seeds, pine cones)", renderers: ["p5", "three"] },
  { id: "double-pendulum-chaos", text: "chaotic double pendulums whose tips leave long trails", renderers: ["p5"] },
  { id: "hyperbolic-tiling", text: "a hyperbolic tiling in a Poincaré disk or band model", renderers: ["p5"] },
  // 2026-12 追加：風景画
  { id: "layered-landscape", text: "a generative landscape painting: layered mountain ridges or hills with atmospheric perspective, sky and weather", renderers: ["p5", "three"] },
  { id: "seascape", text: "a generative seascape: horizon, waves, light on the water, clouds and passing time of day", renderers: ["p5", "three"] },
  { id: "woodblock-landscape", text: "a landscape in the style of a Japanese woodblock print (flat color areas, bold outlines, stylized waves, clouds and mist)", renderers: ["p5"] },
];

export const MOTIFS = [
  "winter morning mist over a lake", "a city at night seen from far away", "tide pools and small sea creatures",
  "aurora over snowfields", "paper cut-outs and folded paper", "a Japanese garden with raked gravel",
  "deep ocean bioluminescence", "autumn leaves and wind", "stained glass in a quiet chapel", "desert at dusk",
  "rain on a window", "a field of dandelion seeds", "a bustling ant colony", "planets and orbital mechanics",
  "a koi pond", "embroidery and stitches", "neon signs reflected on wet asphalt", "a bamboo forest",
  "microscopic cells and plankton", "fireworks over a river", "a quiet library with dust in the light",
  "snowflakes and ice crystals", "a coral reef", "a mountain range at sunrise",
  // 2026-12 追加
  "a persimmon tree in late autumn", "laundry drying in a sunny breeze", "a tea ceremony and rising steam",
  "an old train station clock", "a rice field after harvest", "migrating birds over the sea at noon",
  "a ceramic glaze kiln", "morning market fruit stalls", "a lighthouse on a calm day", "origami cranes",
  "kites in a blue sky", "a woodblock print of waves",
];

export const PALETTES = [
  "indigo and off-white with one vermilion accent (Japanese traditional)", "pastel risograph pinks, mint and cream",
  "deep navy with gold accents", "monochrome charcoal with a single acid-green accent", "warm terracotta, ochre and sand",
  "electric cyan and magenta on near-black", "muted Scandinavian greys, sage and soft blue", "sunset coral, peach and violet",
  "forest greens with mossy highlights", "ice blue, white and silver", "Bauhaus primaries on cream",
  "bioluminescent teal and violet on black", "sepia and faded paper tones", "candy-bright saturated hues on white",
  // 2026-12 追加（明るい配色を多めに）
  "washi paper white with sumi black and one persimmon orange", "soft watercolor blues and greens on warm white",
  "clear noon sky blue, cloud white and sunflower yellow", "matcha green, cream and dark brown",
  "lavender, lilac and pale gold on off-white", "kraft paper brown with black and white ink",
  "mint, coral and navy (retro travel poster)", "pale celadon and porcelain white with cobalt blue",
  "autumn maple red, mustard and bark brown on beige", "rose quartz, dusty pink and grey on light grey",
];

// 明るさ：暗い作品に偏らないよう、ほぼ 3 分の 1 ずつ割り振る
export const TONES = [
  { id: "light", text: "LIGHT: a bright, light background (paper, sky, sand, pale color; background lightness above ~80%), darker marks on top. Do not use a dark or black background." },
  { id: "mid", text: "MID-TONE: a medium-light colored background (a clear color, not black and not near-white), with both lighter and darker elements." },
  { id: "dark", text: "DARK: a dark background with luminous or light elements." },
];

export const COMPOSITIONS = [
  "a horizon band: a strong horizontal division (land/sky, water line) across the whole width",
  "one hero: a single large central subject with calm space on both sides",
  "a left-to-right journey: the eye travels across the width, things flow or change from one end to the other",
  "generous empty space: few elements, most of the canvas left quiet (ma), placed off-center",
  "an all-over pattern: an even field that fills the whole canvas edge to edge",
  // "islands"（かたまりを横に並べる）は、同じものを等間隔に並べる作品ばかりになるので外した（2026-12-13）
  "layers in depth: foreground, middle and background planes that move at different speeds",
  "vertical rhythm: many vertical elements (columns, stems, threads) repeated along the width",
];

export const INTERACTIONS = [
  "gather: things are attracted to each finger and orbit it", "repel: things flee and part around each finger",
  "ripple: rings and waves spread from each touch and interfere", "paint: dragging paints or carves the piece",
  "bloom: touching grows or blossoms something new at the finger", "shatter: touching breaks things apart, which slowly reassemble",
  "gravity well: fingers bend space and paths around them", "time warp: the area near a finger speeds up, slows or rewinds",
  "infect: a color or state spreads outward from the touch", "twist: the piece swirls and rotates around the finger",
  "lens: a magnifying or distorting lens follows the finger", "pluck: fingers pull and release elastic things that oscillate",
];


// 明るさと合わない組み合わせを避けるための目印（配色・モチーフの文字列 → 使える明るさ）
const DARK_ONLY = /on black|near-black|bioluminescen|at night|neon signs|fireworks|aurora|deep navy/;
const NOT_DARK = /on white|on cream|off-white|on warm white|on light grey|on beige|washi|kraft|noon|sunny|blue sky|morning market|porcelain|pastel/;
function toneOk(text, tone) {
  if (DARK_ONLY.test(text)) return tone === "dark";
  if (NOT_DARK.test(text)) return tone !== "dark";
  return true;
}

// mulberry32：シードから再現可能な乱数
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seasonOf(date) {
  const m = date.getMonth() + 1;
  return m <= 2 || m === 12 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "autumn";
}

/**
 * お題を組み立てる。dates（公開日の配列、古い順）を渡すと、その件数ぶん作り、季節は公開日から決める。
 * recent: 直近の作品 [{title, technique, techniqueId, palette}]（新しい順）。techniqueId が直近 avoidN 件と同じ技法は選ばない。
 * 同じ技法は 1 回の中で maxPerTech 回まで（使われていない技法を優先）。同じ技法の 2 回目は明るさを変える。
 */
// toneStart: 明るさを TONES[toneStart] から順に割り振る（1日1作で毎日呼ぶとき、日付から決めて明るさを日替わりにする）
export function makeBriefs({ n, seed, date = new Date(), dates = null, recent = [], avoidN = 10, maxPerTech = 2, toneStart = null }) {
  const rand = rng(seed);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const days = dates || Array.from({ length: n }, () => date);
  const avoid = new Set(recent.slice(0, avoidN).map((r) => r.techniqueId).filter(Boolean));
  const techCount = {}, techTones = {};
  const usedMotif = new Set(), usedPalette = new Set(), usedInter = new Set(), usedComp = new Set();
  // 明るさは均等に割り振ってから混ぜる
  const tones = days.map((_, i) => TONES[((toneStart ?? 0) + i) % TONES.length]);
  if (toneStart === null) for (let i = tones.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [tones[i], tones[j]] = [tones[j], tones[i]]; }
  const free = (arr, used, tone) => { const fit = arr.filter((x) => !tone || toneOk(x, tone)); let c = fit.filter((x) => !used.has(x)); if (!c.length) c = fit; const v = pick(c); used.add(v); return v; };
  const briefs = [];
  days.forEach((d, i) => {
    const ok = TECHNIQUES.filter((t) => !avoid.has(t.id) && (techCount[t.id] || 0) < maxPerTech);
    const least = Math.min(...ok.map((t) => techCount[t.id] || 0));
    const tech = pick(ok.filter((t) => (techCount[t.id] || 0) === least));
    techCount[tech.id] = (techCount[tech.id] || 0) + 1;
    let tone = tones[i];
    const prev = techTones[tech.id];
    if (prev && prev === tone.id) {
      // 同じ技法の 2 回目は別の明るさにする（後ろの割り当てと入れ替える）
      const k = tones.findIndex((t, x) => x > i && t.id !== prev);
      if (k > 0) { [tones[i], tones[k]] = [tones[k], tones[i]]; tone = tones[i]; }
    }
    techTones[tech.id] = tone.id;
    briefs.push({
      id: `${String(i + 1).padStart(2, "0")}-${tech.id}`,
      techniqueId: tech.id,
      technique: tech.text,
      suitableRenderers: tech.renderers,
      motif: free(MOTIFS, usedMotif, tone.id),
      palette: free(PALETTES, usedPalette, tone.id),
      tone: tone.id,
      toneText: tone.text,
      composition: free(COMPOSITIONS, usedComp),
      interaction: null, // タッチの反応はお題で決めず、テーマに合わせてモデルに考えさせる（2026-12-13）
      season: seasonOf(new Date(d)),
      date: new Date(new Date(d).getTime() + 9 * 3600000).toISOString().slice(0, 10), // 日本時間の日付
      slot: "daily",
    });
  });
  return briefs;
}

/** ブリーフと直近作品から、モデルに渡すユーザーメッセージを作る */
export function briefMessage(b, recent = []) {
  const lines = [
    b.slot === "daily" ? `Create the piece of the day (season: ${b.season}).` : "Create a new piece for today's " + b.slot + " slot (season: " + b.season + ").",
    "",
    "Starting point (interpret freely; the result must be your own clear idea):",
    `- Technique: ${b.technique}`,
    `- Motif / mood: ${b.motif}`,
    `- Palette direction: ${b.palette}`,
  ];
  if (b.toneText) lines.push(`- Brightness (follow this): ${b.toneText}`);
  if (b.composition) lines.push(`- Composition: ${b.composition}`);
  lines.push(
    b.interaction ? `- Touch response: ${b.interaction}` : "- Touch response: design it from this subject and technique (see Interaction).",
    `- Renderer: your choice. Well suited: ${b.suitableRenderers.join(" or ")}.`,
  );
  if (recent.length) {
    lines.push("", "Recently shown pieces (make yours clearly different in look, composition and touch response):");
    for (const r of recent.slice(0, 10)) lines.push(`- "${r.title}" — ${r.technique}${r.palette ? " — palette " + r.palette.slice(0, 4).join(" ") : ""}`);
  }
  return lines.join("\n");
}
