# Theme: Tidal

## Concept
"The tideline — where land meets sea." The interface where natural rhythms of erosion and accretion create layered, beautiful patterns. Development is iterative, tidal — shipping in waves, eroding complexity, building up layers of craft. Not a beach wallpaper — a deep-ocean system monitor that breathes.

## Core metaphor
Ocean depth, tidal rhythms, phosphorescence, wave interference patterns. The digital presence as something shaped by persistent, rhythmic forces.

## Visual language

### Color palette
- `--bg`: #090b10 — deep ocean black (cool blue-black)
- `--bg-surface`: #0e1118 — twilight zone
- `--bg-hover`: #161b25 — mid-depth
- `--text`: #d0dae8 — sea foam white (cool blue-tinted)
- `--text-muted`: #4a6080 — deep current blue-gray
- `--border`: #1a2235 — dark navy
- `--primary`: #6b9fff — phosphorescent blue
- `--secondary`: #f0845c — sunset coral (warm complement)
- `--accent`: #3de8c8 — bioluminescent teal
- `--gradient`: deep blue -> coral (sunset over ocean)

### What changes from current
- Purple shifts to deep ocean blue
- Orange shifts to sunset coral (warmer, more natural)
- Background shifts cool/blue instead of neutral
- All grays shift toward blue-tinted neutrals
- Gradient goes blue->coral (sunset horizon line)
- New teal accent for bioluminescent marine life pop

### Tidal elements (CSS-only, no images)
- Background: very subtle horizontal gradient bands like ocean depth layers
- Animations use longer, breathing-rhythm timing (3-4s cycles, ease-in-out)
- Status dot breathes slowly like a tide — longer period, gentler
- Building section border uses a subtle blue glow
- Scramble animation resolves with a wave-like sweep (already L-to-R)
- Cards have slightly more rounded corners — smoothed like beach stones

### Animation adjustments
- Scramble charset: more fluid characters — tildes, waves
- Idle character: `~` (tilde) — the universal wave character
- Breathing rhythm: all pulse animations slow down, use ease-in-out
- Transitions feel like gentle currents — 0.3s ease-in-out minimum

### Typography
- Same fonts (JetBrains Mono + Inter)
- The mono font reads differently in blue-tinted context — more submarine terminal

### What NOT to do
- No wave illustrations or ocean imagery
- No water/splash effects or animated wave borders
- No gradient borders that try too hard
- Keep it as clean as the current — just shift the temperature cool
- The ocean feel comes from color temperature, rhythm, and spacing
- Don't overdo the horizontal motifs
