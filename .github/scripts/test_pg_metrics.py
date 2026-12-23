import unittest
import pg_metrics as pg


class Metrics(unittest.TestCase):
    def test_active(self):
        self.assertIn('apro_pg_lock_waiters 3\n', pg.render('2|100|1024|1|3|0'))

    def test_reject_incomplete_or_unexpected(self):
        for bad in ['1|2', 'a|100|1|0|0|0', '2|0|3|0|0|0', '2|100|1|-1|0|0']:
            with self.assertRaises(ValueError):
                pg.render(bad)

    def test_privacy(self):
        self.assertNotIn('SELECT query', pg.SQL)
        self.assertIn('BEGIN READ ONLY', pg.SQL)
        self.assertNotIn('usename', pg.SQL)
        self.assertNotIn('client_addr', pg.SQL)


if __name__ == '__main__':
    unittest.main()
