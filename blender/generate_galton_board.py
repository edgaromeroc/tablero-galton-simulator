"""
Blender 4.x Procedural Scene Generator — Apple Titanium & Sapphire Galton Board
--------------------------------------------------------------------------------
Usage (inside Blender Scripting workspace or headless CLI):
    blender --python blender/generate_galton_board.py

Generates the exact parametric 3D Galton Board geometry (anodized titanium frame,
optical sapphire front glass, machined chrome hexagonal pin lattice, glass channel
dividers, and rigid-body metallic/sapphire spheres) ready for Cycles ray-tracing
or glTF (.glb) export.
"""

import math
import random
import bpy


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name, base_color, metallic=0.0, roughness=0.2, coat=0.0, transmission=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    return mat


def build_galton_board(rows=12, num_balls=220, col_spacing=0.68):
    clear_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.frame_end = 360

    row_spacing = col_spacing * math.sqrt(3) / 2.0
    num_cols = rows + 1
    ball_r = col_spacing * 0.255
    pin_r = col_spacing * 0.142
    depth = max(0.88, ball_r * 5.2)

    top_pin_y = 4.6
    bin_top_y = top_pin_y - (rows - 1) * row_spacing - row_spacing * 0.95
    bin_floor_y = -6.55
    inner_w = num_cols * col_spacing + col_spacing * 0.55

    mat_titanium = make_material("SpaceTitanium", (0.11, 0.125, 0.16), metallic=0.88, roughness=0.24, coat=0.45)
    mat_chrome = make_material("MachinedChrome", (0.86, 0.89, 0.94), metallic=0.96, roughness=0.12, coat=0.9)
    mat_glass = make_material("SapphireGlass", (0.88, 0.94, 1.0), metallic=0.0, roughness=0.03, coat=1.0, transmission=0.96)
    mat_sapphire = make_material("LiquidSapphire", (0.04, 0.52, 1.0), metallic=0.35, roughness=0.08, coat=1.0)

    def add_passive_rb(obj, restitution=0.38, friction=0.18):
        bpy.context.view_layer.objects.active = obj
        bpy.ops.rigidbody.object_add(type="PASSIVE")
        obj.rigid_body.collision_shape = "CONVEX_HULL"
        obj.rigid_body.restitution = restitution
        obj.rigid_body.friction = friction

    # 1. Machined Pins (equilateral hexagonal lattice)
    for r in range(rows):
        z_world = top_pin_y - r * row_spacing
        for c in range(r + 1):
            x_world = (c - r * 0.5) * col_spacing
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=24,
                radius=pin_r,
                depth=depth * 0.95,
                location=(x_world, 0.0, z_world),
                rotation=(math.pi / 2.0, 0.0, 0.0),
            )
            pin = bpy.context.active_object
            pin.name = f"Pin_R{r}_C{c}"
            pin.data.materials.append(mat_chrome)
            add_passive_rb(pin, restitution=0.42, friction=0.12)

    # 2. Glass Bin Dividers + Floor + Front/Back Containment Panes
    bin_h = bin_top_y - bin_floor_y
    for i in range(num_cols + 1):
        x_world = (i - num_cols * 0.5) * col_spacing
        bpy.ops.mesh.primitive_cube_add(
            size=1.0,
            location=(x_world, 0.0, bin_floor_y + bin_h * 0.5),
            scale=(0.04, depth * 0.94, bin_h),
        )
        div = bpy.context.active_object
        div.name = f"Divider_{i}"
        div.data.materials.append(mat_glass)
        add_passive_rb(div, restitution=0.25, friction=0.22)

    # Pedestal floor
    bpy.ops.mesh.primitive_cube_add(
        size=1.0,
        location=(0.0, 0.0, bin_floor_y - 0.34),
        scale=(inner_w + 1.0, depth + 0.6, 0.68),
    )
    floor = bpy.context.active_object
    floor.name = "TitaniumPedestal"
    floor.data.materials.append(mat_titanium)
    add_passive_rb(floor, restitution=0.2, friction=0.35)

    # Front & Back sapphire containment glass
    for side, y_pos in [("FrontGlass", -depth * 0.5 - 0.05), ("BackPlate", depth * 0.5 + 0.05)]:
        bpy.ops.mesh.primitive_cube_add(
            size=1.0,
            location=(0.0, y_pos, 0.1),
            scale=(inner_w + 0.2, 0.08, 14.2),
        )
        pane = bpy.context.active_object
        pane.name = side
        pane.data.materials.append(mat_glass if side == "FrontGlass" else mat_titanium)
        add_passive_rb(pane, restitution=0.15, friction=0.05)

    # 3. Rigid-Body Sapphire Marbles staggered above Row 0
    rng = random.Random(42)
    for i in range(num_balls):
        jx = rng.uniform(-ball_r * 0.12, ball_r * 0.12)
        jy = rng.uniform(-ball_r * 0.12, ball_r * 0.12)
        jz = top_pin_y + 1.4 + i * (ball_r * 2.45)
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=20,
            ring_count=14,
            radius=ball_r,
            location=(jx, jy, jz),
        )
        ball = bpy.context.active_object
        ball.name = f"Marble_{i:04d}"
        bpy.ops.object.shade_smooth()
        ball.data.materials.append(mat_sapphire)
        bpy.ops.rigidbody.object_add(type="ACTIVE")
        ball.rigid_body.collision_shape = "SPHERE"
        ball.rigid_body.mass = 0.05
        ball.rigid_body.restitution = 0.36
        ball.rigid_body.friction = 0.14

    # 4. Studio Camera & Softbox Key Light
    bpy.ops.object.camera_add(location=(4.6, -24.4, 1.3), rotation=(math.radians(87), 0.0, math.radians(10.5)))
    scene.camera = bpy.context.active_object

    bpy.ops.object.light_add(type="AREA", location=(-7.5, -13.5, 11.5))
    key = bpy.context.active_object
    key.data.energy = 1200
    key.data.size = 6.0

    print(f"Generated Apple Galton Board scene ({rows} rows, {num_balls} rigid-body marbles).")


if __name__ == "__main__":
    build_galton_board()
