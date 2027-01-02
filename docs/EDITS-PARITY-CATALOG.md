# Edits parity: catalog checklist

Companion to [EDITS-PARITY-PLAN.md](EDITS-PARITY-PLAN.md). Every named style, preset, animation, effect, transition and filter from the feature list, with its status in JamCut and how it will be built.

- **Have**: an existing JamCut item does this. It gets the Edits name as its label or a search alias; its id and look do not change.
- **Tune**: an existing item is close. A new item is made from it; the old one stays, because saved projects use it.
- **New**: has to be built.

These are original recreations from the written descriptions. Statuses come from reading the code, not from comparing with Edits side by side. When a task finishes an item, it changes the status to **Done**.

## Totals

| Catalog | In Edits | Named | Done | Have | Tune | New | Unnamed |
|---| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Caption styles | 39 | 39 | 36 | 3 | 0 | 0 | 0 |
| Text presets | 35 | 34 | 34 | 0 | 0 | 0 | 1 |
| Text animations | 77 | 36 | 28 | 8 | 0 | 0 | 41 |
| Video effects | 148 | 61 | 56 | 5 | 0 | 0 | 87 |
| Cutout effects | 13 | 13 | 11 | 2 | 0 | 0 | 0 |
| Transitions | 51 | 49 | 49 | 0 | 0 | 0 | 2 |
| Filters | 80 | 41 | 41 | 0 | 0 | 0 | 39 |
| **Total** | **443** | **273** | **255** | **18** | **0** | **0** | **170** |

## Caption styles

Built on the caption modes that exist today (`line`, `word`, `box`, `karaoke`, `pop`, `typewriter`) plus four newer ones: `hardcut`, `fade`, `marker` and `ghost`.

### Word Highlight

