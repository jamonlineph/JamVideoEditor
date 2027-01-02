# Edits parity: catalog checklist

Companion to [EDITS-PARITY-PLAN.md](EDITS-PARITY-PLAN.md). Every named style, preset, animation, effect, transition and filter from the feature list, with its status in JamCut and how it will be built.

- **Have**: an existing JamCut item does this. It gets the Edits name as its label or a search alias; its id and look do not change.
- **Tune**: an existing item is close. A new item is made from it; the old one stays, because saved projects use it.
- **New**: has to be built.

These are original recreations from the written descriptions. Statuses come from reading the code, not from comparing with Edits side by side. When a task finishes an item, it changes the status to **Done**.

## Totals

| Catalog | In Edits | Named | Done | Have | Tune | New | Unnamed |
|---| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Caption styles | 39 | 39 | 0 | 3 | 6 | 30 | 0 |
| Text presets | 35 | 34 | 0 | 0 | 2 | 32 | 1 |
| Text animations | 77 | 36 | 0 | 8 | 6 | 22 | 41 |
| Video effects | 148 | 61 | 0 | 5 | 7 | 49 | 87 |
| Cutout effects | 13 | 13 | 0 | 2 | 0 | 11 | 0 |
| Transitions | 51 | 49 | 49 | 0 | 0 | 0 | 2 |
| Filters | 80 | 41 | 41 | 0 | 0 | 0 | 39 |
| **Total** | **443** | **273** | **90** | **18** | **21** | **144** | **170** |

## Caption styles

Built on the caption modes that exist today (`line`, `word`, `box`, `karaoke`, `pop`, `typewriter`) plus four new ones: `hardcut`, `fade`, `marker` and `ghost`.

### Word Highlight

