import unittest
from unittest.mock import patch
from ci_metrics import aggregate, attempts


class History(unittest.TestCase):
    def test_empty(self):
        self.assertNotIn('percent', aggregate([]))

    def test_boundary(self):
        stats = aggregate([dict(result='success',seconds=s) for s in (900,901,None)])
        self.assertEqual((stats['deployments'],stats['over_budget']), (2,1))

    @patch('ci_metrics.get')
    def test_retries_and_cache(self, get):
        prior=dict(id=1,run_attempt=1,status='completed',event='push',head_branch='staging',conclusion='failure')
        last=dict(prior,run_attempt=2,conclusion='success',head_commit={'timestamp':'2026-01-01T00:00:00Z'})
        listing=dict(total_count=4, workflow_runs=[last,dict(prior,id=2,conclusion='cancelled'),
                    dict(prior,id=3,status='queued'),dict(prior,id=4,event='pull_request',conclusion='success')])
        step=dict(name='Deploy pinned images to staging',conclusion='success',completed_at='2026-01-01T00:11:00Z')
        get.side_effect=[listing,prior,dict(total_count=1,jobs=[dict(conclusion='success',steps=[step])]),listing,listing]
        cache={}
        stats=aggregate(list(attempts(cache)))
        self.assertEqual(stats['percent'],50)
        self.assertEqual(stats['mean_seconds'],660)
        self.assertEqual(aggregate(list(attempts(cache))),stats)
        self.assertEqual(get.call_count,4)


if __name__ == '__main__':
    unittest.main()
