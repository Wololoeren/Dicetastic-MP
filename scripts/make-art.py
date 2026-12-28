"""Paints the scenes with VideoAndImageTool (local ComfyUI). Class and ability art is copied from Dicetastic-Dungeons.

    ../VideoAndImageTool/.venv/Scripts/python scripts/make-art.py RAW_DIR
Pictures that already exist in RAW_DIR are kept; delete one (or change its seed) to repaint it.
"""
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO.parent / "VideoAndImageTool"))
STYLE = (" Epic dark fantasy digital painting, full-bleed, dramatic cinematic lighting, glowing magic, rich saturated "
         "colours, painterly brushwork, detailed atmospheric environment, high fantasy trading card art, masterpiece. "
         "No text, no border, no frame.")
SCENES = {
    "title": ("Six golden cube-shaped dice with round black pips tumbling through the air above a huge round oak tavern table, "
              "a red banner on the left side and a blue banner on the right side of a grand candlelit hall, sparks and embers "
              "flying from the dice. No people.", 101),
    "table": ("Empty grand medieval tavern hall at night seen from eye level, dark oak beams, a few warm candles and lanterns in "
              "the far background, red banners on the left wall, blue banners on the right wall, light smoke in the air, dark "
              "empty centre. No people.", 102),
}


def main(raw: Path):
    from PIL import Image
    from vitool import comfy, gen
    raw.mkdir(parents=True, exist_ok=True)
    comfy.start()
    for name, (prompt, seed) in SCENES.items():
        src = raw / f"{name}.png"
        if not src.exists():
            gen.text_to_image(prompt + STYLE, src, width=1536, height=864, seed=seed)
        Image.open(src).convert("RGB").save(REPO / f"public/art/scenes/{name}.webp", quality=82, method=6)
        print("painted", name, flush=True)


main(Path(sys.argv[1]))
