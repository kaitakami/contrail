"""Photographs the aircraft on the landing page. See models.html.

blender -b -P scripts/render.py -- <folder with .glb files> [output folder] [only this one] [percent]
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
src = Path(args[0])
out = Path(args[1] if len(args) > 1 else 'public/stills')
only = args[2] if len(args) > 2 else ''
percent = int(args[3]) if len(args) > 3 else 100
tries = [tuple(float(x) for x in a.split(',')) for a in args[4:]]
rad = math.pi / 180

# name: degrees around (0 looks at the nose, 90 at its right side), degrees above, width, height, metres across (0 fits it), roll
FLEET = ('airbus-a350-1000', 'boeing-777-300er', 'airbus-a330-900', 'boeing-757-200', 'boeing-737-800', 'airbus-a220-300')
SHOTS = {'hero': (60, -13, 2200, 620, 0, 7), 'hero-night': (60, -13, 2200, 620, 0, 7),
         **{n: (60, 2, 1200, 460, 72, -5) for n in FLEET}}


def light(scene, night):
    """A clear morning above the clouds: blue from everywhere, white from below, and one hard sun."""
    world = bpy.data.worlds.new('sky')
    scene.world = world
    world.use_nodes = True
    n, l = world.node_tree.nodes, world.node_tree.links
    n.clear()
    geo, sep, ramp = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeValToRGB')
    bg, end, m = n.new('ShaderNodeBackground'), n.new('ShaderNodeOutputWorld'), n.new('ShaderNodeMapRange')
    m.inputs['From Min'].default_value = -1
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.62, 0.70, 0.80, 1)
    e[1].position, e[1].color = 1.0, (0.10, 0.27, 0.62, 1)
    for at, c in ((0.46, (0.80, 0.86, 0.93, 1)), (0.52, (0.66, 0.82, 0.97, 1)), (0.68, (0.26, 0.50, 0.85, 1))):
        ramp.color_ramp.elements.new(at).color = c
    l.new(geo.outputs['Generated'], sep.inputs[0])
    l.new(sep.outputs['Z'], m.inputs['Value'])
    l.new(m.outputs[0], ramp.inputs[0])
    l.new(ramp.outputs[0], bg.inputs[0])
    l.new(bg.outputs[0], end.inputs[0])
    bg.inputs[1].default_value = 0.5
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy, sun.angle, sun.color = 5.2, 0.9 * rad, (1, 0.95, 0.87)
    o = bpy.data.objects.new('sun', sun)
    scene.collection.objects.link(o)
    if night:
        for x, c in zip(e, ((0.05, 0.07, 0.13, 1), (0.08, 0.12, 0.22, 1), (0.10, 0.15, 0.27, 1), (0.05, 0.08, 0.17, 1), (0.02, 0.035, 0.09, 1))):
            x.color = c
        bg.inputs[1].default_value = 1.5
        sun.energy, sun.color = 0.8, (0.72, 0.82, 1)
    return o


def lamps(scene, dots):
    """The lights airlines shine on their own tails at night, from the tailplane."""
    tail = max(dots, key=lambda d: d.z - d.x * 0.6)
    for side in (1, -1):
        spot = bpy.data.lights.new('tail', 'SPOT')
        spot.energy, spot.spot_size, spot.spot_blend, spot.shadow_soft_size, spot.color = 45000, 80 * rad, 0.8, 0.3, (1, 0.95, 0.86)
        o = bpy.data.objects.new('tail', spot)
        o.location = tail + Vector((4, side * 9, -9))
        o.rotation_euler = (tail + Vector((3, 0, -4)) - o.location).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(o)


def paint(night):
    """Aircraft paint: smooth, with a clear coat that picks up the sky."""
    for m in bpy.data.materials:
        b = next((x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None) if m.use_nodes else None
        if not b:
            continue
        if b.inputs['Metallic'].default_value < 0.4:
            b.inputs['Roughness'].default_value = 0.32
            b.inputs['Coat Weight'].default_value = 0.6
            b.inputs['Coat Roughness'].default_value = 0.06
        b.inputs['Emission Strength'].default_value = 1.8 if night and b.inputs['Emission Color'].is_linked else 0


def shoot(name, turn, tilt, w, h, metres, roll, tag=''):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    night = name.endswith('-night')
    bpy.ops.import_scene.gltf(filepath=str(src / f"{name.removesuffix('-night')}.glb"))
    paint(night)
    sun = light(scene, night)
    cam = bpy.data.cameras.new('lens')
    eye = bpy.data.objects.new('lens', cam)
    scene.collection.objects.link(eye)
    scene.camera = eye
    cam.sensor_fit, cam.clip_end = 'HORIZONTAL', 9000
    cam.angle = 16 * rad
    a, b = turn * rad, tilt * rad
    # Blender's up is z: three's (x, y, z) is (x, -z, y) here.
    way = Vector((math.cos(a) * math.cos(b), -math.sin(a) * math.cos(b), math.sin(b)))
    look = (-way).to_track_quat('-Z', 'Y')
    eye.rotation_euler = look.to_euler()
    right, up = look @ Vector((1, 0, 0)), look @ Vector((0, 1, 0))
    # The sun stands behind the photographer's shoulder, high.
    sun.rotation_euler = (-(way * 0.8 + right * 0.75 + Vector((0, 0, 1.0)))).to_track_quat('-Z', 'Y').to_euler()
    top = [o for o in scene.objects if not o.parent and o.type != 'LIGHT' and o != eye]
    for o in top:
        o.rotation_mode = 'XYZ'
        o.rotation_euler.rotate_axis('X', roll * rad)
    bpy.context.view_layer.update()
    dots = [o.matrix_world @ v.co for o in scene.objects if o.type == 'MESH' for v in list(o.data.vertices)[::7]]
    if night:
        lamps(scene, dots)
    at, wide = sum(dots, Vector()) / len(dots), metres or 90
    for _ in range(6):
        far = wide / (2 * math.tan(cam.angle / 2))
        seen = [((d - at).dot(right) * far / (far - (d - at).dot(way)), (d - at).dot(up) * far / (far - (d - at).dot(way))) for d in dots]
        l, r, lo, hi = min(p[0] for p in seen), max(p[0] for p in seen), min(p[1] for p in seen), max(p[1] for p in seen)
        at += right * (l + r) / 2 + up * (lo + hi) / 2
        if not metres:
            wide = max(r - l, (hi - lo) * w / h) * 1.02
    eye.location = at + way * wide / (2 * math.tan(cam.angle / 2))
    s = scene.render
    s.engine, s.film_transparent = 'CYCLES', True
    s.resolution_x, s.resolution_y, s.resolution_percentage = w, h, percent
    s.image_settings.file_format, s.image_settings.color_mode, s.image_settings.quality = 'WEBP', 'RGBA', 90
    c = scene.cycles
    c.samples, c.use_denoising = (256 if percent > 60 else 64), True
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'METAL'
    p.get_devices()
    for d in p.devices:
        d.use = True
    c.device = 'GPU'
    scene.view_settings.view_transform, scene.view_settings.look = 'AgX', 'AgX - Medium High Contrast'
    scene.view_settings.exposure = 0.5
    s.filepath = str(out / f'{name}{tag}.webp')
    bpy.ops.render.render(write_still=True)


for n, shot in SHOTS.items():
    if not only or n == only or (only == 'fleet' and n in FLEET):
        shoot(n, *shot)
    # Other angles to choose from: around,above,roll
    if n == only:
        for i, (turn, tilt, roll) in enumerate(tries):
            shoot(n, turn, tilt, *shot[2:5], roll, f'-{i + 1}')
