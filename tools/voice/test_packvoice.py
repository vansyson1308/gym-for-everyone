"""Tests of tools/voice/packvoice.py.

    python -I -m unittest discover -s tools/voice -p 'test_*.py'
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from packvoice import pack_voice, voice_label  # noqa: E402

OLD = "VieNeu-TTS v3 Turbo · Hải Đăng"


class PackVoice(unittest.TestCase):
    def test_same_voice_or_new_pack(self):
        self.assertEqual(pack_voice(None, "Minh Quân", False), voice_label("Minh Quân"))
        self.assertEqual(pack_voice(voice_label("Minh Quân"), "Minh Quân", False), voice_label("Minh Quân"))

    def test_new_voice_only_when_every_clip_is_remade(self):
        self.assertEqual(pack_voice(OLD, "Minh Quân", True), voice_label("Minh Quân"))
        with self.assertRaises(ValueError):
            pack_voice(OLD, "Minh Quân", False)


if __name__ == "__main__":
    unittest.main()
