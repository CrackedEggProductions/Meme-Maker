# Meme Builder Caption UI Redesign Plan

Date: 2026-07-01

## Objective

Shift Meme Builder away from the current fixed top/bottom caption workflow and toward a meme-site-style editor:

- clear `Text / Image` mode split
- draggable caption boxes for image memes
- per-box font, font size, and font color controls
- support for adding extra text boxes beyond the default two
- `Choose Image`, `Replace Image`, and `New Image` actions
- shared frame and icon controls that remain available in both modes
- text mode retaining its own text-card typography controls

## Product Direction

### Image Mode

Purpose:
- place text directly on an uploaded image using draggable caption boxes

Needed controls:
- `Choose Image`
- `Replace Image`
- `New Image`
- caption box list
- per-box text
- per-box font
- per-box font size
- per-box font color
- add/remove box controls
- frame/icon controls

Expected interaction:
- image loads into preview
- caption boxes appear on top of preview
- user drags boxes with mouse
- user selects a box and edits its text/style in the caption panel
- preview reflects layout clearly
- save renders the same box positions/styles into final PNG

### Text Mode

Purpose:
- generate a text-based card without an uploaded source image

Needed controls:
- source text
- canvas width/height
- text-card font
- text-card font size
- text-card font color
- frame/icon controls

Expected interaction:
- no image-upload controls shown
- no meme caption-box editor shown unless explicitly added later
- preview renders the text card directly

## Architectural Change

Current state:
- renderer assumes two special captions: `top` and `bottom`
- layout is calculated in fixed top/bottom zones in Python
- frontend has no concept of draggable overlay boxes

Target state:
- frontend owns a list of caption boxes
- each caption box has stable ID and normalized geometry
- renderer receives an array of caption box definitions
- final PNG render uses those explicit boxes instead of fixed top/bottom regions

## Caption Box Data Model

Each caption box should eventually carry:

- `id`
- `text`
- `x_percent`
- `y_percent`
- `width_percent`
- `height_percent`
- `font_path`
- `font_name`
- `font_size_percent`
- `text_color`
- optional later:
  - `stroke_color`
  - `stroke_width`
  - `text_align`
  - `locked`

For first pass, use normalized percentages so box layout survives different preview/render sizes.

## Implementation Phases

### Phase 1: Data Model and Mode Split

- replace fixed top/bottom caption settings with caption-box array settings
- introduce first-class `Text / Image` mode switch in the left panel
- hide irrelevant controls depending on mode
- keep existing frame/icon settings intact
- add `Choose Image`, `Replace Image`, `New Image` control group for image mode

Definition of done:
- app state cleanly separates image workflow from text-card workflow
- no duplicate mixed-mode clutter in left panel

### Phase 2: Frontend Caption Overlay

- add overlay layer on preview surface
- render caption boxes as selectable draggable boxes
- allow box dragging with mouse
- show visible bounds/handles
- highlight selected box
- keep preview scale and overlay scale aligned

Definition of done:
- user can visually move caption boxes around image
- selected box state stays in sync with panel controls

### Phase 3: Caption Panel Redesign

- replace fixed top/bottom fields with caption-box inspector UI
- show one collapsible/editor card per caption box
- allow:
  - edit text
  - choose font
  - set font size
  - set font color
- add `Add Text Box`
- add `Delete Text Box`

Definition of done:
- at least three boxes can exist and be edited independently
- user can create a third one-off box for a meme

### Phase 4: Renderer Rewrite for Caption Boxes

- update Python render path to accept caption-box array
- draw each box using explicit geometry instead of top/bottom regions
- preserve blank-line behavior inside boxes
- match frontend preview placement as closely as possible

Definition of done:
- saved PNG matches visual box positions/styles from preview

### Phase 5: Workflow Polish

- `New Image`: reset meme state to defaults and clear current image
- `Replace Image`: keep caption/frame setup, swap source image only
- improve empty-state messages
- preserve sensible defaults for first and second boxes
- optional preview outlines toggle if needed

Definition of done:
- starting a new meme or iterating on a current meme is low-friction

## Suggested Initial Defaults

In image mode on new image:
- create two boxes by default
- box 1 near top, centered width
- box 2 near bottom, centered width
- both editable immediately

In text mode:
- no caption-box overlay by default
- show text-card controls only

## Risks and Complexity

Moderate complexity:
- preview overlay math
- keeping draggable overlay and final renderer aligned
- managing per-box state cleanly

Lower complexity:
- mode switch
- add/remove box controls
- per-box typography panel
- new image / replace image actions

Biggest implementation risk:
- building a preview system that feels accurate enough that save output does not surprise the user

## Verification Strategy

For each phase:

- `npm run check`
- `npm test`

For caption overlay phases:

- direct manual preview tests with:
  - one box
  - two default boxes
  - three boxes
  - different fonts/sizes/colors
  - image replace without reset
  - new image full reset

For renderer parity:

- compare preview placement against saved PNG output
- test both large and small images
- test long wrapped text and blank lines

## Recommended Build Order

1. Refactor state to support caption-box arrays and mode split.
2. Build the overlay selection/dragging layer.
3. Build the caption-box inspector panel.
4. Add add/remove box workflow.
5. Rewrite final renderer to consume caption-box arrays.
6. Add `New Image` and `Replace Image` actions.
7. Polish parity and defaults.

## Notes for Resume

- Do not keep extending the legacy fixed top/bottom caption UI.
- Treat text-card typography and image-caption typography as separate systems.
- Preserve current frame/icon behavior unless a redesign decision explicitly changes it.
- Preview fidelity matters more than squeezing in extra controls early.
