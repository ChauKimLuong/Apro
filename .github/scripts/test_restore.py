import unittest
from unittest.mock import patch
import subprocess
import isolated_restore as iso


class RestoreChecks(unittest.TestCase):
    @patch('isolated_restore.time.sleep')
    @patch('isolated_restore.sp.run')
    def test_engine_resumes(self, run, sleep):
        run.side_effect = [subprocess.TimeoutExpired('docker', 5), subprocess.CompletedProcess([], 0, b'linux')]
        self.assertEqual(iso.wait_engine(), 2)
        sleep.assert_called_once()

    @patch('isolated_restore.time.sleep')
    @patch('isolated_restore.sp.run')
    def test_unavailable_is_bounded(self, run, sleep):
        run.return_value = subprocess.CompletedProcess([], 1, b'', b'sensitive body')
        with self.assertRaisesRegex(iso.RestoreError, '^engine_unavailable$'):
            iso.wait_engine(2)
        self.assertEqual(run.call_count, 2)

    @patch('isolated_restore.sp.run')
    def test_safe_diagnostic(self, run):
        run.return_value = subprocess.CompletedProcess([], 1, b'', b'FATAL private row')
        with self.assertRaisesRegex(iso.RestoreError, '^docker_exit_1$'):
            iso.call(['docker', 'sensitive'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