Task: [T108](tasks/T108-caption-styles-word-highlight-and-pop-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Word Highlight | Have | `word_highlight` | As is |
| Word Highlight 2 | New |  | `word`; serif face, thin outline |
| Word Highlight 3 | New |  | `word`; condensed caps, active word scales up |
| Word Highlight V3 | New |  | `word`; lowercase, soft shadow, two-line page |
| Word Highlight Box | Have | `word_highlight_box` | As is |
| Word Highlight Box 2 | Have | `word_highlight_box_2` | As is |
| Word Highlight Box V2 | New |  | `box`; pill shape, wide padding |
| Word Highlight Box V3 | Tune | `word_highlight_box_3` | `box`; square corners, box slides between words |
| Highlighter | New |  | New `marker` mode: uneven marker stroke sweeps behind each word |

### Pop

Task: [T108](tasks/T108-caption-styles-word-highlight-and-pop-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Short Pop | Tune | `pop` | `pop`; 1 to 2 words, overshoot scale |
| Short Pop 1 | New |  | `pop`; rounded face, yellow |
| Short Pop 2 | New |  | `pop`; heavy outline, caps |
| Short Pop 3 | New |  | `pop`; colour changes per word |
| Short Pop 4 | New |  | `pop`; italic, hard shadow |
| Short Hard Cut | New |  | New `hardcut` mode: phrase replaced with no animation |
| Short Hard Cut 1 | New |  | `hardcut`; caps, outline |
| Short Hard Cut 2 | New |  | `hardcut`; boxed |
| Short Hard Cut 3 | New |  | `hardcut`; large, one word |

### Clean

Task: [T109](tasks/T109-caption-styles-clean-soft-and-typewriter-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Default | Tune | `clean` | `line`; the style used when none is chosen |
| Simple | Tune | `subtitle` | `line`; no background |
| Simple 2 | New |  | `line`; light weight |
| Simple V0 | New |  | `line`; small, wide tracking |
| Simple V1 | New |  | `line`; medium weight, two lines |
| Simple V5 | New |  | `line`; bold, tight tracking |
| Simple V6 | New |  | `line`; lowercase, left aligned |

### Soft

Task: [T109](tasks/T109-caption-styles-clean-soft-and-typewriter-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Fade In | New |  | New `fade` mode: each word fades in as spoken |
| Fade In 2 | New |  | `fade`; whole line |
| Fade In V1 | New |  | `fade`; serif |
| Fade In V2 | New |  | `fade`; fade plus slight blur |
| Fade In V3 | New |  | `fade`; slow, overlapping words |
| Vertical Fade In | New |  | `fade` with upward travel, per word |
| Vertical Fade In 2 | New |  | `fade` with upward travel, per line |
| Soft Lines | New |  | `fade`; multi-line editorial layout |
| Soft V1 | Tune | `glow_soft` | `line`; soft shadow, light weight |
| Soft V2 | New |  | `line`; warm tint, serif italic |
| Ghosted fadeIn | New |  | New `ghost` mode: upcoming words at low opacity, full when spoken |
| Ghosted fadeIn 2 | New |  | `ghost`; blurred upcoming words |
| Ghosted fadeIn 3 | New |  | `ghost`; outline-only upcoming words |

### Typewriter

Task: [T109](tasks/T109-caption-styles-clean-soft-and-typewriter-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Typewriter Box | Tune | `typewriter` | `typewriter`; fixed-size card behind the full line |

## Text presets

A preset becomes fill + outline + shadow + background + font + animation. Needs the text style v2 work in T013: gradient fill, several shadow layers, textures, per-letter offset and rotation.

### Bold

Task: [T112](tasks/T112-text-presets-bold-clean-and-playful-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Super serious | New |  | Black condensed caps, tight tracking |
| HEAVY METAL | New |  | Chrome gradient fill, spiked blackletter face |
| Boiling point | New |  | Red to orange gradient, heat wobble |
| SQUISHY CITY | New |  | Inflated rounded face, squash on entry |

### Clean

Task: [T112](tasks/T112-text-presets-bold-clean-and-playful-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Strictly business | New |  | Neutral sans, thin rule under the line |
| Book smart | New |  | Book serif, small caps lead |
| FIRST DRAFT | New |  | Typewriter caps, light paper strip |
| PRINT SHOP | New |  | Two-colour misregistered print look |
| Secret society | New |  | Fine serif, wide tracking, gold |

### Playful

Task: [T112](tasks/T112-text-presets-bold-clean-and-playful-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Hot take | New |  | Tilted label, punchy sans |
| POOL PARTY | New |  | Aqua gradient, water ripple fill |
| SLIME TIME | New |  | Dripping edge texture, green |
| Bubble float | Tune | `bubble` | Glossy bubble letters, gentle float |
| Doodle art | New |  | Hand-drawn face, outline boil |
| Roller rink | New |  | Script face, striped retro shadow |
| Dance party | New |  | Letters change colour and bounce in turn |
| Vibe alert | New |  | Notification-style card |
| Fuzzy logic | New |  | Fuzzy edge texture |
| Hot glue | New |  | Raised glossy strokes, letter jitter |

### Mood

Task: [T113](tasks/T113-text-presets-mood-seasonal-and-movie-poster.md)

| Item | Status | From | How |
|---|---|---|---|
| GALA | New |  | High-contrast serif, gold sheen sweep |
| Jazz club | New |  | Art deco face, low warm glow |
| Starry nights | New |  | Twinkling specks inside the letters |
| EPIC FABLE | New |  | Engraved serif caps, slow push-in |
| Retro future | New |  | Chrome horizon gradient, scan lines |
| SUNDAY MORNING | New |  | Soft cream serif, warm haze |
| LATE NIGHT JAM | Tune | `neon_pink` | Neon tube with flicker |
| Screen flicker | New |  | Phosphor glow, scan-line flicker |

### Seasonal

Task: [T113](tasks/T113-text-presets-mood-seasonal-and-movie-poster.md)

| Item | Status | From | How |
|---|---|---|---|
| Valentine's day | New |  | Pink script, small heart accents |
| Princess treatment | New |  | Pastel satin gradient, sparkles |
| Glowing heart | New |  | Red glow pulse, heart accent |
| Flower power | New |  | 70s rounded face, petal accents |
| SPOOKY NIGHTS | New |  | Ragged caps, fog, orange |
| Bronze medal | New |  | Metal gradient with bevel |

### Promo

Task: [T113](tasks/T113-text-presets-mood-seasonal-and-movie-poster.md)

| Item | Status | From | How |
|---|---|---|---|
| KING | New |  | **Not copied:** it promotes a specific film. We ship our own "Movie Poster" preset in this slot |

**1 more** exist in Edits with no published names. They are covered by JamCut originals, proposed in tasks T121 and T122.

## Text animations

Needs the per-letter and per-word animator (T012). Every animation has an adjustable duration.

### In

Task: [T110](tasks/T110-text-animations-in-and-out-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Pop | Have | `pop_in` | As is |
| Scale In | Tune | `zoom_in` | Start from zero, no fade |
| Stamp | New |  | Drops from 3x scale, tiny shake on landing |
| Zoom Bounce | New |  | Scale with one overshoot |
| Bounce In | New |  | Spring travel plus scale |
| Slide Up | Have | `slide_up` | As is |
| Slide Left | Have | `slide_left` | As is |
| Slide Right | Have | `slide_right` | As is |
| Fade In | Have | `fade_in` | As is |
| Reveal | New |  | Wipe mask across the block |
| Typewriter | Have | `typewriter` | As is, plus optional cursor |
| Landing | New |  | Falls, squashes, settles |
| Snap | New |  | Two-frame overshoot into place |
| Jump Up | New |  | Per-letter hop |

### Emphasis

Task: [T111](tasks/T111-text-animations-emphasis-and-word-by-word-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Loud | New |  | Strong scale pulse with colour |
| Emphasize | Tune | `pulse` | Slower, with a highlight sweep |
| Wiggle | Have | `wiggle` | As is |
| Twitchy | New |  | Stepped random offsets at 12 per second |
| Hover | Have | `float` | As is |
| Seesaw | New |  | Rotation around the centre, eased |
| Wave | New |  | Per-letter sine offset |
| Glitchy | New |  | Colour split with slice offsets |

### Word by Word

Task: [T111](tasks/T111-text-animations-emphasis-and-word-by-word-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Karaoke | New |  | Left-to-right fill inside each word |
| Word Highlight | New |  | Active word changes colour |
| Highlight Box | New |  | Box moves from word to word |
| Step by Step | Tune | `word_by_word` | Each word gets its own entry |
| Speedy | New |  | One word at a time, centred, fast |
| Headline | New |  | Words slam in, line by line |

### Out

Task: [T110](tasks/T110-text-animations-in-and-out-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Bounce Out | New |  | Bounce In reversed |
| Flicker Out | New |  | Random on/off, then gone |
| Slide Out | Tune | `slide_out_down` | Direction parameter, no fade |
| Slide Away | New |  | Travels fully off screen |
| Vanish | Tune | `fade_out` | Shorter, with slight blur |
| Fall Apart | New |  | Letters fall with rotation and gravity |
| Wave Out | New |  | Per-letter wave while fading |
| Shrink | Tune | `zoom_out` | Scale all the way to zero |

**41 more** exist in Edits with no published names. They are covered by JamCut originals, proposed in tasks T121 and T122.

## Video effects

Most are recipes: a timed motion, colour or blur envelope over a few shader passes (T009). Groups that act over time need clip-local timing, which the renderer does not pass today.

### Punch-in / Zoom

Task: [T114](tasks/T114-video-effects-punch-in-zoom-and-camera-feel-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Zoom | New |  | Straight scale ramp |
| Push zoom | New |  | Eased scale across the whole clip |
| Pulse zoom | Tune | `zoom_pulse` | Add beat sync |
| Super Zoom | New |  | Three stepped punches with shake |
| Zoom bounce | New |  | Scale with spring settle |
| Cinema zoom | New |  | Very slow push with slight vignette |

### Camera Feel

Task: [T114](tasks/T114-video-effects-punch-in-zoom-and-camera-feel-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Handheld | New |  | Low-frequency noise on position and rotation |
| Handheld zoom | New |  | Handheld plus push |
| Shake | Have | `shake` | As is |
| Camera pan | New |  | Horizontal travel over an overscaled frame |
| Drift up | New |  | Slow upward travel |
| Drift down | New |  | Slow downward travel |

### Entrance

Task: [T115](tasks/T115-video-effects-entrance-and-exit-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Blur in | New |  | Blur envelope |
| Glitch in | Tune | `glitch` | Envelope on the existing shader |
| Spin in | New |  | Rotation and scale with motion blur |
| Soft mask in | New |  | Feathered radial mask |
| Pixel in | Tune | `pixelate` | Envelope on block size |
| Particles in | New |  | Particle dissolve pass, forward |
| Fade in | New |  | Opacity envelope |
| Bounce in | New |  | Spring position |
| Shutter | New |  | Shutter mask opens |

### Exit

Task: [T115](tasks/T115-video-effects-entrance-and-exit-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Blur out | New |  | Blur in reversed |
| Glitch out | Tune | `glitch` | Envelope, reversed |
| Soft mask out | New |  | Soft mask in reversed |
| Pixel out | Tune | `pixelate` | Envelope, reversed |
| Particles out | New |  | Particle dissolve, backward |
| Fade out | New |  | Opacity envelope |
| B&W fade | New |  | Saturation to zero, then opacity |

### Light

Task: [T116](tasks/T116-video-effects-light-texture-and-other-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Flash | Tune | `flash` | One-shot version |
| Flash pulse | Have | `flash` | Repeating version, beat sync |
| Exposure pulse | New |  | Exposure envelope, beat sync |
| Light pulse | New |  | Soft additive wash |
| Flare | New |  | Procedural lens flare |
| Light ray | New |  | Radial light shafts |
| Sparkle | New |  | Procedural sparkles on a noise field |
| Bling | New |  | Star glints on detected highlights |

### Frame

Task: [T117](tasks/T117-video-effects-frame-collage-and-tunnel-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| White frame | New |  | Inset clip, white border |
| Blur frame | New |  | Inset clip over a blurred copy |
| Tall frame | New |  | Vertical crop border |
| Short frame | New |  | Letterbox border |
| Film matte | New |  | Original film-gate overlay |
| Mirror frames | Tune | `mirror` | Three mirrored panels |

### Collage

Task: [T117](tasks/T117-video-effects-frame-collage-and-tunnel-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Grid collage | New |  | Tiling pass, 2x2 to 4x4 |
| Grid zoom | New |  | Tiling with scale envelope |
| Grid expand | New |  | One tile grows to full frame |
| Stack | New |  | Offset rotated copies with shadow |
| Stack collapse | New |  | Stack envelope to one copy |
| Popups | New |  | Timed inset copies |
| Clones | New |  | Offset copies, needs the cutout mask for best result |

### Texture

Task: [T116](tasks/T116-video-effects-light-texture-and-other-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Film grain | Have | `film_grain` | As is |
| Film | New |  | Grain, tone curve, dust, gate weave |
| Low res | New |  | Downscale, compress look, upscale |
| Washed out | New |  | Grade recipe: lifted blacks, low contrast |

### Tunnel

Task: [T117](tasks/T117-video-effects-frame-collage-and-tunnel-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Tunnel vision | New |  | Radial blur with vignette |

### Other documented

Task: [T116](tasks/T116-video-effects-light-texture-and-other-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Color pulse | New |  | Hue and saturation envelope, beat sync |
| Bounce | New |  | Vertical bounce, beat sync |
| Fisheye | Have | `fisheye` | As is |
| Blackout | New |  | Dip to black |
| Flicker | New |  | Random brightness per frame |
| Pixelation | Have | `pixelate` | As is |
| Strobe | New |  | Hard on/off light (ships with a photosensitivity warning) |

**87 more** exist in Edits with no published names. They are covered by JamCut originals, proposed in tasks T121 and T122.

## Cutout effects

Drawn with the subject mask that already exists (Apple Vision on macOS, ONNX elsewhere). The subject pass must learn to move the subject apart from its background.

### All

Task: [T119](tasks/T119-cutout-effects.md)

| Item | Status | From | How |
|---|---|---|---|
| Outline | Have | `outline` | As is |
| Outer Glow | Have | `subject_glow` | As is |
| Inner Glow | New |  | Glow inside the mask edge |
| Light Rays | New |  | Radial shafts from the mask |
| Sparkles | New |  | Sparkles along the mask edge |
| Scribble | New |  | Jittered strokes that follow the contour |
| Pulse | New |  | Subject scale and glow, beat sync |
| Shake | New |  | Shake on the subject layer only |
| Float | New |  | Slow bob on the subject layer |
| Clone Slide | New |  | Offset silhouettes behind the subject |
| Color Echo | New |  | Tinted earlier frames (needs the frame history pass) |
| Negative Flash | New |  | Inverted colour inside the mask |
| Amplify | New |  | Contrast and scale inside the mask |

## Transitions

Same shader system as today, extended with parameters, easing and depth (T011).

### Zoom

Task: [T101](tasks/T101-transitions-zoom-and-slide-pan-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Zoom | Done | `zoom_in` | As is |
| Zoom out | Done | `zoom_out` | As is |
| Zoom bounce | Done | `zoom_bounce` | Zoom with overshoot |
| In and out | Done | `in_and_out` | Zoom into A, out of B |
| Zoom shake | Done | `zoom_shake` | Zoom with shake |
| Zoom ripple | Done | `zoom_ripple` | Zoom with ripple warp |

### Slide & Pan

Task: [T101](tasks/T101-transitions-zoom-and-slide-pan-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Slide up | Done | `smooth_slide_up` | Push with easing and motion blur |
| Slide down | Done | `smooth_slide_down` | Push down |
| Slide left | Done | `smooth_slide_left` | Push with easing and motion blur |
| Slide right | Done | `smooth_slide_right` | Push right |
| Slide bounce | Done | `slide_bounce` | Push with settle |
| Quick pan | Done | `whip_pan` | As is |
| Pan left | Done | `pan_left` | Direction parameter, smoother |
| Pan right | Done | `pan_right` | Same, right |
| Pan up | Done | `pan_up` | Same, up |
| Pan down | Done | `pan_down` | Same, down |

### Flash

Task: [T102](tasks/T102-transitions-flash-soft-and-wipe-shape-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Exposure | Done | `exposure` | Blow out highlights instead of a white mix |
| Flare | Done | `flare` | Flare sweep over the cut |
| Light wipe | Done | `light_wipe` | Light band reveals B |
| Blink | Done | `blink` | Eyelid-shaped black close and open |
| Flicker | Done | `flicker` | Alternating frames of A and B |

### Soft

Task: [T102](tasks/T102-transitions-flash-soft-and-wipe-shape-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Dissolve | Done | `dissolve` | As is |
| Fade | Done | `fade_black` | As is |
| Blur | Done | `blur_dissolve` | As is |

### Wipe & Shape

Task: [T102](tasks/T102-transitions-flash-soft-and-wipe-shape-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Wipe up | Done | `wipe_up` | Angle parameter on the wipe shader |
| Wipe down | Done | `wipe_down` | Same |
| Wipe left | Done | `wipe_left` | As is |
| Wipe right | Done | `wipe_right` | Same as Wipe up |
| Circle in | Done | `circle_in` | Iris closes on A |
| Circle out | Done | `circle_reveal` | As is |
| Oval in | Done | `oval_in` | Elliptical iris, closing |
| Oval out | Done | `oval_out` | Elliptical iris, opening |
| Clock wipe | Done | `clock_wipe` | Angle sweep |
| Reveal | Done | `reveal` | Soft-edged directional reveal |

### Trend / Stylized

Task: [T103](tasks/T103-transitions-trend-stylized-group.md)

| Item | Status | From | How |
|---|---|---|---|
| Cube | Done | `cube` | Two perspective faces |
| Spin | Done | `spin` | As is |
| Swirl | Done | `swirl` | Vortex warp |
| Checkerboard | Done | `checkerboard` | Tiles flip in sequence |
| Slideshow | Done | `slideshow` | Stacked frames push and flip |
| Pixel | Done | `pixel` | Pixelate A, de-pixelate B |
| Datamosh | Done | `datamosh` | Block motion smear (needs the frame history pass) |
| Morph | Done | `morph` | Warp guided by where the clips differ in brightness, plus noise; not true motion tracking |
| Ripple | Done | `ripple` | Concentric water warp |
| Rotate warp | Done | `rotate_warp` | Twist with rotation |
| Scanner horizontal | Done | `scanner_horizontal` | Scan bar, horizontal |
| Scanner vertical | Done | `scanner_vertical` | Scan bar, vertical |
| Pan around | Done | `pan_around` | Panoramic wrap |
| Horizontal stretch | Done | `horizontal_stretch` | Elastic stretch on x |
| Vertical stretch | Done | `vertical_stretch` | Elastic stretch on y |

**2 more** exist in Edits with no published names. They are covered by JamCut originals, proposed in tasks T121 and T122.

## Filters

Each look is an original grade: sliders, curves and split toning, or a generated LUT where sliders are not enough. Intensity defaults to 50% for new ones.

### Natural

Task: [T105](tasks/T105-filters-natural-warm-and-cool-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Simple | Done | `simple` | Slight contrast and vibrance |
| Subtle | Done | `subtle` | Half-strength Simple |
| Light | Done | `light` | Less lifted shadows |
| Fresh | Done | `fresh` | Bright, slight green-blue, clarity |
| Crisp | Done | `crisp` | As is |
| Simple warm | Done | `simple_warm` | Simple, warm |
| Simple cool | Done | `simple_cool` | Simple, cool |

### Warm

Task: [T105](tasks/T105-filters-natural-warm-and-cool-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Toasty | Done | `toasty` | Amber midtones |
| Latte | Done | `latte` | Beige split tone, low saturation |
| Honey | Done | `honey` | Golden highlights |
| Butter | Done | `butter` | Creamy yellow highlights, soft contrast |
| Amber | Done | `amber` | Deep orange |
| Summer | Done | `summer` | Bright, warm, saturated |
| Sunset | Done | `sunset` | As is |
| Vintage warm | Done | `vintage_warm` | Warmer |

### Cool

Task: [T105](tasks/T105-filters-natural-warm-and-cool-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Frosty | Done | `frosty` | Icy highlights |
| Indigo | Done | `indigo` | Blue-violet shadows |
| Denim | Done | `denim` | Slate, low contrast |
| BlueHour | Done | `blue_hour` | Brighter, blue shadows |
| Boost cool | Done | `boost_cool` | Contrast, saturation, cool |
| Fade cool | Done | `fade_cool` | Matte, cool |

### Film

Task: [T106](tasks/T106-filters-film-vivid-black-white-and-classic-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Cinematic | Done | `cinematic` | Softer separation |
| Vintage | Done | `vintage` | As is |
| Disposable | Done | `disposable` | Green shadows, warm flash highlights |
| Antique | Done | `antique` | Less brown, more fade |
| Grainy | Done | `grainy` | Grade plus grain |
| Wash | Done | `wash` | Pastel, lifted |
| Fade | Done | `film_fade` | As is |

### Vivid

Task: [T106](tasks/T106-filters-film-vivid-black-white-and-classic-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Boost | Done | `boost` | Less clarity |
| Vibrant | Done | `vivid` | As is |
| Lively | Done | `lively` | Bright, colourful |
| Hyper | Done | `hyper` | Strong saturation and contrast |
| Euphoria | Done | `euphoria` | Purple and teal split tone, glow |

### Black & White

Task: [T106](tasks/T106-filters-film-vivid-black-white-and-classic-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Graphite | Done | `graphite` | Matte grey |
| Greyscale | Done | `greyscale` | Neutral conversion |
| Classic | Done | `classic` | Balanced contrast |
| Ink | Done | `noir` | As is |
| Tokyo | Done | `tokyo` | Hard contrast, crushed blacks |

### Classic IG Looks

Task: [T106](tasks/T106-filters-film-vivid-black-white-and-classic-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Oslo | Done | `oslo` | Bright, clean, airy |
| Paris | Done | `paris` | Soft, bright, slight smoothing |
| Jakarta | Done | `jakarta` | Warm, crisp contrast |

**39 more** exist in Edits with no published names. They are covered by JamCut originals, proposed in tasks T121 and T122.
