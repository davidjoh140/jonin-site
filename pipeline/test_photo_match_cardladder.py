"""Card Ladder photo matching: label text, candidate cards, picture comparison (no network)."""
import pytest

# Jobs that run the whole suite (Collect sold prices, Find sealed images) don't install numpy/opencv; the
# photo-match workflow does and runs these tests (fix 2026-12-01: a missing numpy stopped Collect sold prices).
np = pytest.importorskip("numpy")
pytest.importorskip("cv2")

from photo_match_cardladder import big_photo, candidates, good_matches, match_by_label, orb_features, to_pending_sale
from test_match import CARDS, M

BY_ID = {c["id"]: c for c in CARDS}


def test_big_photo():
    assert big_photo("https://i.ebayimg.com/images/g/abc/s-l400.webp") == "https://i.ebayimg.com/images/g/abc/s-l1600.webp"
    assert big_photo("https://example.com/x.jpg") == "https://example.com/x.jpg"


def test_label_gives_the_number_the_title_lacked():
    title = "Naruto CCG PSA 10 Sasuke Uchiha 1st Edition Foil"
    ocr = "2011 NARUTO CCG S22\nWEAPONS OF WAR #N1250\nSASUKE UCHIHA 1ST EDITION-FOIL\nGEM MT 10 73912345"
    card, reason, conf = match_by_label(title, ocr, M)
    assert card["id"] == "22:N-1250" and "label read" in reason and conf >= 0.75


def test_label_noise_gives_nothing():
    assert match_by_label("PSA 8 Naruto Diamond Foil 1st Edition", "PSA 8 NM-MT 12345678 ~~ |", M) is None


def test_candidates_need_the_whole_name():
    got = {c["name"] for c in candidates("Naruto bandai ccg PSA 9 super rare kakashi Hatake 1st Edition", CARDS)}
    assert "Kakashi Hatake" in got and "Kakashi Hatake & Yamato" not in got


def test_picture_matches_itself_better_than_noise():
    rng = np.random.default_rng(1)
    img = (rng.random((400, 300)) * 255).astype(np.uint8)
    img[100:300, 80:220] = 255
    img[150:250, 120:180] = 0
    other = (rng.random((400, 300)) * 255).astype(np.uint8)
    d = orb_features(img)
    assert good_matches(d, orb_features(img.copy())) > good_matches(d, orb_features(other))


def test_pending_sale_waits_for_david():
    raw = {"item_id": "123456789012", "title": "PSA 10 Naruto CCG Sasuke Uchiha Foil", "price": 900, "sold_on": "2026-11-20",
           "sale_type": "Auction", "source": "EBAY - X", "image_url": "https://i.ebayimg.com/images/g/a/s-l400.webp"}
    s = to_pending_sale(raw, BY_ID["22:N-1250"], "photo: label read N-1250", 0.95, "GEM MT 10", BY_ID)
    assert s["status"] == "pending" and s["confidence"] <= 0.85 and s["grader"] == "PSA" and s["grade"] == "10"
    assert s["image_url"].endswith("s-l1600.webp") and s["edition"] in ("Unlimited", "1st Edition")
