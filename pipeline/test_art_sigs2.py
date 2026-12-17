import pytest

np = pytest.importorskip("numpy")
from PIL import Image

import art_sigs2


def test_sig_shape_and_brightness_free():
    a = Image.radial_gradient("L").resize((252, 352)).convert("RGB")
    b = Image.eval(a, lambda p: min(255, p // 2 + 60))
    sa, sb = art_sigs2.sig(a).astype(float), art_sigs2.sig(b).astype(float)
    assert sa.size == art_sigs2.DIM and np.abs(sa).max() == 127
    assert np.dot(sa, sb) / np.linalg.norm(sa) / np.linalg.norm(sb) > 0.97


def test_blank_skipped_and_build_layout():
    assert art_sigs2.sig(Image.new("RGB", (50, 70), (128, 128, 128))) is None
    g = art_sigs2.sig(Image.radial_gradient("L").resize((252, 352)))
    meta, blob = art_sigs2.build([{"s": "1", "n": "N-001", "th": "a"}, {"s": "1", "n": "N-002", "th": "x"}], get=lambda u: g if u == "a" else None)
    assert meta["ids"] == ["1:N-001"] and len(blob) == art_sigs2.DIM
