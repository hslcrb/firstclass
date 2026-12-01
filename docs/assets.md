# Portal clay assets

Created 2026-12-01 with the built-in `image_gen` tool, following the `imagegen` skill. These are original AI-generated raster assets for the firstclass portal; no reference image or external stock asset was used. The generator returned 1254 × 1254 PNG files with actual alpha transparency. ImageMagick resized and encoded the selected outputs as WebP (quality 90, lossless alpha); no compositing, recoloring, or generated-background replacement was applied to the deliverables.

| File                                       | Size      |  Bytes | Intended use                                            |
| ------------------------------------------ | --------- | -----: | ------------------------------------------------------- |
| `assets/portal/clay-folder-group.webp`     | 640 × 640 | 29,048 | Decorative hero ornament, about 180–240 CSS pixels wide |
| `assets/portal/clay-assistant-bubble.webp` | 256 × 256 |  6,662 | Assistant entry point, about 48–100 CSS pixels wide     |

Both outputs were visually reviewed. Alpha channels span fully transparent to fully opaque. Provide an empty `alt` when the surrounding interface already names their purpose; these are decorative imagery rather than status or navigation labels.

## Generation prompt: folder group

```text
Use case: stylized-concept
Asset type: transparent raster ornament for a Korean project workspace portal hero, displayed around 180–240 CSS pixels wide alongside a large headline.
Primary request: a compact elegant grouping of three tangible matte clay objects floating together: one softly inflated warm-ivory open file folder, one smaller periwinkle and ultramarine four-point sparkle, and one small warm apricot-coral sphere. The file folder is the dominant central form, with one thick rounded ivory document peeking out. The sparkle floats just above and to the right, and the small sphere lower to the left, with deliberate air gaps and distinct silhouettes.
Scene/backdrop: genuinely transparent background, isolated objects only, alpha transparency. No floor, no backdrop, no enclosing panel. Any shadows should be only soft local ambient occlusion on the objects themselves.
Style/medium: premium sculptural 3D clay rendering, tactility like hand-shaped soft polymer clay, softly rounded inflated forms, slight finger-softness and subtle surface irregularity, extremely clean studio finish.
Composition/framing: orthographic three-quarter front view, balanced compact asymmetrical arrangement, all objects fully inside a square frame, generous 12% clear margin, strong dimensional depth. Large simple forms must remain immediately legible at small UI sizes.
Lighting/mood: broad soft upper-left studio lighting, gentle soft-edged shading, bright but substantial, elegant calm optimism.
Color palette: warm white folder, gently saturated periwinkle with ultramarine shading on the sparkle, muted apricot coral sphere. Folder should be warm ivory, never yellow.
Constraints: no text, no glyphs, no logos, no watermark, no faces, no robot, no eyes, no emoji, no border, no rectangular background, no glow. Exactly three main objects, no decorative extras.
```

## Generation prompt: assistant bubble

```text
Use case: stylized-concept
Asset type: small premium assistant icon for a Korean project workspace web portal, transparent PNG.
Primary request: one single softly inflated periwinkle blue sculptural speech bubble, with one small warm-white four-point sparkle embossed on its front. The chat bubble is a smooth rounded square form with a short soft tapered tail on its lower left. The white sparkle sits centered on the face, like a little inlaid clay piece, with four gracefully curved points. No other objects.
Scene/backdrop: real transparent alpha background; only isolated chat-bubble sculpture. No floor or background panel. No backdrop gradient or cast shadow rectangle.
Style/medium: tactile matte hand-shaped polymer clay, tiny finger-soft surface irregularities, polished premium 3D studio rendering, charming and quietly confident, not cartoonish.
Composition/framing: orthographic three-quarter front view, sculpture tilted very slightly clockwise, clean strong silhouette, all edges fully visible, shape fills 75 percent of a square canvas, wide clear transparent margins. Must remain crisp and identifiable at 48–100 CSS pixels.
Lighting/mood: broad soft upper-left studio light, dimensional ultramarine blue shading on the lower-right thickness, soft ivory highlight on sparkle.
Color palette: softly luminous periwinkle blue with rich ultramarine shading; warm white sparkle.
Constraints: no text, no letters, no faces, no eyes, no robot, no emoji, no logos, no watermark, no decorative extras, no glass, no border, no rectangular backdrop.
```

## Actual project previews

The three card images are captures of the actual user-provided project destinations, inspected in the connected browser on 2026-12-01. They are not generated project mockups. The digital twin capture was taken after the real city scene finished loading. The JPEG captures were resized and encoded as WebP; the site content itself was not edited.

| File                   | Captured source                        |
| ---------------------- | -------------------------------------- |
| `project-detail.webp`  | https://first.sangse.rhee.life/        |
| `project-renewal.webp` | https://renewsejongpac.rhee.life/      |
| `project-twin.webp`    | https://live.renewsejongpac.rhee.life/ |
