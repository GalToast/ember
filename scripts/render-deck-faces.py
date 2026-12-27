"""Render 8 physical deck-face plates in Blender (headless Cycles, CPU).

Cardstock plane with procedural paper-fiber bump + extruded, beveled metallic-foil
deck emblem, ornamental frame and side stamps + warm ember emission + area lights.
Pure (deck) — no cardId/seed/card text, no explicit imagery.

Usage: blender -b -P scripts/render-deck-faces.py
"""
import bpy
import math
import os
import sys
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "deck-faces")
os.makedirs(OUT, exist_ok=True)

DECKS = {
    "spark":     dict(top=(0.36, 0.19, 0.12), gold=(1.00, 0.81, 0.48), tint=(1.00, 0.55, 0.27), emblem="star"),
    "closer":    dict(top=(0.43, 0.16, 0.20), gold=(1.00, 0.84, 0.66), tint=(0.92, 0.38, 0.46), emblem="rings"),
    "slowburn":  dict(top=(0.48, 0.20, 0.09), gold=(1.00, 0.85, 0.59), tint=(1.00, 0.50, 0.22), emblem="flame"),
    "afterdark": dict(top=(0.21, 0.17, 0.38), gold=(0.91, 0.84, 1.00), tint=(0.58, 0.46, 0.88), emblem="moon"),
    "curious":   dict(top=(0.10, 0.34, 0.34), gold=(0.97, 0.84, 0.59), tint=(0.28, 0.76, 0.71), emblem="key"),
    "inferno":   dict(top=(0.54, 0.11, 0.14), gold=(1.00, 0.82, 0.55), tint=(1.00, 0.29, 0.31), emblem="shards"),
    "extreme":   dict(top=(0.46, 0.23, 0.09), gold=(1.00, 0.89, 0.60), tint=(1.00, 0.46, 0.19), emblem="bolt"),
    "mindfuck":  dict(top=(0.33, 0.15, 0.44), gold=(0.93, 0.80, 1.00), tint=(0.69, 0.36, 0.91), emblem="spiral"),
}


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name, color, metallic=0.0, roughness=0.6, emission=None, emission_strength=0.0, paper=False, foil=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if paper or foil:
        tex = nt.nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = 135.0 if paper else 95.0
        tex.inputs["Detail"].default_value = 10.0
        tex.inputs["Roughness"].default_value = 0.82
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.46 if paper else 0.32
        bump.inputs["Distance"].default_value = 0.012 if paper else 0.008
        nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def add_curve_poly(name, pts, mat, extrude=0.012, bevel=0.003, z=0.05, cyclic=True):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = 2
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for i, (x, y) in enumerate(pts):
        sp.points[i].co = (x, y, 0.0, 1.0)
    sp.use_cyclic_u = cyclic
    ob = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(ob)
    ob.location.z = z
    ob.data.materials.append(mat)
    return ob


def add_ring(name, cx, cy, r_outer, r_inner, mat, z=0.05):
    pts = []
    for i in range(64):
        a = i * 2 * math.pi / 64
        pts.append((cx + math.cos(a) * r_outer, cy + math.sin(a) * r_outer))
    ob = add_curve_poly(name + "_out", pts, mat, extrude=0.010, bevel=0.002, z=z)
    # Inner cutout via dark cardstock disc laid on top of the ring (clean, no boolean overhead)
    pts_in = []
    for i in range(64):
        a = i * 2 * math.pi / 64
        pts_in.append((cx + math.cos(a) * r_inner, cy + math.sin(a) * r_inner))
    return ob, pts_in


