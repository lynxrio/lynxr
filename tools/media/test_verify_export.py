import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from verify_export import verify


@unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'FFmpeg required')
class ExportValidation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        cls.file = Path(cls.folder.name) / 'synthetic.mp4'
        subprocess.run(['ffmpeg', '-v', 'error', '-nostdin', '-f', 'lavfi', '-i', 'color=c=blue:s=1080x1920:r=30:d=0.5', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.5', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', str(cls.file)], check=True, capture_output=True)

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def test_actual_encoded_fixture_decodes(self):
        receipt = verify(self.file, 0.5)
        self.assertTrue(receipt['fully_decoded'])
        self.assertEqual(receipt['perceptual_audio_sync'], 'requires human playback review')
        self.assertNotIn(str(self.file), str(receipt))

    def test_duration_mismatch_preserves_original(self):
        before = self.file.read_bytes()
        with self.assertRaises(ValueError):
            verify(self.file, 10)
        self.assertEqual(before, self.file.read_bytes())

    def test_corrupt_file_refused(self):
        bad = Path(self.folder.name) / 'corrupt.mp4'
        bad.write_bytes(b'not video')
        with self.assertRaises(ValueError):
            verify(bad)


if __name__ == '__main__':
    unittest.main()
