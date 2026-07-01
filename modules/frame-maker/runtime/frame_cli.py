#!/usr/bin/env python3
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from pathlib import Path

from PIL import Image


def load_frames_module(base_dir: Path):
    spec = importlib.util.spec_from_file_location("frames2_module", base_dir / "frames2.py")
    if spec is None or spec.loader is None:
        raise RuntimeError("Unable to load frames2.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Process one framed image for Meme Builder.")
    parser.add_argument("--input")
    parser.add_argument("--output", required=True)
    parser.add_argument("--settings-file")
    parser.add_argument("--settings-json", default="{}")
    return parser.parse_args()


def load_settings(args: argparse.Namespace) -> dict:
    settings = {
        "source_mode": "image",
        "source_text": "",
        "source_canvas_width": 1080,
        "source_canvas_height": 1080,
        "source_text_font_size_percent": 16,
        "source_text_font_path": "",
        "source_text_font_name": "",
        "source_text_color": "#2d1f14",
        "pattern_mode": "polka",
        "polka_primary_weight": 0.85,
        "background_scale_percent": 115,
        "border_width": 10,
        "sigil_scale_percent": 50,
        "logo_a_corner": "bottom-right",
        "logo_b_corner": "bottom-left",
        "logo_a_scale_percent": 15,
        "logo_a_scale_adjust_percent": 0,
        "logo_b_scale_percent": 15,
        "include_logo_b": False,
        "logos_follow_frame_opacity": True,
        "frame_opacity_percent": 100,
        "dot_size_percent": 35,
        "dot_gap_percent": 40,
        "dot_orientation": "diagonal",
        "dot_size_random": True,
        "dot_gap_random": True,
        "dot_orientation_random": False,
        "meme_top_text": "",
        "meme_bottom_text": "",
        "meme_font_path": "",
        "meme_font_name": "",
        "meme_font_size_percent": 11,
        "meme_text_color": "#ffffff",
        "meme_stroke_color": "#000000",
        "meme_margin_percent": 5,
    }
    if args.settings_file:
        payload = json.loads(Path(args.settings_file).read_text(encoding="utf-8"))
    else:
        payload = json.loads(args.settings_json)
    settings.update(payload)
    return settings


def main() -> None:
    args = parse_args()
    base_dir = Path(__file__).resolve().parent
    module = load_frames_module(base_dir)
    settings = load_settings(args)

    sigil_path = module.find_file_case_insensitive(base_dir, "sigil.png")
    logo_a_path = module.find_file_case_insensitive(base_dir, "logo.png")
    logo_b_path = module.find_file_case_insensitive(base_dir, "Cracked Egg Logo.png")

    with Image.open(sigil_path) as sigil_file:
      sigil = sigil_file.convert("RGBA")
    with Image.open(logo_a_path) as logo_a_file:
      logo_a = logo_a_file.convert("RGBA")
    with Image.open(logo_b_path) as logo_b_file:
      logo_b = logo_b_file.convert("RGBA")

    rendered, used_pattern = module.render_frame(
        Path(args.input) if args.input else None,
        sigil,
        logo_a,
        logo_b,
        **settings,
    )

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    rendered.convert("RGB").save(output_path, "PNG")

    print(json.dumps({"outputPath": str(output_path), "usedPattern": used_pattern}))


if __name__ == "__main__":
    main()
