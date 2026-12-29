import argparse
import builtins
import contextlib
import io
import itertools
import json
import random
from pathlib import Path
import runpy
import sys
import tempfile
import unittest
from unittest.mock import patch

from PIL import Image, ImageDraw


RUNTIME = Path(__file__).resolve().parents[1] / "modules" / "frame-maker" / "runtime"


class FrameRuntimeTests(unittest.TestCase):
    def test_cli_renders_an_input_image(self):
        with tempfile.TemporaryDirectory(prefix="meme-builder-image-") as temp_dir:
            input_path = Path(temp_dir) / "input #1.png"
            output_path = Path(temp_dir) / "rendered.png"
            Image.new("RGB", (320, 240), (25, 125, 225)).save(input_path)
            arguments = [str(RUNTIME / "frame_cli.py"), "--input", str(input_path), "--output", str(output_path)]
            stdout = io.StringIO()
            with patch.object(sys, "argv", arguments), patch.object(sys, "dont_write_bytecode", True):
                with contextlib.redirect_stdout(stdout):
                    runpy.run_path(str(RUNTIME / "frame_cli.py"), run_name="__main__")
            result = json.loads(stdout.getvalue())
            self.assertEqual(result["outputPath"], str(output_path))
            self.assertEqual(result["usedPattern"], "polka")
            with Image.open(output_path) as image:
                self.assertEqual(image.format, "PNG")
                self.assertGreaterEqual(image.width, 320)
                self.assertGreaterEqual(image.height, 240)
                self.assertEqual(image.getpixel((image.width // 2, image.height // 2)), (25, 125, 225))

    def test_frame_color_roles_preserve_manual_choices_and_shuffle_only_unused_colors(self):
        self.addCleanup(random.setstate, random.getstate())
        frame = runpy.run_path(str(RUNTIME / "frames2.py"))
        choose = frame["choose_color_roles"]
        colors = {"black": (0, 0, 0), "red": (255, 0, 0), "white": (255, 255, 255)}
        self.assertEqual(set(choose()), set(colors.values()))
        for roles in itertools.product(["auto", *colors], repeat=3):
            with self.subTest(roles=roles):
                result = choose(*roles)
                fixed = {colors[name] for name in roles if name != "auto"}
                automatic = []
                for name, value in zip(roles, result, strict=True):
                    if name == "auto":
                        self.assertIn(value, set(colors.values()) - fixed)
                        automatic.append(value)
                    else:
                        self.assertEqual(value, colors[name])
                self.assertEqual(len(automatic), len(set(automatic)))
        with self.assertRaises(ValueError):
            choose("purple", "auto", "auto")

    def test_frame_pixels_and_layer_order(self):
        cli = runpy.run_path(str(RUNTIME / "frame_cli.py"))
        args = argparse.Namespace(settings_file=None, settings_json="{}")
        settings = cli["load_settings"](args)
        settings.update(background_scale_percent=160, border_width=4, dot_size_random=False,
                        dot_gap_random=False, include_logo_b=True, frame_background_color="black",
                        frame_pattern_color="red", frame_border_color="white")
        self.addCleanup(random.setstate, random.getstate())
        random.seed(71)
        render = runpy.run_path(str(RUNTIME / "frames2.py"))["render_frame"]
        sigil = Image.new("RGBA", (40, 40), "magenta")
        icon = Image.new("RGBA", (20, 20), "lime")
        egg = Image.new("RGBA", (20, 20), "yellow")
        with tempfile.TemporaryDirectory(prefix="frame-layers-") as folder:
            path = Path(folder) / "source.png"
            photo = Image.new("RGBA", (200, 200), "blue")
            photo.putpixel((101, 100), (0, 0, 0, 0))
            photo.save(path)
            for mode in ("polka", "splatter", "mixed"):
                with self.subTest(mode=mode):
                    image, used = render(path, sigil, icon, egg, **dict(settings, pattern_mode=mode))
                    self.assertIn(used, ("polka", "splatter"))
                    self.assertEqual(image.getpixel((59, 160)), (255, 255, 255, 255))
                    self.assertEqual(image.getpixel((160, 160)), (0, 0, 255, 255))
                    self.assertEqual(image.getpixel((161, 160)), (255, 0, 255, 255))
                    self.assertIn((0, 255, 0, 255), {c for _, c in image.crop((240, 240, 320, 320)).getcolors()})
                    self.assertIn((255, 255, 0, 255), {c for _, c in image.crop((0, 240, 80, 320)).getcolors()})
                    strip = image.crop((0, 0, 320, 55))
                    self.assertEqual({color for _, color in strip.getcolors()},
                                     {(0, 0, 0, 255), (255, 0, 0, 255)})

    def test_exif_orientations_are_applied_before_framing(self):
        from PIL import ImageOps
        with tempfile.TemporaryDirectory(prefix="meme-builder-exif-") as temp_dir:
            for orientation in range(1, 9):
                input_path = Path(temp_dir) / f"input-{orientation}.jpg"
                output_path = Path(temp_dir) / f"output-{orientation}.png"
                photo = Image.new("RGB", (80, 40), "red")
                ImageDraw.Draw(photo).rectangle((0, 0, 25, 15), fill="blue")
                exif = photo.getexif()
                exif[274] = orientation
                photo.save(input_path, exif=exif)
                original = input_path.read_bytes()
                with Image.open(input_path) as raw:
                    expected = ImageOps.exif_transpose(raw).convert("RGB")
                args = [str(RUNTIME / "frame_cli.py"), "--input", str(input_path), "--output", str(output_path),
                        "--settings-json", json.dumps({"background_scale_percent": 100, "border_width": 1})]
                with patch.object(sys, "argv", args), contextlib.redirect_stdout(io.StringIO()):
                    runpy.run_path(str(RUNTIME / "frame_cli.py"), run_name="__main__")
                with Image.open(output_path) as output:
                    self.assertEqual(output.size, (42, 82) if orientation >= 5 else (82, 42), orientation)
                    # Interior marker checks mirroring/rotation, away from the corner logos.
                    for x, y in [(10, 10), (expected.width // 2, expected.height // 2)]:
                        self.assertEqual(output.getpixel((x + 1, y + 1)), expected.getpixel((x, y)), orientation)
                self.assertEqual(input_path.read_bytes(), original)

    def test_zero_and_half_frame_opacity_match_pixel_output(self):
        with tempfile.TemporaryDirectory(prefix="meme-opacity-") as temp_dir:
            input_path = Path(temp_dir) / "input.png"
            Image.new("RGB", (80, 40), "red").save(input_path)
            rendered = []
            for opacity in [0, 50, 100]:
                output = Path(temp_dir) / f"opacity-{opacity}.png"
                args = [str(RUNTIME / "frame_cli.py"), "--input", str(input_path), "--output", str(output),
                        "--settings-json", json.dumps({"frame_opacity_percent": opacity, "background_scale_percent": 150})]
                random.seed(42)
                with patch.object(sys, "argv", args), contextlib.redirect_stdout(io.StringIO()):
                    runpy.run_path(str(RUNTIME / "frame_cli.py"), run_name="__main__")
                with Image.open(output) as image:
                    rendered.append(image.copy())
            for x in range(rendered[0].width):
                self.assertEqual(rendered[0].getpixel((x, 0)), (255, 255, 255))
                full = rendered[2].getpixel((x, 0))
                half = rendered[1].getpixel((x, 0))
                for full_channel, half_channel in zip(full, half):
                    self.assertLessEqual(abs(half_channel - (255 + full_channel) / 2), 1)

    def test_cli_renders_text_without_tkinter(self):
        original_import = builtins.__import__

        def import_without_tkinter(name, *args, **kwargs):
            if name == "tkinter" or name.startswith("tkinter."):
                raise ModuleNotFoundError("No module named 'tkinter'")
            return original_import(name, *args, **kwargs)

        with tempfile.TemporaryDirectory(prefix="meme-builder-render-") as temp_dir:
            output_path = Path(temp_dir) / "unicode-output.png"
            arguments = [str(RUNTIME / "frame_cli.py"), "--output", str(output_path), "--settings-json", json.dumps({
                "source_mode": "text",
                "source_text": "Ubuntu Studio — café",
                "source_canvas_width": 320,
                "source_canvas_height": 240,
                "source_text_font_path": str(RUNTIME.parent.parent / "meme-fonts" / "Anton-Regular.ttf"),
            })]
            stdout = io.StringIO()
            with patch.object(sys, "argv", arguments), patch.object(sys, "dont_write_bytecode", True):
                with patch("builtins.__import__", side_effect=import_without_tkinter), contextlib.redirect_stdout(stdout):
                    runpy.run_path(str(RUNTIME / "frame_cli.py"), run_name="__main__")
            result = json.loads(stdout.getvalue())
            self.assertEqual(result["outputPath"], str(output_path))
            with Image.open(output_path) as image:
                self.assertEqual(image.format, "PNG")
                self.assertGreaterEqual(image.width, 320)
                self.assertGreaterEqual(image.height, 240)
                self.assertIsNotNone(image.getbbox())


if __name__ == "__main__":
    unittest.main()
