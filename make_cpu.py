"""Regenerate the WASM graph from the pinned model and the same lens edits as WebGPU."""
from pathlib import Path
import base64, gzip, hashlib, json, sys
import onnx

root = Path(__file__).parent / 'src'
raw = Path(sys.argv[1]).read_bytes()
assert hashlib.sha256(raw).hexdigest() == 'acf236f7646224ff9d963b2173bfd39035750d836e0d2b3fc60e842df7d7443b'
edits = json.JSONDecoder().raw_decode((root/'lens.js').read_text().split('const lensEdits=')[1])[0]
parts, last = [], 0
for start, end, data in edits:
    parts.extend((memoryview(raw)[last:start], base64.b64decode(data)))
    last = end
parts.append(memoryview(raw)[last:])
model = onnx.load_model_from_string(b''.join(parts))
# Point directly into the unmodified download. Leave small constants inline.
pos = 0
for tensor in model.graph.initializer:
    data = tensor.raw_data
    if len(data) < 1024:
        continue
    offset = raw.index(data[:64], pos)
    assert raw.startswith(data, offset), tensor.name
    onnx.external_data_helper.set_external_data(tensor, 'weights.bin', offset, len(data))
    tensor.ClearField('raw_data')
    pos = offset + len(data)
for node in model.graph.node:
    node.ClearField('metadata_props')
    node.ClearField('doc_string')
model.graph.ClearField('value_info')
graph = gzip.compress(model.SerializeToString(), mtime=0)
print(len(graph))
(root/'cpu.onnx.gz').write_bytes(graph)
