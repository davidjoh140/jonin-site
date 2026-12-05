"""autocut_match: a clean scan warped into a fake photo must come back with the right corners."""
import pytest

cv2 = pytest.importorskip("cv2")  # opencv is only installed in the autocut workflow
import numpy as np

import autocut_match as am


def _scan():
    rng = np.random.default_rng(7)
    img = np.full((1050, 750, 3), 40, np.uint8)
    for _ in range(300):  # busy "art" so there are features to match
        x, y = rng.integers(0, 750), rng.integers(0, 1050)
        cv2.circle(img, (int(x), int(y)), int(rng.integers(5, 40)), tuple(int(c) for c in rng.integers(0, 255, 3)), -1)
        cv2.putText(img, "NARUTO", (int(x), int(y)), 0, 1, (255, 255, 255), 2)
    return img


def test_finds_warped_card():
    scan = _scan()
    want = np.float32([[210, 120], [690, 150], [670, 820], [190, 790]])
    H = cv2.getPerspectiveTransform(np.float32([[0, 0], [750, 0], [750, 1050], [0, 1050]]), want)
    photo = cv2.warpPerspective(scan, H, (900, 950), borderValue=(200, 200, 200))
    q, inl = am.match_quad(photo, scan)
    assert q is not None and inl >= am.MIN_INLIERS
    assert np.abs(np.float32(q) - want).max() < 6


def test_no_match_on_other_picture():
    scan = _scan()
    other = np.full((900, 900, 3), 120, np.uint8)
    cv2.rectangle(other, (100, 100), (500, 700), (30, 60, 200), -1)
    q, _ = am.match_quad(other, scan)
    assert q is None


def test_scan_url():
    am.supa.URL = "https://x.supabase.co"
    assert am.scan_url("storage:scans/ci/1/n.webp") == "https://x.supabase.co/storage/v1/object/public/scans/ci/1/n.webp"
    assert am.scan_url("https://img.jonin.cards/web/1/N-036.webp") == "https://img.jonin.cards/web/1/N-036.webp"
