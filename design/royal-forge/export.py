"""Export a single Rive timeline with transform tracks and filled vector paths."""
import argparse
from pathlib import Path
import struct
from xml.etree import ElementTree

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('scene', nargs='?', default='royal-forge', choices=['royal-forge', 'royal-accord', 'streak', 'diamond'])
root = Path(__file__).resolve().parents[1] / parser.parse_args().scene
board = ElementTree.parse(root / "rive/scene.rml").find("Artboard")
timeline = board.find("LinearAnimation")


def uint(value):
    n = int(value)
    return bytes([n]) if n < 128 else bytes([128 | (n & 127)]) + uint(n >> 7)


def number(value):
    return struct.pack("<f", float(value))


def name(element):
    raw = element.attrib["name"].encode()
    return uint(len(raw)) + raw


# Object and property IDs from 'rive schema'. Each property list ends with 0.
data = bytearray(b"RIVE" + uint(7) + uint(0) + uint(0) + uint(0))


def record(kind, *properties):
    data.extend(uint(kind))
    for key, value in properties:
        data.extend(uint(key) + value)
    data.extend(uint(0))


record(23)  # Backboard
record(1, (4, name(board)), (7, number(board.get("width"))), (8, number(board.get("height"))))
# Only the component types used by the local RML projects.
types = dict(Node=2, Shape=3, CubicDetachedVertex=6, PointsPath=16,
             SolidColor=18, GradientStop=19, Fill=20, LinearGradient=22)
transform = dict(x=13, y=14, rotation=15, scaleX=16, scaleY=17, opacity=18)
vertex = dict(x=24, y=25, inRotation=84, inDistance=85, outRotation=86, outDistance=87)
properties = {
    "Node": transform, "Shape": transform, "CubicDetachedVertex": vertex,
    "LinearGradient": dict(startX=42, startY=33, endX=34, endY=35),
    "GradientStop": dict(position=39),
}
nodes = {}
components = [board]


def emit(parent, parent_id):
    for child in parent:
        if child.tag in ("LinearAnimation", "StateMachine", "DataBindContext"):
            continue
        index = len(components)
        components.append(child)
        fields = []
        if "id" in child.attrib:
            nodes[child.get("id")] = index
        if "name" in child.attrib:
            fields.append((4, name(child)))
        fields.append((5, uint(parent_id)))
        for prop, key in properties.get(child.tag, {}).items():
            if prop in child.attrib:
                fields.append((key, number(child.get(prop))))
        if child.get("isClosed") == "true":
            fields.append((32, uint(1)))
        if "colorValue" in child.attrib:
            color = struct.pack("<I", int(child.get("colorValue"), 16))
            fields.append((37 if child.tag == "SolidColor" else 38, color))
        record(types[child.tag], *fields)
        emit(child, index)


emit(board, 0)

curves = {}
for i, curve in enumerate(timeline.iter("CubicEaseInterpolator"), len(components)):
    curves[curve] = i
    record(28, *((63 + j, number(curve.get(k))) for j, k in enumerate(("x1", "y1", "x2", "y2"))))

record(31, (55, name(timeline)), (56, uint(timeline.get("fps"))), (57, uint(timeline.get("duration"))))
for obj in timeline.findall("KeyedObject"):
    target = nodes[obj.get("objectId")]
    record(25, (51, uint(target)))
    for prop in obj.findall("KeyedProperty"):
        record(26, (53, uint(properties[components[target].tag][prop.get("property")])))
        for key in prop.findall("KeyFrameDouble"):
            mode = {"hold": 0, "linear": 1, "cubic": 2}[key.get("interpolationType", "hold")]
            fields = [(67, uint(key.get("frame"))), (68, uint(mode)), (70, number(key.get("value")))]
            if mode == 2:
                fields.append((69, uint(curves[key.find("CubicEaseInterpolator")])))
            record(30, *fields)

(root.parents[1] / f"client/src/assets/{root.name}.riv").write_bytes(data)