Task: [T108](tasks/T108-caption-styles-word-highlight-and-pop-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Word Highlight | Have | `word_highlight` | As is |
| Word Highlight 2 | Done | `word_highlight_2` | `word`; serif face, thin outline |
| Word Highlight 3 | Done | `word_highlight_3` | `word`; condensed caps, active word scales up |
| Word Highlight V3 | Done | `word_highlight_v3` | `word`; lowercase, soft shadow, two-line page |
| Word Highlight Box | Have | `word_highlight_box` | As is |
| Word Highlight Box 2 | Have | `word_highlight_box_2` | As is |
| Word Highlight Box V2 | Done | `word_highlight_box_v2` | `box`; pill shape, wide padding |
| Word Highlight Box V3 | Done | `word_highlight_box_v3` | `box`; square corners, box slides between words |
| Highlighter | Done | `highlighter` | `marker` mode: uneven marker stroke sweeps behind each word |

### Pop

Task: [T108](tasks/T108-caption-styles-word-highlight-and-pop-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Short Pop | Done | `short_pop` | `pop`; 1 to 2 words, overshoot scale |
| Short Pop 1 | Done | `short_pop_1` | `pop`; rounded face, yellow |
| Short Pop 2 | Done | `short_pop_2` | `pop`; heavy outline, caps |
| Short Pop 3 | Done | `short_pop_3` | `pop`; colour changes per word |
| Short Pop 4 | Done | `short_pop_4` | `pop`; italic, hard shadow |
| Short Hard Cut | Done | `short_hard_cut` | `hardcut` mode: phrase replaced with no animation |
| Short Hard Cut 1 | Done | `short_hard_cut_1` | `hardcut`; caps, outline |
| Short Hard Cut 2 | Done | `short_hard_cut_2` | `hardcut`; boxed |
| Short Hard Cut 3 | Done | `short_hard_cut_3` | `hardcut`; large, one word |

### Clean

Task: [T109](tasks/T109-caption-styles-clean-soft-and-typewriter-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Default | Done | `default` | `line`; the style used when none is chosen |
| Simple | Done | `simple` | `line`; no background |
| Simple 2 | Done | `simple_2` | `line`; light weight |
| Simple V0 | Done | `simple_v0` | `line`; small, wide tracking |
| Simple V1 | Done | `simple_v1` | `line`; medium weight, two lines |
| Simple V5 | Done | `simple_v5` | `line`; bold, tight tracking |
| Simple V6 | Done | `simple_v6` | `line`; lowercase, left aligned |

### Soft

Task: [T109](tasks/T109-caption-styles-clean-soft-and-typewriter-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Fade In | Done | `caption_fade_in` | `fade` mode: each word fades in as spoken |
| Fade In 2 | Done | `fade_in_2` | `fade`; whole line |
| Fade In V1 | Done | `fade_in_v1` | `fade`; serif |
| Fade In V2 | Done | `fade_in_v2` | `fade`; fade plus slight blur |
| Fade In V3 | Done | `fade_in_v3` | `fade`; slow, overlapping words |
| Vertical Fade In | Done | `vertical_fade_in` | `fade` with upward travel, per word |
| Vertical Fade In 2 | Done | `vertical_fade_in_2` | `fade` with upward travel, per line |
| Soft Lines | Done | `soft_lines` | `fade`; multi-line editorial layout |
| Soft V1 | Done | `soft_v1` | `line`; soft shadow, light weight |
| Soft V2 | Done | `soft_v2` | `line`; warm tint, serif italic |
| Ghosted fadeIn | Done | `ghosted_fade_in` | `ghost` mode: upcoming words at low opacity, full when spoken |
| Ghosted fadeIn 2 | Done | `ghosted_fade_in_2` | `ghost`; blurred upcoming words |
| Ghosted fadeIn 3 | Done | `ghosted_fade_in_3` | `ghost`; outline-only upcoming words |

### Typewriter

Task: [T109](tasks/T109-caption-styles-clean-soft-and-typewriter-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Typewriter Box | Done | `typewriter_box` | `typewriter`; fixed-size card behind the full line |

## Text presets

A preset becomes fill + outline + shadow + background + font + animation. Needs the text style v2 work in T013: gradient fill, several shadow layers, textures, per-letter offset and rotation.

### Bold

Task: [T112](tasks/T112-text-presets-bold-clean-and-playful-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Super serious | Done | `super_serious` | Black condensed caps, tight tracking |
| HEAVY METAL | Done | `heavy_metal` | Chrome gradient fill, spiked blackletter face |
| Boiling point | Done | `boiling_point` | Red to orange gradient, heat wobble |
| SQUISHY CITY | Done | `squishy_city` | Inflated rounded face, squash on entry |

### Clean

Task: [T112](tasks/T112-text-presets-bold-clean-and-playful-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Strictly business | Done | `strictly_business` | Neutral sans, thin rule under the line |
| Book smart | Done | `book_smart` | Book serif, small caps lead |
| FIRST DRAFT | Done | `first_draft` | Typewriter caps, light paper strip |
| PRINT SHOP | Done | `print_shop` | Two-colour misregistered print look |
| Secret society | Done | `secret_society` | Fine serif, wide tracking, gold |

### Playful

Task: [T112](tasks/T112-text-presets-bold-clean-and-playful-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Hot take | Done | `hot_take` | Tilted label, punchy sans |
| POOL PARTY | Done | `pool_party` | Aqua gradient, water ripple fill |
| SLIME TIME | Done | `slime_time` | Dripping edge texture, green |
| Bubble float | Done | `bubble_float` | Glossy bubble letters, gentle float |
| Doodle art | Done | `doodle_art` | Hand-drawn face, outline boil |
| Roller rink | Done | `roller_rink` | Script face, striped retro shadow |
| Dance party | Done | `dance_party` | Letters change colour and bounce in turn |
| Vibe alert | Done | `vibe_alert` | Notification-style card |
| Fuzzy logic | Done | `fuzzy_logic` | Fuzzy edge texture |
| Hot glue | Done | `hot_glue` | Raised glossy strokes, letter jitter |

### Mood

Task: [T113](tasks/T113-text-presets-mood-seasonal-and-movie-poster.md)

| Item | Status | From | How |
|---|---|---|---|
| GALA | Done | `gala` | High-contrast serif, gold sheen sweep |
| Jazz club | Done | `jazz_club` | Art deco face, low warm glow |
| Starry nights | Done | `starry_nights` | Twinkling specks inside the letters |
| EPIC FABLE | Done | `epic_fable` | Engraved serif caps, slow push-in |
| Retro future | Done | `retro_future` | Chrome horizon gradient, scan lines |
| SUNDAY MORNING | Done | `sunday_morning` | Soft cream serif, warm haze |
| LATE NIGHT JAM | Done | `late_night_jam` | Neon tube with flicker |
| Screen flicker | Done | `screen_flicker` | Phosphor glow, scan-line flicker |

### Seasonal

Task: [T113](tasks/T113-text-presets-mood-seasonal-and-movie-poster.md)

| Item | Status | From | How |
|---|---|---|---|
| Valentine's day | Done | `valentines_day` | Pink script, small heart accents |
| Princess treatment | Done | `princess_treatment` | Pastel satin gradient, sparkles |
| Glowing heart | Done | `glowing_heart` | Red glow pulse, heart accent |
| Flower power | Done | `flower_power` | 70s rounded face, petal accents |
| SPOOKY NIGHTS | Done | `spooky_nights` | Ragged caps, fog, orange |
| Bronze medal | Done | `bronze_medal` | Metal gradient with bevel |

### Promo

Task: [T113](tasks/T113-text-presets-mood-seasonal-and-movie-poster.md)

| Item | Status | From | How |
|---|---|---|---|
| KING | Done | `movie_poster` | **Not copied:** it promotes a specific film. We ship our own "Movie Poster" preset in this slot |

**1 more** exist in Edits with no published names. They are covered by JamCut originals, proposed in tasks T121 and T122.

## Text animations

Every animation has an adjustable duration.

### In

Task: [T110](tasks/T110-text-animations-in-and-out-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Pop | Have | `pop_in` | As is |
| Scale In | Done | `scale_in` | Start from zero, no fade |
| Stamp | Done | `stamp` | Drops from 3x scale, tiny shake on landing |
| Zoom Bounce | Done | `zoom_bounce` | Scale with one overshoot |
| Bounce In | Done | `bounce_in` | Spring travel plus scale |
| Slide Up | Have | `slide_up` | As is |
| Slide Left | Have | `slide_left` | As is |
| Slide Right | Have | `slide_right` | As is |
| Fade In | Have | `fade_in` | As is |
| Reveal | Done | `reveal` | Wipe mask across the block |
| Typewriter | Have | `typewriter` | As is, plus optional cursor |
| Landing | Done | `landing` | Falls, squashes, settles |
| Snap | Done | `snap` | Two-frame overshoot into place |
| Jump Up | Done | `jump_up` | Per-letter hop |

### Emphasis

Task: [T111](tasks/T111-text-animations-emphasis-and-word-by-word-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Loud | Done | `loud` | Strong scale pulse with colour |
| Emphasize | Done | `emphasize` | Slower, with a highlight sweep |
| Wiggle | Have | `wiggle` | As is |
| Twitchy | Done | `twitchy` | Stepped random offsets at 12 per second |
| Hover | Have | `float` | As is |
| Seesaw | Done | `seesaw` | Rotation around the centre, eased |
| Wave | Done | `wave` | Per-letter sine offset |
| Glitchy | Done | `glitchy` | Colour split with slice offsets |

### Word by Word

Task: [T111](tasks/T111-text-animations-emphasis-and-word-by-word-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Karaoke | Done | `karaoke` | Left-to-right fill inside each word |
| Word Highlight | Done | `word_highlight` | Active word changes colour |
| Highlight Box | Done | `highlight_box` | Box moves from word to word |
| Step by Step | Done | `step_by_step` | Each word gets its own entry |
| Speedy | Done | `speedy` | One word at a time, centred, fast |
| Headline | Done | `headline` | Words slam in, line by line |

### Out

Task: [T110](tasks/T110-text-animations-in-and-out-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Bounce Out | Done | `bounce_out` | Bounce In reversed |
| Flicker Out | Done | `flicker_out` | Random on/off, then gone |
| Slide Out | Done | `slide_out` | Direction parameter, no fade |
| Slide Away | Done | `slide_away` | Travels fully off screen |
| Vanish | Done | `vanish` | Shorter, with slight blur |
| Fall Apart | Done | `fall_apart` | Letters fall with rotation and gravity |
| Wave Out | Done | `wave_out` | Per-letter wave while fading |
| Shrink | Done | `shrink` | Scale all the way to zero |

**41 more** exist in Edits with no published names. They are covered by JamCut originals, proposed in tasks T121 and T122.

## Video effects

Most are recipes: a timed motion, colour or blur envelope over a few shader passes (T009). Groups that act over time need clip-local timing, which the renderer does not pass today.

### Punch-in / Zoom

Task: [T114](tasks/T114-video-effects-punch-in-zoom-and-camera-feel-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Zoom | Done | `zoom` | Straight scale ramp |
| Push zoom | Done | `push_zoom` | Eased scale across the whole clip |
| Pulse zoom | Done | `zoom_pulse` | As is; following the beat comes with T118 |
| Super Zoom | Done | `super_zoom` | Three stepped punches with shake |
| Zoom bounce | Done | `zoom_bounce` | Scale with spring settle |
| Cinema zoom | Done | `cinema_zoom` | Very slow push with slight vignette |

### Camera Feel

Task: [T114](tasks/T114-video-effects-punch-in-zoom-and-camera-feel-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Handheld | Done | `handheld` | Low-frequency noise on position and rotation |
| Handheld zoom | Done | `handheld_zoom` | Handheld plus push |
| Shake | Have | `shake` | As is |
| Camera pan | Done | `camera_pan` | Horizontal travel over an overscaled frame |
| Drift up | Done | `drift_up` | Slow upward travel |
| Drift down | Done | `drift_down` | Slow downward travel |

### Entrance

Task: [T115](tasks/T115-video-effects-entrance-and-exit-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Blur in | Done | `blur_in` | Blur envelope |
| Glitch in | Done | `glitch_in` | Envelope on the existing shader |
| Spin in | Done | `spin_in` | Rotation and scale with motion blur |
| Soft mask in | Done | `soft_mask_in` | Feathered radial mask |
| Pixel in | Done | `pixel_in` | Envelope on block size |
| Particles in | Done | `particles_in` | Particle dissolve pass, forward |
| Fade in | Done | `fade_in` | Opacity envelope |
| Bounce in | Done | `bounce_in` | Spring position |
| Shutter | Done | `shutter` | Shutter mask opens |

### Exit

Task: [T115](tasks/T115-video-effects-entrance-and-exit-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Blur out | Done | `blur_out` | Blur in reversed |
| Glitch out | Done | `glitch_out` | Envelope, reversed |
| Soft mask out | Done | `soft_mask_out` | Soft mask in reversed |
| Pixel out | Done | `pixel_out` | Envelope, reversed |
| Particles out | Done | `particles_out` | Particle dissolve, backward |
| Fade out | Done | `fade_out` | Opacity envelope |
| B&W fade | Done | `bw_fade` | Saturation to zero, then opacity |

### Light

Task: [T116](tasks/T116-video-effects-light-texture-and-other-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Flash | Done | `flash_pop` | One-shot version |
| Flash pulse | Have | `flash` | Repeating version, beat sync |
| Exposure pulse | Done | `exposure_pulse` | Exposure envelope, beat sync |
| Light pulse | Done | `light_pulse` | Soft additive wash |
| Flare | Done | `flare` | Procedural lens flare |
| Light ray | Done | `light_ray` | Radial light shafts |
| Sparkle | Done | `sparkle` | Procedural sparkles on a noise field |
| Bling | Done | `bling` | Star glints on detected highlights |

### Frame

Task: [T117](tasks/T117-video-effects-frame-collage-and-tunnel-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| White frame | Done | `white_frame` | Inset clip, white border |
| Blur frame | Done | `blur_frame` | Inset clip over a blurred copy |
| Tall frame | Done | `tall_frame` | Vertical crop border |
| Short frame | Done | `short_frame` | Letterbox border |
| Film matte | Done | `film_matte` | Original film-gate overlay |
| Mirror frames | Done | `mirror_frames` | Three mirrored panels |

### Collage

Task: [T117](tasks/T117-video-effects-frame-collage-and-tunnel-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Grid collage | Done | `grid_collage` | Tiling pass, 2x2 to 4x4 |
| Grid zoom | Done | `grid_zoom` | Tiling with scale envelope |
| Grid expand | Done | `grid_expand` | One tile grows to full frame |
| Stack | Done | `stack` | Offset rotated copies with shadow |
| Stack collapse | Done | `stack_collapse` | Stack envelope to one copy |
| Popups | Done | `popups` | Timed inset copies |
| Clones | Done | `clones` | Offset copies, needs the cutout mask for best result |

### Texture

Task: [T116](tasks/T116-video-effects-light-texture-and-other-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Film grain | Have | `film_grain` | As is |
| Film | Done | `film` | Grain, tone curve, dust, gate weave |
| Low res | Done | `low_res` | Downscale, compress look, upscale |
| Washed out | Done | `washed_out` | Grade recipe: lifted blacks, low contrast |

### Tunnel

Task: [T117](tasks/T117-video-effects-frame-collage-and-tunnel-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Tunnel vision | Done | `tunnel_vision` | Radial blur with vignette |

### Other documented

Task: [T116](tasks/T116-video-effects-light-texture-and-other-groups.md)

| Item | Status | From | How |
|---|---|---|---|
| Color pulse | Done | `color_pulse` | Hue and saturation envelope, beat sync |
| Bounce | Done | `bounce` | Vertical bounce, beat sync |
| Fisheye | Have | `fisheye` | As is |
| Blackout | Done | `blackout` | Dip to black |
| Flicker | Done | `flicker` | Random brightness per frame |
| Pixelation | Have | `pixelate` | As is |
| Strobe | Done | `strobe` | Hard on/off light (ships with a photosensitivity warning) |

**87 more** exist in Edits with no published names. They are covered by JamCut originals, proposed in tasks T121 and T122.

## Cutout effects

Drawn with the subject mask that already exists (Apple Vision on macOS, ONNX elsewhere). Effects that move the subject fill the hole behind it from its surroundings.

### All

Task: [T119](tasks/T119-cutout-effects.md)

| Item | Status | From | How |
|---|---|---|---|
| Outline | Have | `outline` | As is |
| Outer Glow | Have | `subject_glow` | As is |
| Inner Glow | Done | `inner_glow` | Glow inside the mask edge |
| Light Rays | Done | `subject_light_rays` | Radial shafts from the mask |
| Sparkles | Done | `subject_sparkles` | Sparkles along the mask edge |
| Scribble | Done | `scribble` | Jittered strokes that follow the contour |
| Pulse | Done | `subject_pulse` | Subject scale and glow, beat sync |
| Shake | Done | `subject_shake` | Shake on the subject layer only |
| Float | Done | `subject_float` | Slow bob on the subject layer |
| Clone Slide | Done | `clone_slide` | Offset silhouettes behind the subject |
| Color Echo | Done | `color_echo` | Tinted earlier frames (needs the frame history pass) |
| Negative Flash | Done | `negative_flash` | Inverted colour inside the mask |
| Amplify | Done | `amplify` | Contrast and scale inside the mask |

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
