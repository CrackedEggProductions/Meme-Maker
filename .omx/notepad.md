# Priority Context

Meme Builder redesign target: first-class Text/Image mode split, draggable caption-box UI for image memes, per-box typography controls, dynamic add/remove text boxes, and New Image/Replace Image workflow. Shared frame/icon controls stay available across modes.

# Working Memory

- 2026-07-01: Saved redesign plan in `.omx/caption-ui-redesign-plan.md` before implementation. Key direction: stop extending fixed top/bottom captions; replace them with frontend-managed caption boxes whose positions/styles are rendered back through Python for final PNG output.
- 2026-07-01: Completed first redesign slice. App now has a first-class Text/Image mode split in the left panel, separate text-card typography settings, and Choose/Replace/New Image workflow controls. Added `caption_boxes` state groundwork while legacy top/bottom rendering remains in place for image mode until draggable overlay work begins.
- 2026-07-01: Completed phase 2 slice. Image mode preview now has selectable draggable caption-box outlines backed by normalized `caption_boxes` state, and the Python renderer now honors caption box geometry for preview/save while still using shared legacy caption styling.
- 2026-07-01: Completed phase 3 slice. Image mode now uses a real caption-box inspector with per-box text, font, size, and color controls plus Add/Delete box workflow. Legacy top/bottom fields are gone from the UI; caption boxes are now the actual editing surface.
- 2026-07-01: Added next parity slice. Preview overlay now shows actual caption text inside each box and supports bottom-right mouse resize handles. Drag/resize updates normalized geometry live, while save/preview still run through Python render for final output.

# MANUAL
