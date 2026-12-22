import slab_label_version as L

SET8 = {"id": "8:N-266", "name": "Kimimaro", "number": "N-266", "printings": ["Normal", "Diamond foil", "Wavy foil"], "editions": ["1st Edition", "Unlimited"]}
SET11 = {"id": "11:N-393", "name": "Naruto Uzumaki", "number": "N-393", "printings": ["Normal", "Flat foil"], "editions": ["1st Edition", "Unlimited"]}
WAVE = {"id": "2:J-052", "name": "Slicing Sound Wave", "number": "J-052", "printings": ["Normal", "Diamond foil", "Wavy foil"], "editions": ["1st Edition", "Unlimited"]}


def test_reads_foil_and_edition():
    assert L.read_version("2008 NARUTO CCG S8 #N266 KIMIMARO NM-MT 1ST EDITION-DIAMOND FOIL 8", SET8) == ("Diamond foil", "1st Edition")
    assert L.read_version("2008 NARUTO CCG S11 #N393 NARUTO UZUMAKI 1ST EDITION-FOIL", SET11) == ("Flat foil", "1st Edition")
    assert L.read_version("2007 DREAM LEGACY UNLIMITED #N266 BECKETT", SET8) == (None, "Unlimited")


def test_nothing_is_guessed():
    assert L.read_version("2008 NARUTO CCG S8 #N266 KIMIMARO NM-MT 8", SET8) == (None, None)            # label says nothing
    assert L.read_version("2008 NARUTO CCG S8 #N267 1ST EDITION-DIAMOND FOIL", SET8) == (None, None)    # another card's label
    assert L.read_version("#N266 FOIL", SET8) == (None, None)                                           # two foils: which one?
    assert L.read_version("#J052 SLICING SOUND WAVE DIAMOND FOIL", WAVE) == ("Diamond foil", None)


def test_what_changes():
    s = {"title": "2008 NARUTO CCG #N266 KIMIMARO PSA 8", "printing": "Normal", "edition": "Unlimited", "match_reason": "assumed Normal"}
    assert L.change(s, SET8, "Diamond foil", "1st Edition") == {"printing": "Diamond foil", "edition": "1st Edition",
                                                               "match_reason": "assumed Normal, slab label read (was Normal/Unlimited)"}
    assert L.change(s, SET8, None, None) == {} and L.change(s, SET8, "Normal", "Unlimited") == {}
    named = {**s, "title": "Kimimaro Unlimited Diamond Foil PSA 10 Label Error"}
    assert L.change(named, SET8, "Wavy foil", "1st Edition") == {}
    wave = {**s, "title": "COILS OF THE SNAKE #J052 SLICING SOUND WAVE PSA 10", "printing": "Wavy foil"}
    assert L.change(wave, WAVE, "Diamond foil", None)["printing"] == "Diamond foil"
