import type { CatalogItem } from "./types.js";

export interface SfxCatalogData {
  defaultDurationSeconds: number;
  loopable: boolean;
}

/** 43 built-in procedural royalty-free 48 kHz sound effects (zero binary bloat). */
const SFX: [string, string, string, number, boolean, string][] = [
  // Transitions
  ["whoosh_fast", "Whoosh Fast", "transitions", 0.45, false, "Crisp fast air sweep for quick cuts"],
  ["whoosh_slow", "Whoosh Slow", "transitions", 1.1, false, "Smooth cinematic air pass"],
  ["whoosh_deep", "Whoosh Deep", "transitions", 0.9, false, "Low-end heavy transition whoosh"],
  ["whoosh_whip", "Whip Pan", "transitions", 0.28, false, "Snappy high-speed whip sound"],
  ["swish", "Swish", "transitions", 0.25, false, "Light cloth/air swish"],
  ["riser_short", "Riser Short", "transitions", 1.5, false, "Short tension build before a drop"],
  ["riser_long", "Riser Long", "transitions", 3.2, false, "Long cinematic tension swell"],
  ["reverse_cymbal", "Reverse Cymbal", "transitions", 1.6, false, "Shimmering reverse crash swell"],
  ["bass_drop", "Bass Drop", "transitions", 1.4, false, "Sub-bass pitch drop impact"],
  ["cinematic_hit", "Cinematic Hit", "transitions", 1.8, false, "Deep punchy trailer boom"],
  ["tape_stop", "Tape Stop", "transitions", 0.75, false, "Analog pitch-down halt"],
  // UI & Creator
  ["pop", "Pop", "ui", 0.14, false, "Tight mouth/UI pop"],
  ["bubble_pop", "Bubble Pop", "ui", 0.18, false, "Rounded rising bubble pop"],
  ["click_crisp", "Crisp Click", "ui", 0.08, false, "Sharp tactile button click"],
  ["toggle_switch", "Toggle Switch", "ui", 0.12, false, "Mechanical two-tone switch"],
  ["ding", "Ding", "ui", 0.65, false, "Bright notification bell ding"],
  ["chime", "Chime", "ui", 1.1, false, "Warm harmonic chord chime"],
  ["success_bell", "Success Bell", "ui", 0.85, false, "Two-note ascending win chime"],
  ["camera_shutter", "Camera Shutter", "ui", 0.22, false, "Mechanical DSLR shutter click"],
  ["keyboard_tap", "Keyboard Tap", "ui", 0.09, false, "Single tactile key press"],
  ["swipe", "Swipe", "ui", 0.22, false, "Soft airy card swipe"],
  ["page_flip", "Page Flip", "ui", 0.3, false, "Crisp paper page turn"],
  // Glitch & Tech
  ["glitch_zap", "Glitch Zap", "glitch", 0.24, false, "Digital frequency-mod burst"],
  ["electric_spark", "Electric Spark", "glitch", 0.35, false, "High-voltage crackle zap"],
  ["static_burst", "Static Burst", "glitch", 0.3, false, "Short radio/TV static cut"],
  ["error_buzz", "Error Buzz", "glitch", 0.38, false, "Low dissonant warning buzz"],
  ["power_up", "Power Up", "glitch", 0.7, false, "Ascending retro synth sweep"],
  ["power_down", "Power Down", "glitch", 0.7, false, "Descending synth shutdown"],
  ["radar_ping", "Radar Ping", "glitch", 1.1, false, "Sonar ping with echo tail"],
  // Comedy & Beats
  ["record_scratch", "Record Scratch", "comedy", 0.48, false, "Vinyl turntable scratch stop"],
  ["boing", "Boing", "comedy", 0.55, false, "Bouncy cartoon spring"],
  ["slide_whistle_up", "Slide Whistle Up", "comedy", 0.65, false, "Rising comedic whistle"],
  ["slide_whistle_down", "Slide Whistle Down", "comedy", 0.65, false, "Falling comedic whistle"],
  ["rimshot", "Rimshot", "comedy", 0.65, false, "Crisp snare + cymbal punchline"],
  ["heartbeat", "Heartbeat", "comedy", 1.0, true, "Double low thump pulse"],
  ["clock_tick", "Clock Tick", "comedy", 1.0, true, "Crisp alternating tick-tock"],
  ["countdown_beep", "Countdown Beep", "comedy", 0.25, false, "Clean studio countdown tone"],
  // Ambience (loopable)
  ["vinyl_crackle", "Vinyl Crackle", "ambience", 4.0, true, "Warm dusty record crackle bed"],
  ["rain", "Soft Rain", "ambience", 4.0, true, "Filtered gentle rain ambience"],
  ["wind", "Wind Breeze", "ambience", 4.0, true, "Sweeping ambient wind texture"],
  ["room_tone", "Room Tone", "ambience", 4.0, true, "Subtle natural indoor bed"],
  ["pink_noise", "Pink Noise", "ambience", 4.0, true, "Balanced warm noise bed"],
  ["brown_noise", "Brown Noise", "ambience", 4.0, true, "Deep soothing low-end rumble"],
];

