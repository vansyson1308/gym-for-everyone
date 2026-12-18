"""Tests of the pure parts of the listening gate (tools/voice/asr.py).

    python -I -m unittest discover -s tools/voice -p 'test_*.py'
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import asr  # noqa: E402


class Numbers(unittest.TestCase):
    def test_northern_reading(self):
        self.assertEqual(asr.num_to_vi(7), "bảy")
        self.assertEqual(asr.num_to_vi(10), "mười")
        self.assertEqual(asr.num_to_vi(15), "mười lăm")
        self.assertEqual(asr.num_to_vi(17), "mười bảy")
        self.assertEqual(asr.num_to_vi(20), "hai mươi")
        self.assertEqual(asr.num_to_vi(21), "hai mươi mốt")
        self.assertEqual(asr.num_to_vi(24), "hai mươi tư")
        self.assertEqual(asr.num_to_vi(105), "một trăm lẻ năm")


class Normalize(unittest.TestCase):
    def test_punctuation_case_digits(self):
        self.assertEqual(asr.normalize("Mười lăm."), "mười năm")
        self.assertEqual(asr.normalize(" 15 "), "mười năm")
        self.assertEqual(asr.normalize("Xong! Hạ xuống nghỉ."), "xong hạ xuống nghỉ")
        self.assertEqual(asr.normalize("Hết giờ nghỉ…  Vào tư thế nào."), "hết giờ nghỉ vào bốn thế nào")

    def test_same_meaning_spellings(self):
        self.assertEqual(asr.normalize("hai mươi mốt"), asr.normalize("21"))
        self.assertEqual(asr.normalize("hai mươi tư"), asr.normalize("hai mươi bốn"))

    def test_composed_and_decomposed_accents_are_one(self):
        import unicodedata

        s = "Được nửa rồi."
        self.assertEqual(asr.normalize(unicodedata.normalize("NFD", s)), asr.normalize(s))


class Judge(unittest.TestCase):
    def test_exact_after_normalisation(self):
        h = asr.judge("Bảy.", " bảy", "pad")
        self.assertTrue(h.match)
        self.assertEqual(h.ser, 0.0)

    def test_misheard(self):
        # QC-R13: num.7 heard as "Mai", num.18 as "Mười tạm".
        self.assertFalse(asr.judge("Bảy.", "Mai.", "pad").match)
        h = asr.judge("Mười tám.", "Mười tạm.", "pad")
        self.assertFalse(h.match)
        self.assertEqual(h.ser, 0.5)

    def test_repeat_needs_three(self):
        self.assertTrue(asr.judge("Bảy.", "Bảy. Bảy. Bảy.", "repeat").match)
        self.assertFalse(asr.judge("Bảy.", "Bảy. Bảy.", "repeat").match)

    def test_empty_transcript(self):
        h = asr.judge("Xong! Hạ xuống nghỉ.", "", "pad")
        self.assertFalse(h.match)
        self.assertEqual(h.ser, 1.0)


class Methods(unittest.TestCase):
    def test_pick_rule(self):
        self.assertEqual(asr.pick_method({"pad": 0.8, "repeat": 0.9, "carrier": 0.85}), "repeat")
        self.assertEqual(asr.pick_method({"pad": 0.9, "repeat": 0.9, "carrier": 0.9}), "pad")
        self.assertEqual(asr.pick_method({"carrier": 1.0}), "carrier")

    def test_carrier_groups_and_spans(self):
        d = [1.0] * 30
        groups = asr.carrier_groups(d)
        self.assertEqual(sum(len(g) for g in groups), 30)
        for g in groups:
            total = sum(d[i] for i in g) + asr.CARRIER_GAP_S * (len(g) - 1)
            self.assertLessEqual(total, asr.CARRIER_MAX_S)
        spans = asr.carrier_spans([0.5, 2.0])
        self.assertAlmostEqual(spans[0][0], asr.PAD_BEFORE_S - asr.CARRIER_GAP_S / 2)
        self.assertAlmostEqual(spans[1][0], spans[0][1])

    def test_split_words_by_middle(self):
        spans = asr.carrier_spans([0.5, 1.0])
        # Clip 1 runs 0.5..1.0 s, clip 2 runs 2.2..3.2 s.
        words = [(0.55, 0.9, "Bảy."), (2.3, 2.7, "Mười"), (2.7, 3.1, "lăm.")]
        self.assertEqual(asr.split_words(words, spans), ["Bảy.", "Mười lăm."])


if __name__ == "__main__":
    unittest.main()
