/**
 * AI 风格配置
 * 所有艺术风格的 ID、名称、预览图、生成 Prompt 在此维护
 */

export interface StyleConfig {
  id: string;
  name: string;
  /** 风格预览图路径 */
  image: string;
  /** 传给 Gemini 的生成 Prompt */
  prompt: string;
}

export const STYLES: StyleConfig[] = [
  {
    id: "ghibli",
    name: "Ghibli",
    image: "/styles/Ghibli.webp",
    prompt: `
      Create a 3x3 grid of lego-style pixel art emoticon stickers based on the provided portrait.

Character consistency:
- same face, same identity
- Asian toddler girl
- two pigtails
- black and grey plaid headband with red polka-dot bow
- pink hooded jacket

Style:
- retro pixel art
- lego-like blocky style
- limited color palette

Each sticker:
- thick white outline
- black background
- golden-yellow label with white pixel font

Expressions and labels (exact text):

Row 1:
Whatever – eye-roll
Voy! – celebrating with stars
Heh – wink

Row 2:
No way! – shocked
Aww – cute with hearts
Bpo-hbo – crying with big blue tears

Row 3:
Meh... – bored with cloud
So touched – happy tears
Colebrate! – jumping with confetti

Important:
- exact spelling required
- consistent character across all panels
- all effects in pixel style
- no realistic rendering
      `,
  },
  {
    id: "pixar",
    name: "Pixar 3D",
    image: "/styles/Pixar3D.webp",
    prompt:
      "Transform this image in Pixar 3D animation style, vibrant colors, expressive characters, cinematic lighting, high quality 3D render",
  },
  {
    id: "pixel",
    name: "Pixel Art",
    image: "/styles/PixelArt.webp",
    prompt:
      "Convert this image to pixel art style, 8-bit retro gaming aesthetic, pixelated details, classic video game look",
  },
  {
    id: "clay",
    name: "Clay",
    image: "/styles/Clay.webp",
    prompt:
      "Transform this image into clay animation style, stop-motion claymation look, textured surfaces, 3D clay sculpture",
  },
  {
    id: "comic",
    name: "Retro Comic",
    image: "/styles/RetroComic.webp",
    prompt:
      "Transform this image in retro comic book style, bold ink outlines, halftone dots, vintage Marvel/DC superhero aesthetic",
  },
  {
    id: "watercolor",
    name: "Soothing Watercolor",
    image: "/styles/SoothingWatercolor.webp",
    prompt:
      "Transform this image in soft watercolor painting style, gentle brush strokes, pastel colors, dreamy peaceful atmosphere",
  },
  {
    id: "vaporwave",
    name: "Vaporwave",
    image: "/styles/VaporwaveMemphisPop.webp",
    prompt:
      "Transform this image in vaporwave aesthetic, neon pink and cyan colors, retrofuturistic 80s synthwave style, palm trees, grids",
  },
  {
    id: "cyberpunk",
    name: "Neon Cyberpunk",
    image: "/styles/Neon_Cyberpunk.webp",
    prompt:
      "Transform this image in cyberpunk style, neon lights, futuristic cityscape, high-tech dystopian atmosphere, rain, reflections",
  },
];

/** 根据 ID 查找风格配置 */
export function getStyleById(id: string): StyleConfig | undefined {
  return STYLES.find((s) => s.id === id);
}
