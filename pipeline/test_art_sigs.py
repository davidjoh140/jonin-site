import base64

import pytest

np = pytest.importorskip("numpy")   # only the art-sigs job installs numpy; collect-sales must not fail on it (Dec 6)
from PIL import Image

import art_sigs


def test_sig_is_unit_and_brightness_free():
    a = Image.linear_gradient("L").resize((120, 170)).convert("RGB")
    b = Image.eval(a, lambda p: min(255, p // 2 + 60))      # same picture, darker and lower contrast
    sa, sb = art_sigs.sig(a), art_sigs.sig(b)
    assert sa.dtype == np.int8 and sa.size == art_sigs.W * art_sigs.H
    assert abs(np.linalg.norm(sa.astype(float)) - 127) < 3
    assert np.dot(sa.astype(float), sb.astype(float)) / 127 ** 2 > 0.98


def test_flat_image_skipped_and_build_layout():
    assert art_sigs.sig(Image.new("L", (50, 70), 128)) is None
    cards = [{"s": "1", "n": "N-001", "th": "a"}, {"s": "1", "n": "N-002", "th": "flat"}, {"s": "2", "n": "N-003"}]
    grad = art_sigs.sig(Image.linear_gradient("L"))
    out = art_sigs.build(cards, get=lambda u: grad if u == "a" else None)
    assert out["ids"] == ["1:N-001"]
    assert len(base64.b64decode(out["sig"])) == art_sigs.W * art_sigs.H
