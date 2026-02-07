# MidJourney Style Guide for LetterGnome

## Core Parameters for Consistency

### `--sref` (Style Reference)
The **key tool** for pack-level visual consistency. Every wordset image in a pack should use the same `--sref` value.

```
--sref <code>          # Numeric code (e.g., --sref 2213253170)
--sref <url>           # Image URL as style source
--sref <code1> <code2> # Combine multiple styles
--sref <code1>::2 <code2>::1  # Weighted combination
--sref random          # Discover new styles (MJ reveals the code after)
```

**Important:** Use `--sv 4` for legacy sref codes, `--sv 6` for newer ones. If no `--sv` is specified, MJ uses latest version.

### `--cref` (Character Reference)
For **gnome character consistency** across a pack:
```
--cref <url>           # Reference image URL for character identity
--cw 100               # Full character copy (face + hair + clothing)
--cw 0                 # Face only (lets scene dictate clothing)
```

### `--s` (Stylize)
Controls how "artistic" vs "literal" MJ interprets the prompt:
- `--s 0-100`: More literal, closer to prompt
- `--s 100-500`: Default range, balanced
- `--s 500-1000`: More artistic, MJ takes liberties

### `--c` (Chaos)
Controls variation between the 4 grid images:
- `--c 0`: All 4 very similar
- `--c 25`: Moderate variation (good default)
- `--c 50-100`: Wild variation (good for exploration)

### `--weird` (Weirdness)
Pushes results toward unusual/unexpected territory:
- `--weird 0`: Normal
- `--weird 1-50`: Subtly unusual
- `--weird 50-250`: Increasingly bizarre

---

## LetterGnome Art Direction

### Locked Style: Breathed-Larson
From MEMORY.md — the official LetterGnome comic style:

> **Breathed wit + Larson absurdism** — Berkeley Breathed's rich satirical rendering meets Gary Larson's deadpan absurdist concepts.

### Base Prompt Template
```
Square format 1:1 single panel comic. [SCENE DESCRIPTION]. 
Rich detailed watercolor, satirical expressive faces, lush crosshatching, 
deadpan absurdist humor. No text, no signature, no gnome.
--ar 1:1 --s [200-400] --c 25
```

### With Style Reference (for pack consistency)
```
[SCENE DESCRIPTION]. Rich detailed watercolor, satirical expressive faces, 
deadpan absurdist humor. No text, no signature.
--ar 1:1 --sref <PACK_STYLE_CODE> --s 300 --c 25
```

### With Character Reference (gnome consistency)
```
[SCENE WITH GNOME]. Rich detailed watercolor, satirical expressive faces.
No text, no signature.
--ar 1:1 --sref <PACK_STYLE_CODE> --cref <GNOME_REF_URL> --cw 100 --s 300
```

---

## Pack Workflow

### Phase 1: Establish Pack Style
1. Generate a "hero image" for the pack that nails the aesthetic
2. Use that image as `--sref <hero_image_url>` for all wordsets in the pack
3. OR find/create an `--sref` code that matches

### Phase 2: Generate Wordset Images
For each wordset in the pack:
```bash
mj imagine "[scene for wordset] --ar 1:1 --sref <pack_style>" --wait
```

### Phase 3: Review & Assign
```bash
# Review in Telegram (Zero sends image, Chris approves)
# On approve:
mj assign <jobId> <wordsetId> --upscale 1
```

### Phase 4: Pack Cover
```bash
mj imagine "[pack theme scene] --ar 16:9 --sref <pack_style>" --wait
mj assign <jobId> <packId> -t pack --upscale 1
```

---

## Image Dimensions

| Type | Ratio | MJ Parameter |
|------|-------|-------------|
| Wordset image | 1:1 square | `--ar 1:1` |
| Pack cover | 16:9 landscape | `--ar 16:9` |

---

## Style Discovery Process

### Method 1: Random SREF Exploration
```bash
mj imagine "a gnome in a library --ar 1:1 --sref random --s 300" --wait
# MJ reveals the sref code in the result
# If you like it, save the code for the pack
```

### Method 2: Image-Based Style Reference
Upload or find an image with the aesthetic you want:
```bash
mj imagine "a gnome fishing --ar 1:1 --sref https://example.com/style-image.jpg" --wait
```

### Method 3: SREF Code Libraries
- https://sref-midjourney.com — Categorized sref code library
- https://midlibrary.io — Styles and sref codes
- https://www.lummi.ai/sref-codes — 80+ curated codes
- https://promptsref.com — Prompts + sref combos

### Method 4: Style Creator (Discord)
Use MJ's `/tune` command in Discord to create custom sref codes:
1. Provide a prompt
2. MJ generates a grid of style options
3. Pick the ones you like
4. MJ creates a custom sref code

---

## Prompt Engineering Tips

### DO
- **Scene descriptions**: "a gnome discovering his mailbox is a portal"
- **Mood/atmosphere**: "moody twilight", "bright morning chaos"
- **Specific art techniques**: "rich watercolor", "lush crosshatching", "ink wash"
- **Composition hints**: "single panel", "wide shot", "close-up"
- **Negative instructions**: "no text", "no signature", "no speech bubbles"

### DON'T
- Don't use artist names (ethical + MJ may block)
- Don't overload with adjectives (pick 3-5 key descriptors)
- Don't describe text in the image (MJ can't reliably render text)
- Don't use "Far Side style" (use the techniques instead)

### Style Keyword Combos
```
# Breathed-Larson equivalent without naming artists:
"rich satirical watercolor illustration, deadpan absurdist single-panel comic, 
 expressive character faces, lush detail, warm colors with edge"

# Variations:
"editorial cartoon watercolor, single panel gag"
"New Yorker cartoon style, rich detail, dry humor"
"satirical illustration, crosshatching, absurdist scenario"
```

---

## Saved Pack Styles

Record pack styles here as we create them:

| Pack | SREF Code/URL | Notes |
|------|--------------|-------|
| *(to be filled)* | | |

---

## CLI Quick Reference

```bash
# Generate with style reference
mj imagine "scene --ar 1:1 --sref 12345" --wait

# Generate and assign in one step
mj gen wordset 7748 "scene --ar 1:1 --sref 12345"

# Assign existing job to wordset
mj assign <jobId> <wordsetId> --upscale 1

# Assign to pack
mj assign <jobId> <packId> -t pack --upscale 1

# List available actions on a result
mj actions <jobId>

# Vary if not quite right
mj vs <jobId>   # subtle
mj vv <jobId>   # strong
```
