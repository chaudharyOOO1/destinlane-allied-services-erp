from statistics import median
from time import perf_counter
from sqlalchemy import event
from test_dashboard import postgres_workflow, login, get_dashboard


def test_overview_cost(postgres_workflow):
    http, sessions, *_ = postgres_workflow
    headers = login(http)
    statements = []
    event.listen(sessions.kw['bind'], 'before_cursor_execute', lambda *args: statements.append(1))
    timings = []
    for _ in range(21):
        statements.clear()
        start = perf_counter()
        result = get_dashboard(http, headers)
        timings.append((perf_counter() - start) * 1000)
        assert all(s['status'] == 'ready' for s in result['sections'].values())
    print('statements', len(statements), 'median ms', median(timings[1:]))
