#!/usr/bin/env python3
"""Frame Maker v2 - standalone GUI framer with live preview and full controls."""

from __future__ import annotations

import math
import random
import threading
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

APP_VERSION = "2.5.0"

PALETTE = {"black": (0, 0, 0), "white": (255, 255, 255), "red": (255, 0, 0)}
ALLOWED_INPUT_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}
PREVIEW_MAX_SIZE = (520, 520)

PATTERN_POLKA = "polka"
PATTERN_SPLATTER = "splatter"
PATTERN_MIXED = "mixed"
CORNER_OPTIONS = ("top-left", "top-right", "bottom-left", "bottom-right", "center")
ORIENTATION_RANDOM = "random"
ORIENTATION_GRID = "grid"
ORIENTATION_DIAGONAL = "diagonal"


def remap_slider_percent(value: int, target_max: int) -> int:
    raw = max(1, min(100, int(value)))
    scaled = 1 + round((raw - 1) * (target_max - 1) / 99)
    return max(1, min(target_max, scaled))


def find_file_case_insensitive(folder: Path, wanted_name: str) -> Path:
    wanted = wanted_name.lower()
    for p in folder.iterdir():
        if p.is_file() and p.name.lower() == wanted:
            return p
    raise FileNotFoundError(f"Missing required file: {wanted_name}")


def list_input_images(input_dir: Path) -> list[Path]:
    if not input_dir.exists():
        raise FileNotFoundError("Missing Input folder next to frames2.py")

    images = [
        p for p in sorted(input_dir.iterdir())
        if p.is_file() and p.suffix.lower() in ALLOWED_INPUT_EXTS
    ]
    if not images:
        raise FileNotFoundError("No supported images found in Input folder")
    return images


def parse_hex_color(value: str, fallback: tuple[int, int, int]) -> tuple[int, int, int]:
    raw = str(value or "").strip().lstrip("#")
    if len(raw) != 6:
        return fallback
    try:
        return tuple(int(raw[index:index + 2], 16) for index in (0, 2, 4))
    except ValueError:
        return fallback


def normalize_caption_text(value: str) -> str:
    lines = [line.strip() for line in str(value or "").splitlines()]
    return "\n".join(lines)