export const SFX_CATALOG: CatalogItem<SfxCatalogData>[] = SFX.map(([id, name, category, defaultDurationSeconds, loopable, description]) => ({
  id,
  name,
  category,
  description,
  data: { defaultDurationSeconds, loopable },
}));

export interface AudioEffectCatalogData {
  categoryLabel: string;
}

/** 16 non-destructive voice changers and studio audio FX (applied at preview/export via FFmpeg). */
const AUDIO_EFFECTS: [string, string, string, string][] = [
  // Voice changers
  ["voice_deep", "Deep Voice", "voice", "Lower pitch (-4 st) with warm chest boost"],
  ["voice_chipmunk", "Chipmunk", "voice", "High playful pitch shift (+6 st)"],
  ["voice_robot", "Robot", "voice", "Metallic robotic ring modulation"],
  ["voice_megaphone", "Megaphone", "voice", "Punchy mid-range horn distortion"],
  ["voice_radio", "Old Radio", "voice", "Narrow vintage AM broadcast filter"],
  ["voice_telephone", "Telephone", "voice", "Crisp band-limited phone call voice"],
  ["voice_cave", "Cave Echo", "voice", "Deep cavern multi-tap echo"],
  ["voice_helium", "Helium", "voice", "Airy very high voice shift (+9 st)"],
  ["voice_monster", "Monster", "voice", "Deep growling pitch (-7 st) with grit"],
  // Space & Polish
  ["reverb_hall", "Hall Reverb", "space", "Lush spacious concert hall tail"],
  ["reverb_room", "Small Room", "space", "Tight natural room reflections"],
  ["lofi_vinyl", "Lo-Fi Vinyl", "tone", "Warm rolled-off highs and subtle bit grit"],
  ["underwater", "Underwater", "tone", "Muffled submerged low-pass sweep"],
  ["chorus", "Stereo Chorus", "space", "Wide shimmering doubled texture"],
  ["bass_boost", "Bass Boost", "tone", "Warm sub and low-end punch"],
  ["karaoke_cut", "Vocal Cut", "utility", "Center-channel reduction for instrumental beds"],
];

export const AUDIO_EFFECTS_CATALOG: CatalogItem<AudioEffectCatalogData>[] = AUDIO_EFFECTS.map(([id, name, category, description]) => ({
  id,
  name,
  category,
  description,
  data: { categoryLabel: category },
}));

/** Suggested built-in SFX id for a main-track transition type. */
export function sfxForTransition(transitionType: string): string {
  if (/glitch|rgb_split|tv_off|pixel/.test(transitionType)) return "glitch_zap";
  if (/flash|fade_white|film_burn|light_leak/.test(transitionType)) return "riser_short";
  if (/whip|spin|3d_|rotate/.test(transitionType)) return "whoosh_whip";
  if (/zoom|pull_in/.test(transitionType)) return "whoosh_deep";
  if (/fade_black/.test(transitionType)) return "cinematic_hit";
  return "whoosh_fast";
}