def emblem_polys(kind, cx, cy, R):
    polys = []
    if kind == "star":
        for i in range(8):
            a = i * math.pi / 4
            r_out = R if i % 2 == 0 else R * 0.48
            w = 0.14 if i % 2 == 0 else 0.10
            polys.append([
                (cx + math.cos(a - w) * R * 0.20, cy + math.sin(a - w) * R * 0.20),
                (cx + math.cos(a - w * 0.5) * r_out, cy + math.sin(a - w * 0.5) * r_out),
                (cx + math.cos(a + w * 0.5) * r_out, cy + math.sin(a + w * 0.5) * r_out),
                (cx + math.cos(a + w) * R * 0.20, cy + math.sin(a + w) * R * 0.20),
            ])
    elif kind == "rings":
        polys.append([(cx + math.cos(i * 2 * math.pi / 64) * R * 0.94, cy + math.sin(i * 2 * math.pi / 64) * R * 0.94) for i in range(64)])
        polys.append([(cx + math.cos(i * 2 * math.pi / 64) * R * 0.94, cy + math.sin(i * 2 * math.pi / 64) * R * 0.94) for i in range(64)])
    elif kind in ("flame", "shards"):
        n = 3 if kind == "shards" else 1
        for k in range(n):
            ox = (k - (n - 1) / 2) * R * 0.62
            hh = R * (1.05 if k == n // 2 else 0.76)
            polys.append([(cx + ox, cy - hh), (cx + ox + R * 0.36, cy - hh * 0.08),
                          (cx + ox + R * 0.28, cy + hh * 0.62), (cx + ox, cy + hh * 0.92),
                          (cx + ox - R * 0.28, cy + hh * 0.62), (cx + ox - R * 0.36, cy - hh * 0.08)])
    elif kind == "moon":
        pts = []
        for i in range(60):
            a = -math.pi * 0.62 + i * (math.pi * 1.24 / 59)
            pts.append((cx + math.cos(a) * R, cy + math.sin(a) * R))
        for i in range(60):
            a = math.pi * 0.62 - i * (math.pi * 1.24 / 59)
            pts.append((cx + R * 0.46 + math.cos(a) * R * 0.88, cy - R * 0.08 + math.sin(a) * R * 0.88))
        polys.append(pts)
    elif kind == "key":
        polys.append([(cx + math.cos(i * 2 * math.pi / 48) * R * 0.46, cy - R * 0.52 + math.sin(i * 2 * math.pi / 48) * R * 0.46) for i in range(48)])
        polys.append([(cx - R * 0.10, cy - R * 0.10), (cx + R * 0.10, cy - R * 0.10),
                      (cx + R * 0.10, cy + R * 0.95), (cx - R * 0.10, cy + R * 0.95)])
        polys.append([(cx + R * 0.10, cy + R * 0.46), (cx + R * 0.44, cy + R * 0.46),
                      (cx + R * 0.44, cy + R * 0.62), (cx + R * 0.10, cy + R * 0.62)])
        polys.append([(cx + R * 0.10, cy + R * 0.74), (cx + R * 0.36, cy + R * 0.74),
                      (cx + R * 0.36, cy + R * 0.90), (cx + R * 0.10, cy + R * 0.90)])
    elif kind == "bolt":
        polys.append([(cx + R * 0.14, cy - R), (cx - R * 0.56, cy + R * 0.08),
                      (cx - R * 0.04, cy + R * 0.08), (cx - R * 0.22, cy + R),
                      (cx + R * 0.56, cy - R * 0.14), (cx + R * 0.04, cy - R * 0.14)])
    elif kind == "spiral":
        for i in range(12):
            a = i * math.pi / 6
            pts = []
            for t in [0.22 + k * 0.11 for k in range(8)]:
                ang = a + t * 0.62
                pts.append((cx + math.cos(ang) * R * t, cy + math.sin(ang) * R * t))
            for t in [1.0 - k * 0.11 for k in range(8)]:
                ang = a - t * 0.34 + 0.24
                pts.append((cx + math.cos(ang) * R * t, cy + math.sin(ang) * R * t))
            polys.append(pts)
    return polys


def build_scene(deck, cfg):
    clear_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 20
    scene.cycles.use_denoising = True
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4
    scene.render.resolution_x = 720
    scene.render.resolution_y = 680
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"

    # Cardstock base: 3.6 x 3.4 plane with real thickness and beveled edge
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -0.04))
    card = bpy.context.object
    card.name = "cardstock"
    card.scale = (3.6, 3.4, 0.08)
    bpy.ops.object.transform_apply(scale=True)
    bev = card.modifiers.new("edge_bevel", "BEVEL")
    bev.width = 0.05
    bev.segments = 3
    card.data.materials.append(make_material("stock", cfg["top"], roughness=0.78, paper=True))

    # Subtle tinted vignette overlay plane (adds depth without killing foil)
    gold = make_material("foil", cfg["gold"], metallic=0.95, roughness=0.14, foil=True)
    dim_foil = make_material("foil_dim", tuple(c * 0.72 for c in cfg["gold"]), metallic=0.78, roughness=0.34)
    dark_stock = make_material("cutout", tuple(c * 0.22 for c in cfg["top"]), roughness=0.82, paper=True)
    ember = make_material("ember", (1.0, 0.48, 0.18), emission=(1.0, 0.42, 0.14), emission_strength=1.3, roughness=0.5)

    # Ornamental frame (4 beveled foil rails + corner diamonds)
    for x, y, sx, sy in [(0, 1.53, 3.36, 0.035), (0, -1.53, 3.36, 0.035),
                         (-1.66, 0, 0.035, 3.06), (1.66, 0, 0.035, 3.06)]:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 0.035))
        ob = bpy.context.object
        ob.scale = (sx, sy, 0.032)
        bpy.ops.object.transform_apply(scale=True)
        b = ob.modifiers.new("bevel", "BEVEL")
        b.width = 0.008
        b.segments = 2
        ob.data.materials.append(gold)
    for cx, cy in [(-1.66, 1.53), (1.66, 1.53), (-1.66, -1.53), (1.66, -1.53)]:
        add_curve_poly("rosette", [(cx, cy + 0.09), (cx + 0.09, cy), (cx, cy - 0.09), (cx - 0.09, cy)], gold, extrude=0.018, bevel=0.005, z=0.04)

    # Side foil rails + embossed emblem stamps
    for sx in (-1.34, 1.34):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(sx, 0.05, 0.02))
        rail = bpy.context.object
        rail.scale = (0.018, 2.5, 0.015)
        bpy.ops.object.transform_apply(scale=True)
        rail.data.materials.append(dim_foil)
        for cy in (0.92, 0.22, -0.48):
            for p in emblem_polys(cfg["emblem"], sx, cy, 0.16):
                add_curve_poly("stamp", p, dim_foil, extrude=0.008, bevel=0.002, z=0.028)
    # Crossbars anchor the side rails to the card frame (no floating ornaments).
    for y in (1.18, -0.72):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, y, 0.022))
        bar = bpy.context.object
        bar.scale = (3.10, 0.016, 0.010)
        bpy.ops.object.transform_apply(scale=True)
        bar.data.materials.append(dim_foil)
    # Corner foil fans + tethers anchor the hero medallion to the frame (no empty corners).
    for sx in (-1, 1):
        for sy in (1, -1):
            cx0, cy0 = sx * 1.52, sy * 1.38
            for k in range(4):
                a0 = (0.0 if sx > 0 else math.pi) + (-sy) * (0.15 + k * 0.16)
                pts = [(cx0, cy0), (cx0 - sx * 0.42 * math.cos(a0), cy0 - sy * 0.42 * math.sin(a0))]
                add_curve_poly(f"corner_fan_{sx}_{sy}_{k}", pts, gold, extrude=0.006, bevel=0.003, z=0.022, cyclic=False)
    # Four tether bars from the halo ring to the side rails
    for sx in (-1, 1):
        for cy in (0.92, 0.12):
            bpy.ops.mesh.primitive_cube_add(size=1, location=(sx * 0.92, cy, 0.020))
            t = bpy.context.object
            t.scale = (0.56, 0.014, 0.008)
            bpy.ops.object.transform_apply(scale=True)
            t.data.materials.append(dim_foil)
    # Embossed guilloché relief curves across the upper field (physical, not flat paint).
    for k in range(5):
        pts = [(-1.52 + i * 3.04 / 60, 1.28 - k * 0.15 + math.sin(i * 0.28 + k * 0.7) * 0.055) for i in range(61)]
        add_curve_poly(f"guilloche_{k}", pts, dim_foil, extrude=0.002, bevel=0.0015, z=0.012, cyclic=False)

    # Hero emblem: large extruded, beveled foil medallion
    herocx, herocy, R = 0.0, 0.52, 0.94
    # Foil halo ring behind hero
    ring_pts = [(herocx + math.cos(i * 2 * math.pi / 80) * 1.14, herocy + math.sin(i * 2 * math.pi / 80) * 1.14) for i in range(80)]
    add_curve_poly("halo_ring", ring_pts, dim_foil, extrude=0.008, bevel=0.003, z=0.025)
    for idx, p in enumerate(emblem_polys(cfg["emblem"], herocx, herocy, R)):
        add_curve_poly(f"hero_{idx}", p, gold, extrude=0.060, bevel=0.018, z=0.055)
    # Inner cutouts for rings / key bow (dark stock discs with foil rim)
    if cfg["emblem"] == "rings":
        for ox in (-R * 0.34, R * 0.34):
            pts_in = [(herocx + ox + math.cos(i * 2 * math.pi / 48) * R * 0.44, herocy + math.sin(i * 2 * math.pi / 48) * R * 0.44) for i in range(48)]
            add_curve_poly("cutout", pts_in, dark_stock, extrude=0.024, bevel=0.002, z=0.075)
    elif cfg["emblem"] == "key":
        pts_in = [(herocx + math.cos(i * 2 * math.pi / 48) * R * 0.22, herocy - R * 0.52 + math.sin(i * 2 * math.pi / 48) * R * 0.22) for i in range(48)]
        add_curve_poly("cutout", pts_in, dark_stock, extrude=0.024, bevel=0.002, z=0.075)

    # Foiled masthead cartouche band (name overlaid live by DeckPlate)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -1.02, 0.03))
    cart = bpy.context.object
    cart.scale = (2.96, 0.40, 0.03)
    bpy.ops.object.transform_apply(scale=True)
    cart.data.materials.append(dark_stock)
    for y in (-0.82, -1.22):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, y, 0.048))
        rule = bpy.context.object
        rule.scale = (2.92, 0.018, 0.012)
        bpy.ops.object.transform_apply(scale=True)
        rule.data.materials.append(gold)
    for x in (-1.42, 1.42):
        add_curve_poly("cart_diamond", [(x, -1.02 + 0.06), (x + 0.06, -1.02), (x, -1.02 - 0.06), (x - 0.06, -1.02)], gold, extrude=0.012, bevel=0.003, z=0.05)

    # Warm ember glow bar under the cartouche (heat is always warm ember)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -1.38, 0.032))
    glow = bpy.context.object
    glow.scale = (2.2, 0.05, 0.012)
    bpy.ops.object.transform_apply(scale=True)
    glow.data.materials.append(ember)

    # Lights: warm key from top-left, amber rim from right, soft fill
    def add_area(name, loc, energy, color, size):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.color = color
        ld.shape = "RECTANGLE"
        ld.size = size
        ld.size_y = size
        ob = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(ob)
        ob.location = loc
        direction = Vector((0, 0, 0)) - ob.location
        ob.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    # Low raking key light creates real cast shadows + foil specular glints.
    add_area("key", (-3.2, 2.8, 1.7), 760, (1.0, 0.86, 0.68), 1.5)
    add_area("rim", (2.9, -2.0, 1.3), 520, (1.0, 0.50, 0.26), 1.2)
    add_area("fill", (0.0, 0.2, 4.0), 55, (0.86, 0.86, 1.0), 3.5)
    scene.world = bpy.data.worlds.new("dark_ambient")
    scene.world.color = (0.015, 0.01, 0.014)

    # Orthographic camera straight-on
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 3.62
    cam = bpy.data.objects.new("cam", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (0, 0, 5)
    cam.rotation_euler = (0, 0, 0)
    scene.camera = cam
    return scene


def main():
    only = os.environ.get("DECK_ONLY")
    for deck, cfg in DECKS.items():
        if only and deck != only:
            continue
        scene = build_scene(deck, cfg)
        out = os.path.join(OUT, f"{deck}.png")
        scene.render.filepath = out
        bpy.ops.render.render(write_still=True)
        print("RENDERED", deck, out, flush=True)


if __name__ == "__main__":
    main()