def load_caption_font(font_path: str, font_size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    size = max(12, int(font_size))
    trimmed_path = str(font_path or "").strip()
    if trimmed_path:
        try:
            return ImageFont.truetype(trimmed_path, size=size)
        except OSError:
            pass

    for fallback_name in ("Impact.ttf", "arialbd.ttf", "Arial Bold.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(fallback_name, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def wrap_text_to_width(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.ImageFont | ImageFont.FreeTypeFont,
    max_width: int,
    stroke_width: int,
) -> str:
    paragraphs = [paragraph.strip() for paragraph in str(text or "").splitlines()] or [""]
    wrapped_lines: list[str] = []

    for paragraph in paragraphs:
        if not paragraph:
            wrapped_lines.append("")
            continue

        words = paragraph.split()
        current = words[0]
        for word in words[1:]:
            candidate = f"{current} {word}"
            bbox = draw.textbbox((0, 0), candidate, font=font, stroke_width=stroke_width)
            if bbox[2] - bbox[0] <= max_width:
                current = candidate
                continue
            wrapped_lines.append(current)
            current = word
        wrapped_lines.append(current)

    return "\n".join(wrapped_lines)


def fit_caption_block(
    draw: ImageDraw.ImageDraw,
    text: str,
    font_path: str,
    requested_size: int,
    max_width: int,
    max_height: int,
    stroke_width: int,
    min_size: int = 12,
) -> tuple[ImageFont.ImageFont | ImageFont.FreeTypeFont, str, tuple[int, int, int, int], int]:
    minimum_size = max(6, int(min_size))
    size = max(minimum_size, requested_size)
    while size >= minimum_size:
        font = load_caption_font(font_path, size)
        spacing = max(2, size // 7)
        wrapped = wrap_text_to_width(draw, text, font, max_width, stroke_width)
        bbox = draw.multiline_textbbox(
            (0, 0),
            wrapped,
            font=font,
            align="center",
            spacing=spacing,
            stroke_width=stroke_width,
        )
        width = bbox[2] - bbox[0]
        height = bbox[3] - bbox[1]
        if width <= max_width and height <= max_height:
            return font, wrapped, bbox, spacing
        size -= 2

    font = load_caption_font(font_path, minimum_size)
    spacing = max(2, minimum_size // 7)
    wrapped = wrap_text_to_width(draw, text, font, max_width, stroke_width)
    bbox = draw.multiline_textbbox(
        (0, 0),
        wrapped,
        font=font,
        align="center",
        spacing=spacing,
        stroke_width=stroke_width,
    )
    return font, wrapped, bbox, spacing


def apply_meme_text(
    base_image: Image.Image,
    top_text: str,
    bottom_text: str,
    font_path: str,
    font_size_percent: int,
    text_color: str,
    stroke_color: str,
    margin_percent: int,
    caption_boxes: list[dict] | None = None,
) -> Image.Image:
    image = base_image.copy()
    draw = ImageDraw.Draw(image)
    width, height = image.size
    requested_size = max(16, int(round(height * max(4, font_size_percent) / 100.0)))
    stroke_width = max(2, int(round(requested_size * 0.085)))
    fill = parse_hex_color(text_color, (255, 255, 255))
    stroke_fill = parse_hex_color(stroke_color, (0, 0, 0))

    boxes = caption_boxes or [
        {"id": "caption-top", "role": "top", "text": top_text, "x_percent": 5, "y_percent": 4, "width_percent": 90, "height_percent": 22},
        {"id": "caption-bottom", "role": "bottom", "text": bottom_text, "x_percent": 5, "y_percent": 74, "width_percent": 90, "height_percent": 22},
    ]

    any_text = False
    for box in boxes:
        text = normalize_caption_text(box.get("text", ""))
        if not text:
            continue
        any_text = True
        box_left = max(0, min(width - 1, int(round(width * max(0.0, min(100.0, float(box.get("x_percent", 5)))) / 100.0))))
        box_top = max(0, min(height - 1, int(round(height * max(0.0, min(100.0, float(box.get("y_percent", 4)))) / 100.0))))
        box_width_px = max(40, int(round(width * max(1.0, min(100.0, float(box.get("width_percent", 90)))) / 100.0)))
        box_height_px = max(36, int(round(height * max(1.0, min(100.0, float(box.get("height_percent", 22)))) / 100.0)))
        box_width_px = min(box_width_px, width - box_left)
        box_height_px = min(box_height_px, height - box_top)
        local_font_path = str(box.get("font_path", "") or font_path)
        local_font_size_percent = int(box.get("font_size_percent", font_size_percent))
        local_requested_size = max(16, int(round(height * max(4, local_font_size_percent) / 100.0)))
        local_text_color = parse_hex_color(str(box.get("text_color", "") or text_color), fill)

        font, wrapped, bbox, spacing = fit_caption_block(
            draw,
            text,
            local_font_path,
            local_requested_size,
            box_width_px,
            box_height_px,
            stroke_width,
        )
        box_width = bbox[2] - bbox[0]
        box_height = bbox[3] - bbox[1]
        draw_x = box_left + ((box_width_px - box_width) // 2) - bbox[0]
        draw_y = box_top + ((box_height_px - box_height) // 2) - bbox[1]
        draw.multiline_text(
            (draw_x, draw_y),
            wrapped,
            font=font,
            fill=local_text_color + (255,),
            align="center",
            spacing=spacing,
            stroke_width=stroke_width,
            stroke_fill=stroke_fill + (255,),
        )

    if not any_text:
        return base_image
    return image


def create_text_card(
    source_text: str,
    font_path: str,
    font_size_percent: int,
    canvas_width: int,
    canvas_height: int,
    text_color: str = "#2d1f14",
    background_color: str = "#fff8f0",
) -> Image.Image:
    normalized_text = normalize_caption_text(source_text)
    if not normalized_text:
        raise ValueError("Enter the text you want turned into an image first.")

    width = max(400, min(2400, int(canvas_width)))
    height = max(400, min(2400, int(canvas_height)))
    background_rgb = parse_hex_color(background_color, (255, 248, 240))
    text_rgb = parse_hex_color(text_color, (45, 31, 20))
    image = Image.new("RGBA", (width, height), background_rgb + (255,))
    draw = ImageDraw.Draw(image)
    margin = max(24, int(round(min(width, height) * 0.06)))
    max_width = max(60, width - (margin * 2))
    max_height = max(80, height - (margin * 2))
    requested_size = max(12, int(round(min(width, height) * max(2, font_size_percent) / 100.0)))
    stroke_width = 0
    font, wrapped, bbox, spacing = fit_caption_block(
        draw,
        normalized_text,
        font_path,
        requested_size,
        max_width,
        max_height,
        stroke_width,
        min_size=8,
    )
    box_width = bbox[2] - bbox[0]
    box_height = bbox[3] - bbox[1]
    draw_x = ((width - box_width) // 2) - bbox[0]
    draw_y = ((height - box_height) // 2) - bbox[1]
    draw.multiline_text(
        (draw_x, draw_y),
        wrapped,
        font=font,
        fill=text_rgb + (255,),
        align="center",
        spacing=spacing,
    )
    return image


def scale_to_fit(img: Image.Image, max_w: int, max_h: int) -> Image.Image:
    w, h = img.size
    ratio = min(max_w / max(w, 1), max_h / max(h, 1))
    ratio = max(ratio, 0.0001)
    nw = max(1, int(round(w * ratio)))
    nh = max(1, int(round(h * ratio)))
    return img.resize((nw, nh), Image.LANCZOS)


def choose_color_roles(
    background: str = "auto", pattern: str = "auto", border: str = "auto"
) -> tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int]]:
    """Keep explicit choices, including repeats. Auto draws without replacement."""
    roles = (background, pattern, border)
    if any(role != "auto" and role not in PALETTE for role in roles):
        raise ValueError("Choose auto, black, red or white for each frame color.")
    available = [rgb for name, rgb in PALETTE.items() if name not in roles]
    random.shuffle(available)
    colors = iter(available)
    bg, dots, edge = (next(colors) if name == "auto" else PALETTE[name] for name in roles)
    return bg, dots, edge


def apply_opacity(layer: Image.Image, opacity_percent: int) -> Image.Image:
    opacity = max(0, min(100, opacity_percent)) / 100.0
    if opacity >= 0.999:
        return layer
    adjusted = layer.copy()
    alpha = adjusted.getchannel("A")
    alpha = alpha.point(lambda a: int(a * opacity))
    adjusted.putalpha(alpha)
    return adjusted


def point_from_angle(cx: float, cy: float, angle: float, distance: float) -> tuple[float, float]:
    return cx + math.cos(angle) * distance, cy + math.sin(angle) * distance


def draw_irregular_blob(
    draw: ImageDraw.ImageDraw,
    cx: float,
    cy: float,
    radius: float,
    fill_color: tuple[int, int, int, int],
) -> None:
    point_count = random.randint(9, 16)
    angle_offset = random.random() * math.tau
    points: list[tuple[float, float]] = []

    for index in range(point_count):
        angle = angle_offset + (math.tau * index / point_count) + random.uniform(-0.14, 0.14)
        local_radius = radius * random.uniform(0.58, 1.32)
        points.append(point_from_angle(cx, cy, angle, local_radius))

    draw.polygon(points, fill=fill_color)

    lobe_count = random.randint(1, 3)
    for _ in range(lobe_count):
        lobe_angle = random.random() * math.tau
        lobe_radius = radius * random.uniform(0.24, 0.48)
        lobe_distance = radius * random.uniform(0.3, 0.8)
        lx, ly = point_from_angle(cx, cy, lobe_angle, lobe_distance)
        draw.ellipse(
            (lx - lobe_radius, ly - lobe_radius, lx + lobe_radius, ly + lobe_radius),
            fill=fill_color,
        )


def draw_splatter_drip(
    draw: ImageDraw.ImageDraw,
    cx: float,
    cy: float,
    angle: float,
    radius: float,
    fill_color: tuple[int, int, int, int],
) -> None:
    drip_length = radius * random.uniform(1.7, 3.8)
    drip_width = max(1, int(round(radius * random.uniform(0.14, 0.3))))
    end_x, end_y = point_from_angle(cx, cy, angle, drip_length)
    draw.line((cx, cy, end_x, end_y), fill=fill_color, width=drip_width)
    tip_radius = max(1.0, radius * random.uniform(0.16, 0.35))
    draw.ellipse(
        (end_x - tip_radius, end_y - tip_radius, end_x + tip_radius, end_y + tip_radius),
        fill=fill_color,
    )


def draw_splatter_cluster(
    draw: ImageDraw.ImageDraw,
    canvas_size: tuple[int, int],
    anchor_x: float,
    anchor_y: float,
    radius: float,
    fill_color: tuple[int, int, int, int],
) -> None:
    width, height = canvas_size
    outward_angle = math.atan2(anchor_y - (height / 2), anchor_x - (width / 2))

    draw_irregular_blob(draw, anchor_x, anchor_y, radius, fill_color)

    satellite_count = random.randint(5, 11)
    for _ in range(satellite_count):
        angle = outward_angle + random.uniform(-2.0, 2.0)
        distance = radius * random.uniform(1.1, 3.5)
        droplet_radius = radius * random.uniform(0.08, 0.36)
        dx, dy = point_from_angle(anchor_x, anchor_y, angle, distance)
        draw.ellipse(
            (dx - droplet_radius, dy - droplet_radius, dx + droplet_radius, dy + droplet_radius),
            fill=fill_color,
        )

    drip_count = random.randint(0, 2)
    for _ in range(drip_count):
        drip_angle = outward_angle + random.uniform(-0.75, 0.75)
        draw_splatter_drip(draw, anchor_x, anchor_y, drip_angle, radius, fill_color)


def corner_position(canvas_wh: tuple[int, int], overlay_wh: tuple[int, int], corner: str) -> tuple[int, int]:
    cw, ch = canvas_wh
    ow, oh = overlay_wh
    left_x = 0
    right_x = cw - ow
    top_y = 0
    bottom_y = ch - oh
    center_x = (cw - ow) // 2
    center_y = (ch - oh) // 2

    if corner == "top-left":
        return left_x, top_y
    if corner == "top-right":
        return right_x, top_y
    if corner == "bottom-left":
        return left_x, bottom_y
    if corner == "center":
        return center_x, center_y
    return right_x, bottom_y


def paste_corner_logo(base: Image.Image, logo: Image.Image, corner: str, icon_scale_percent: int) -> None:
    cw, ch = base.size
    max_scale_percent = 100 if corner == "center" else 30
    icon_scale = max(1, min(max_scale_percent, icon_scale_percent)) / 100.0
    logo_target_w = max(1, int(round(cw * icon_scale)))
    max_height_ratio = 0.7 if corner == "center" else 0.35
    scaled = scale_to_fit(logo, logo_target_w, max(1, int(round(ch * max_height_ratio))))
    base.alpha_composite(scaled, corner_position(base.size, scaled.size, corner))


def create_splatter_background(
    size: tuple[int, int],
    bg_color: tuple[int, int, int],
    dot_color: tuple[int, int, int],
    dot_size_percent: int,
    dot_gap_percent: int,
    dot_size_random: bool,
    dot_gap_random: bool,
) -> Image.Image:
    w, h = size
    layer = Image.new("RGBA", size, bg_color + (255,))
    draw = ImageDraw.Draw(layer)

    base = min(w, h)
    effective_dot_size = remap_slider_percent(dot_size_percent, 50)
    effective_dot_gap = remap_slider_percent(dot_gap_percent, 25)
    size_factor = (random.randint(5, effective_dot_size) if dot_size_random else effective_dot_size) / 100.0
    gap_factor = (random.randint(5, effective_dot_gap) if dot_gap_random else effective_dot_gap) / 100.0

    min_r = max(6, int(base * (0.006 + 0.022 * size_factor)))
    max_r = max(min_r + 6, int(base * (0.015 + 0.06 * size_factor)))

    # Splatter reads better as a smaller number of irregular clusters
    # rather than a huge number of circles.
    density = max(0.000018, 0.00024 * (1.05 - gap_factor))
    count = max(16, int(w * h * density))
    edge_band = max(max_r * 3, int(base * 0.16))
    fill_color = dot_color + (255,)

    def random_edge_point(radius: int) -> tuple[int, int]:
        band = max(radius * 2, edge_band)
        side = random.choice(("top", "right", "bottom", "left"))
        if side == "top":
            return random.randint(-radius, w + radius), random.randint(-radius, min(h + radius, band))
        if side == "right":
            return random.randint(max(-radius, w - band), w + radius), random.randint(-radius, h + radius)
        if side == "bottom":
            return random.randint(-radius, w + radius), random.randint(max(-radius, h - band), h + radius)
        return random.randint(-radius, min(w + radius, band)), random.randint(-radius, h + radius)

    for _ in range(count):
        r = random.randint(min_r, max_r)
        if random.random() < 0.82:
            x, y = random_edge_point(r)
        else:
            x = random.randint(-r, w + r)
            y = random.randint(-r, h + r)
        draw_splatter_cluster(draw, size, x, y, r, fill_color)

    mist_count = max(40, int(count * random.uniform(2.2, 3.4)))
    for _ in range(mist_count):
        droplet_radius = random.uniform(1.0, max(2.0, min_r * 0.22))
        if random.random() < 0.85:
            x, y = random_edge_point(int(max(2, droplet_radius * 2)))
        else:
            x = random.randint(0, w)
            y = random.randint(0, h)
        draw.ellipse(
            (x - droplet_radius, y - droplet_radius, x + droplet_radius, y + droplet_radius),
            fill=fill_color,
        )

    return layer


def create_polka_background(
    size: tuple[int, int],
    bg_color: tuple[int, int, int],
    dot_color: tuple[int, int, int],
    dot_size_percent: int,
    dot_gap_percent: int,
    orientation_mode: str,
    dot_size_random: bool,
    dot_gap_random: bool,
    orientation_random: bool,
) -> Image.Image:
    w, h = size
    layer = Image.new("RGBA", size, bg_color + (255,))
    draw = ImageDraw.Draw(layer)

    base = min(w, h)
    size_factor = (random.randint(5, 100) if dot_size_random else dot_size_percent) / 100.0
    gap_factor = (random.randint(5, 100) if dot_gap_random else dot_gap_percent) / 100.0

    dot_radius = max(1, int(base * (0.004 + 0.024 * size_factor)))
    gap = max(1, int(base * (0.005 + 0.050 * gap_factor)))
    tile = max(dot_radius * 2 + gap, dot_radius * 3)

    if orientation_random:
        diagonal = random.random() < 0.5
    else:
        diagonal = orientation_mode == ORIENTATION_DIAGONAL

    row_offset = tile // 2 if diagonal else 0
    for y in range(-tile, h + tile, tile):
        row_idx = (y + tile) // tile
        x_offset = row_offset if diagonal and (row_idx % 2) else 0
        for x in range(-tile, w + tile, tile):
            cx = x + x_offset
            cy = y
            draw.ellipse((cx - dot_radius, cy - dot_radius, cx + dot_radius, cy + dot_radius), fill=dot_color + (255,))

    return layer


def create_dotted_background(
    size: tuple[int, int],
    bg_color: tuple[int, int, int],
    dot_color: tuple[int, int, int],
    pattern_mode: str,
    polka_primary_weight: float,
    dot_size_percent: int,
    dot_gap_percent: int,
    orientation_mode: str,
    dot_size_random: bool,
    dot_gap_random: bool,
    orientation_random: bool,
) -> tuple[Image.Image, str]:
    use_polka = pattern_mode == PATTERN_POLKA or (
        pattern_mode == PATTERN_MIXED and random.random() < polka_primary_weight
    )
    if use_polka:
        return (
            create_polka_background(
                size,
                bg_color,
                dot_color,
                dot_size_percent,
                dot_gap_percent,
                orientation_mode,
                dot_size_random,
                dot_gap_random,
                orientation_random,
            ),
            PATTERN_POLKA,
        )

    return (
        create_splatter_background(
            size,
            bg_color,
            dot_color,
            dot_size_percent,
            dot_gap_percent,
            dot_size_random,
            dot_gap_random,
        ),
        PATTERN_SPLATTER,
    )


def render_frame(
    img_path: Path | None,
    sigil: Image.Image,
    logo_a: Image.Image,
    logo_b: Image.Image,
    pattern_mode: str,
    polka_primary_weight: float,
    background_scale_percent: int,
    border_width: int,
    sigil_scale_percent: int,
    logo_a_corner: str,
    logo_b_corner: str,
    logo_a_scale_percent: int,
    logo_b_scale_percent: int,
    frame_opacity_percent: int,
    dot_size_percent: int,
    dot_gap_percent: int,
    dot_orientation: str,
    dot_size_random: bool,
    dot_gap_random: bool,
    dot_orientation_random: bool,
    source_mode: str = "image",
    source_text: str = "",
    source_canvas_width: int = 1080,
    source_canvas_height: int = 1080,
    source_text_font_size_percent: int = 16,
    source_text_font_path: str = "",
    source_text_font_name: str = "",
    source_text_color: str = "#2d1f14",
    include_logo_b: bool = False,
    logos_follow_frame_opacity: bool = True,
    logo_a_scale_adjust_percent: int = 0,
    meme_top_text: str = "",
    meme_bottom_text: str = "",
    meme_font_path: str = "",
    meme_font_name: str = "",
    meme_font_size_percent: int = 11,
    meme_text_color: str = "#ffffff",
    meme_stroke_color: str = "#000000",
    meme_margin_percent: int = 5,
    caption_boxes: list[dict] | None = None,
    frame_background_color: str = "auto",
    frame_pattern_color: str = "auto",
    frame_border_color: str = "auto",
) -> tuple[Image.Image, str]:
    if str(source_mode or "image").strip().lower() == "text":
        src = create_text_card(
            source_text=source_text,
            font_path=source_text_font_path,
            font_size_percent=source_text_font_size_percent,
            canvas_width=source_canvas_width,
            canvas_height=source_canvas_height,
            text_color=source_text_color,
        )
    else:
        if img_path is None:
            raise ValueError("Choose an input image first.")
        with Image.open(img_path) as source:
            src = ImageOps.exif_transpose(source).convert("RGBA")

    src = apply_meme_text(
        src,
        meme_top_text,
        meme_bottom_text,
        meme_font_path,
        meme_font_size_percent,
        meme_text_color,
        meme_stroke_color,
        meme_margin_percent,
        caption_boxes,
    )

    sw, sh = src.size
    bg_scale = max(100, min(250, background_scale_percent)) / 100.0
    bw = max(1, border_width)
    sigil_scale = max(1, min(100, sigil_scale_percent)) / 100.0

    cw = max(sw + 2 * bw, int(round(sw * bg_scale)))
    ch = max(sh + 2 * bw, int(round(sh * bg_scale)))

    bg_color, dot_color, border_color = choose_color_roles(
        frame_background_color, frame_pattern_color, frame_border_color
    )
    frame_layer, used_pattern = create_dotted_background(
        (cw, ch),
        bg_color,
        dot_color,
        pattern_mode,
        polka_primary_weight,
        dot_size_percent,
        dot_gap_percent,
        dot_orientation,
        dot_size_random,
        dot_gap_random,
        dot_orientation_random,
    )

    sigil_scaled = scale_to_fit(sigil, int(round(sw * sigil_scale)), int(round(sh * sigil_scale)))
    sx = (cw - sigil_scaled.width) // 2
    sy = (ch - sigil_scaled.height) // 2
    frame_layer.alpha_composite(sigil_scaled, (sx, sy))

    px = (cw - sw) // 2
    py = (ch - sh) // 2

    draw = ImageDraw.Draw(frame_layer)
    draw.rectangle(
        (px - bw, py - bw, px + sw + bw - 1, py + sh + bw - 1),
        outline=border_color + (255,),
        width=bw,
    )

    frame_layer = apply_opacity(frame_layer, frame_opacity_percent)

    canvas = Image.new("RGBA", (cw, ch), (255, 255, 255, 255))
    canvas.alpha_composite(frame_layer)
    canvas.alpha_composite(src, (px, py))

    # Icons are always top-most.
    normalized_logo_a_corner = str(logo_a_corner or "").strip().lower()
    icon_opacity_percent = 7 if normalized_logo_a_corner == "center" else frame_opacity_percent
    corner_base_scale_percent = max(1.0, float(logo_a_scale_percent))
    icon_base_scale_percent = corner_base_scale_percent * 4.0 if normalized_logo_a_corner == "center" else corner_base_scale_percent
    icon_scale_multiplier = 1.0 + (max(-25, min(25, int(logo_a_scale_adjust_percent))) / 100.0)
    icon_scale_percent = max(1, int(round(icon_base_scale_percent * icon_scale_multiplier)))
    logo_a_to_paste = apply_opacity(logo_a, icon_opacity_percent)
    logo_b_to_paste = apply_opacity(logo_b, frame_opacity_percent)
    paste_corner_logo(canvas, logo_a_to_paste, logo_a_corner, icon_scale_percent)
    if include_logo_b:
        paste_corner_logo(canvas, logo_b_to_paste, logo_b_corner, logo_b_scale_percent)
    return canvas, used_pattern


def process_one(
    img_path: Path,
    output_dir: Path,
    sigil: Image.Image,
    logo_a: Image.Image,
    logo_b: Image.Image,
    **settings: int | float | str | bool,
) -> tuple[Path, str]:
    canvas, used_pattern = render_frame(img_path, sigil, logo_a, logo_b, **settings)
    output_dir.mkdir(exist_ok=True)
    out_path = output_dir / f"{img_path.stem}_framed.png"
    canvas.convert("RGB").save(out_path, "PNG")
    return out_path, used_pattern


class FrameMakerApp:
    def __init__(self, root: tk.Tk) -> None:
        global tk, messagebox, ImageTk
        import tkinter as tk
        from tkinter import messagebox
        from PIL import ImageTk

        self.root = root
        self.root.title(f"Frame Maker v{APP_VERSION}")
        self.root.geometry("1180x900")

        self.base_dir = Path(__file__).resolve().parent
        self.status_var = tk.StringVar(value="Ready. Tune settings, preview, then process.")
        self.preview_photo: ImageTk.PhotoImage | None = None
        self.preview_render_cache: Image.Image | None = None
        self.preview_signature: tuple[str, tuple[tuple[str, object], ...]] | None = None
        self.preview_used_pattern: str | None = None
        self.processed_images: set[str] = set()

        tk.Label(root, text="Frame Maker", font=("Arial", 16, "bold")).pack(pady=(10, 4))
        tk.Label(root, text="Fixed sigil/icons assets + control panel + live preview", font=("Arial", 10)).pack(pady=(0, 10))

        top = tk.Frame(root)
        top.pack(fill="both", expand=True, padx=12)

        controls = tk.Frame(top)
        controls.pack(side="left", fill="y", padx=(0, 10))

        self.input_image_var = tk.StringVar(value="")
        tk.Label(controls, text="Input image:").grid(row=0, column=0, padx=4, pady=4, sticky="w")
        self.input_image_menu = tk.OptionMenu(controls, self.input_image_var, "")
        self.input_image_menu.grid(row=0, column=1, padx=4, pady=4, sticky="we")

        self.pattern_mode_var = tk.StringVar(value=PATTERN_POLKA)
        tk.Label(controls, text="Dot pattern:").grid(row=1, column=0, padx=4, pady=4, sticky="w")
        tk.OptionMenu(controls, self.pattern_mode_var, PATTERN_POLKA, PATTERN_MIXED, PATTERN_SPLATTER).grid(row=1, column=1, padx=4, pady=4, sticky="we")

        self.logo_a_corner_var = tk.StringVar(value="bottom-right")
        tk.Label(controls, text="Logo corner (logo.png):").grid(row=2, column=0, padx=4, pady=4, sticky="w")
        tk.OptionMenu(controls, self.logo_a_corner_var, *CORNER_OPTIONS).grid(row=2, column=1, padx=4, pady=4, sticky="we")

        self.logo_b_corner_var = tk.StringVar(value="bottom-left")
        tk.Label(controls, text="Logo corner (Cracked Egg):").grid(row=3, column=0, padx=4, pady=4, sticky="w")
        tk.OptionMenu(controls, self.logo_b_corner_var, *CORNER_OPTIONS).grid(row=3, column=1, padx=4, pady=4, sticky="we")

        self.dot_orientation_var = tk.StringVar(value=ORIENTATION_DIAGONAL)
        tk.Label(controls, text="Dot orientation:").grid(row=4, column=0, padx=4, pady=4, sticky="w")
        tk.OptionMenu(controls, self.dot_orientation_var, ORIENTATION_GRID, ORIENTATION_DIAGONAL).grid(row=4, column=1, padx=4, pady=4, sticky="we")

        slider_box = tk.LabelFrame(controls, text="Variable Controls")
        slider_box.grid(row=5, column=0, columnspan=2, pady=(8, 6), sticky="we")

        self.logo_a_scale_var = tk.IntVar(value=15)
        tk.Label(slider_box, text="Logo.png scale % (1-20)").grid(row=0, column=0, sticky="w", padx=4)
        tk.Scale(slider_box, from_=1, to=20, orient="horizontal", variable=self.logo_a_scale_var).grid(row=1, column=0, sticky="we", padx=4)

        self.logo_b_scale_var = tk.IntVar(value=15)
        tk.Label(slider_box, text="Cracked Egg scale % (1-20)").grid(row=2, column=0, sticky="w", padx=4)
        tk.Scale(slider_box, from_=1, to=20, orient="horizontal", variable=self.logo_b_scale_var).grid(row=3, column=0, sticky="we", padx=4)

        self.border_width_var = tk.IntVar(value=10)
        tk.Label(slider_box, text="Border width (px)").grid(row=4, column=0, sticky="w", padx=4)
        tk.Scale(slider_box, from_=1, to=40, orient="horizontal", variable=self.border_width_var).grid(row=5, column=0, sticky="we", padx=4)

        self.background_scale_var = tk.IntVar(value=115)
        tk.Label(slider_box, text="Frame size % of image").grid(row=6, column=0, sticky="w", padx=4)
        tk.Scale(slider_box, from_=100, to=220, orient="horizontal", variable=self.background_scale_var).grid(row=7, column=0, sticky="we", padx=4)

        self.sigil_scale_var = tk.IntVar(value=50)
        tk.Label(slider_box, text="Sigil scale %").grid(row=8, column=0, sticky="w", padx=4)
        tk.Scale(slider_box, from_=10, to=100, orient="horizontal", variable=self.sigil_scale_var).grid(row=9, column=0, sticky="we", padx=4)

        self.frame_opacity_var = tk.IntVar(value=100)
        tk.Label(slider_box, text="Frame opacity %").grid(row=10, column=0, sticky="w", padx=4)
        tk.Scale(slider_box, from_=0, to=100, orient="horizontal", variable=self.frame_opacity_var).grid(row=11, column=0, sticky="we", padx=4)

        self.polka_weight_var = tk.IntVar(value=85)
        tk.Label(slider_box, text="Polka chance % (Mixed mode)").grid(row=12, column=0, sticky="w", padx=4)
        tk.Scale(slider_box, from_=0, to=100, orient="horizontal", variable=self.polka_weight_var).grid(row=13, column=0, sticky="we", padx=4)

        self.dot_size_var = tk.IntVar(value=35)
        tk.Label(slider_box, text="Dot size %").grid(row=14, column=0, sticky="w", padx=4)
        tk.Scale(slider_box, from_=1, to=100, orient="horizontal", variable=self.dot_size_var).grid(row=15, column=0, sticky="we", padx=4)
        self.dot_size_random_var = tk.BooleanVar(value=False)
        tk.Checkbutton(slider_box, text="Random dot size", variable=self.dot_size_random_var).grid(row=16, column=0, sticky="w", padx=4)

        self.dot_gap_var = tk.IntVar(value=40)
        tk.Label(slider_box, text="Dot distance %").grid(row=17, column=0, sticky="w", padx=4)
        tk.Scale(slider_box, from_=1, to=100, orient="horizontal", variable=self.dot_gap_var).grid(row=18, column=0, sticky="we", padx=4)
        self.dot_gap_random_var = tk.BooleanVar(value=False)
        tk.Checkbutton(slider_box, text="Random dot distance", variable=self.dot_gap_random_var).grid(row=19, column=0, sticky="w", padx=4)

        self.dot_orientation_random_var = tk.BooleanVar(value=False)
        tk.Checkbutton(slider_box, text="Random dot orientation", variable=self.dot_orientation_random_var).grid(row=20, column=0, sticky="w", padx=4)

        self.include_logo_b_var = tk.BooleanVar(value=False)
        tk.Checkbutton(slider_box, text="Include Cracked Egg logo", variable=self.include_logo_b_var).grid(row=21, column=0, sticky="w", padx=4)

        self.logos_follow_opacity_var = tk.BooleanVar(value=True)
        tk.Checkbutton(slider_box, text="Logos follow frame opacity", variable=self.logos_follow_opacity_var).grid(row=22, column=0, sticky="w", padx=4)

        slider_box.grid_columnconfigure(0, weight=1)
        controls.grid_columnconfigure(1, weight=1)

        buttons_row = tk.Frame(controls)
        buttons_row.grid(row=6, column=0, columnspan=2, pady=(8, 2), sticky="we")
        self.refresh_button = tk.Button(buttons_row, text="Refresh Inputs", command=self.refresh_options, width=14)
        self.refresh_button.pack(side="left", padx=3)
        self.preview_button = tk.Button(buttons_row, text="Generate Preview", command=self.generate_preview, width=14)
        self.preview_button.pack(side="left", padx=3)

        self.run_button = tk.Button(controls, text="Process Image", command=self.start_processing, width=30, height=2)
        self.run_button.grid(row=7, column=0, columnspan=2, pady=(8, 4), sticky="we")

        preview_container = tk.Frame(top, bd=1, relief="sunken")
        preview_container.pack(side="left", fill="both", expand=True)
        tk.Label(preview_container, text="Preview", font=("Arial", 11, "bold")).pack(pady=(6, 2))
        self.preview_label = tk.Label(preview_container, text="Click Generate Preview", bg="#f3f3f3")
        self.preview_label.pack(fill="both", expand=True, padx=8, pady=8)

        tk.Label(root, textvariable=self.status_var, anchor="w").pack(fill="x", padx=12)

        self.log = tk.Text(root, height=9, wrap="word")
        self.log.pack(fill="both", expand=True, padx=12, pady=12)
        self.log.configure(state="disabled")

        self.refresh_options()

    def _set_option_values(self, option_menu: tk.OptionMenu, variable: tk.StringVar, values: list[str], default_value: str) -> None:
        menu = option_menu["menu"]
        menu.delete(0, "end")
        for value in values:
            menu.add_command(label=value, command=tk._setit(variable, value))
        variable.set(default_value)

    def refresh_options(self) -> None:
        try:
            input_images = list_input_images(self.base_dir / "Input")
            image_names = [p.name for p in input_images]
            self.processed_images = {n for n in self.processed_images if n in image_names}
            selected = self.input_image_var.get() if self.input_image_var.get() in image_names else image_names[0]
            self._set_option_values(self.input_image_menu, self.input_image_var, image_names, selected)
            self.status_var.set(f"Ready. {len(image_names)} input image(s) found.")
        except Exception as exc:
            self.status_var.set("Refresh failed. See log.")
            self.append_log(f"ERROR refreshing inputs: {exc}")

    def _required_assets(self) -> tuple[Path, Path, Path]:
        sigil = find_file_case_insensitive(self.base_dir, "sigil.png")
        logo_a = find_file_case_insensitive(self.base_dir, "logo.png")
        logo_b = find_file_case_insensitive(self.base_dir, "Cracked Egg Logo.png")
        return sigil, logo_a, logo_b

    def _current_image(self) -> Path:
        image_name = self.input_image_var.get().strip()
        if not image_name:
            raise ValueError("No input image selected")
        img_path = self.base_dir / "Input" / image_name
        if not img_path.exists():
            raise FileNotFoundError(f"Selected image not found: {img_path}")
        return img_path

    def append_log(self, text: str) -> None:
        self.log.configure(state="normal")
        self.log.insert("end", text + "\n")
        self.log.see("end")
        self.log.configure(state="disabled")

    def _frame_settings(self) -> dict[str, int | float | str | bool]:
        return {
            "pattern_mode": self.pattern_mode_var.get(),
            "polka_primary_weight": self.polka_weight_var.get() / 100.0,
            "background_scale_percent": self.background_scale_var.get(),
            "border_width": self.border_width_var.get(),
            "sigil_scale_percent": self.sigil_scale_var.get(),
            "logo_a_corner": self.logo_a_corner_var.get(),
            "logo_b_corner": self.logo_b_corner_var.get(),
            "logo_a_scale_percent": self.logo_a_scale_var.get(),
            "logo_b_scale_percent": self.logo_b_scale_var.get(),
            "include_logo_b": self.include_logo_b_var.get(),
            "logos_follow_frame_opacity": self.logos_follow_opacity_var.get(),
            "frame_opacity_percent": self.frame_opacity_var.get(),
            "dot_size_percent": self.dot_size_var.get(),
            "dot_gap_percent": self.dot_gap_var.get(),
            "dot_orientation": self.dot_orientation_var.get(),
            "dot_size_random": self.dot_size_random_var.get(),
            "dot_gap_random": self.dot_gap_random_var.get(),
            "dot_orientation_random": self.dot_orientation_random_var.get(),
        }
    def _selection_signature(self, img_path: Path, settings: dict[str, int | float | str | bool]) -> tuple[str, tuple[tuple[str, object], ...]]:
        ordered = tuple(sorted(settings.items()))
        return str(img_path.resolve()), ordered


    def generate_preview(self) -> None:
        try:
            img_path = self._current_image()
            sigil_path, logo_a_path, logo_b_path = self._required_assets()
            settings = self._frame_settings()

            with Image.open(sigil_path) as s:
                sigil = s.convert("RGBA")
            with Image.open(logo_a_path) as a:
                logo_a = a.convert("RGBA")
            with Image.open(logo_b_path) as b:
                logo_b = b.convert("RGBA")

            preview_image, used_pattern = render_frame(img_path, sigil, logo_a, logo_b, **settings)
            self.preview_render_cache = preview_image.copy()
            self.preview_signature = self._selection_signature(img_path, settings)
            self.preview_used_pattern = used_pattern

            preview_resized = scale_to_fit(preview_image.convert("RGB"), PREVIEW_MAX_SIZE[0], PREVIEW_MAX_SIZE[1])
            self.preview_photo = ImageTk.PhotoImage(preview_resized)
            self.preview_label.configure(image=self.preview_photo, text="")

            self.append_log(
                f"Preview: {img_path.name} | {used_pattern} | logo corners=({settings['logo_a_corner']}, {settings['logo_b_corner']})"
            )
            self.status_var.set("Preview updated.")
        except Exception as exc:
            self.append_log(f"ERROR previewing image: {exc}")
            self.status_var.set("Preview failed. See log.")

    def _advance_to_next_image(self, current_name: str) -> None:
        images = [p.name for p in list_input_images(self.base_dir / "Input")]
        self.processed_images.add(current_name)
        remaining = [name for name in images if name not in self.processed_images]
        if not remaining:
            self.status_var.set("All input images have been processed.")
            self.root.after(0, lambda: messagebox.showinfo("Frame Maker", "All images in Input have been processed."))
            return
        self.input_image_var.set(remaining[0])
        self.status_var.set(f"Next image selected: {remaining[0]}")

    def start_processing(self) -> None:
        self.log.configure(state="normal")
        self.log.delete("1.0", "end")
        self.log.configure(state="disabled")

        self.append_log(f"Frame Maker v{APP_VERSION}")
        self.run_button.configure(state="disabled")
        self.preview_button.configure(state="disabled")
        self.refresh_button.configure(state="disabled")
        self.status_var.set("Processing...")
        threading.Thread(target=self._process, daemon=True).start()

    def _process(self) -> None:
        try:
            self.append_log(f"Base folder: {self.base_dir}")
            img_path = self._current_image()
            sigil_path, logo_a_path, logo_b_path = self._required_assets()
            settings = self._frame_settings()

            with Image.open(sigil_path) as s:
                sigil = s.convert("RGBA")
            with Image.open(logo_a_path) as a:
                logo_a = a.convert("RGBA")
            with Image.open(logo_b_path) as b:
                logo_b = b.convert("RGBA")

            output_dir = self.base_dir / "Output"
            output_dir.mkdir(exist_ok=True)
            out_path = output_dir / f"{img_path.stem}_framed.png"

            current_signature = self._selection_signature(img_path, settings)
            if self.preview_render_cache is not None and self.preview_signature == current_signature:
                self.preview_render_cache.convert("RGB").save(out_path, "PNG")
                used_pattern = self.preview_used_pattern or "preview"
                self.append_log("Using cached preview render for exact output match.")
            else:
                _, used_pattern = process_one(img_path, output_dir, sigil, logo_a, logo_b, **settings)
                self.append_log("Preview was stale or missing; output rendered from current settings.")

            self.append_log(f"✓ {img_path.name} -> {out_path.name} ({used_pattern})")
            self.status_var.set("Done. Wrote 1 file to Output.")

            self.root.after(0, lambda: messagebox.showinfo("Frame Maker", f"Done! Processed {img_path.name}."))
            self.root.after(0, lambda n=img_path.name: self._advance_to_next_image(n))
        except Exception as exc:
            err_msg = str(exc)
            self.status_var.set("Failed. See log.")
            self.append_log(f"ERROR: {err_msg}")
            self.root.after(0, lambda m=err_msg: messagebox.showerror("Frame Maker", m))
        finally:
            self.root.after(0, lambda: self.run_button.configure(state="normal"))
            self.root.after(0, lambda: self.preview_button.configure(state="normal"))
            self.root.after(0, lambda: self.refresh_button.configure(state="normal"))


def main() -> None:
    import tkinter as tk

    root = tk.Tk()
    FrameMakerApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()
