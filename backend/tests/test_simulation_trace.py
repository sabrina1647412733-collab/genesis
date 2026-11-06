from collections import Counter
from app.simulation import reconstruct


def test_trace_replays_the_actual_consensus_and_terminal_damage():
    reference = 'C' * 12 + 'ACGT' * 8 + 'G' * 12
    result = reconstruct(reference, 41, 5, len(reference), 0, 1)
    reads = result['fragments']
    assert len(reads) == result['metrics']['fragment_count'] == 5
    for read in reads:
        assert read['start'] == 0
        assert read['damage_positions'] == [0, 1, 2, len(reference)-3, len(reference)-2, len(reference)-1]
        assert read['bases'] == 'TTT' + reference[3:-3] + 'AAA'
        assert not read['error_positions']
    reconstructed = ''.join(Counter(r['bases'][i] for r in reads).most_common(1)[0][0] for i in range(len(reference)))
    assert reconstructed == result['consensus']
    assert sum(len(r['damage_positions']) for r in reads) == result['metrics']['damage_events']


def test_trace_is_bounded_deterministic_and_preserves_known_origin():
    reference = 'ACGT' * 100
    result = reconstruct(reference, 42, 10, 60, .01, .1)
    assert result == reconstruct(reference, 42, 10, 60, .01, .1)
    assert len(result['fragments']) == 24 < result['metrics']['fragment_count']
    for read in result['fragments']:
        start = read['start']
        assert 0 <= start <= len(reference)-60
        assert len(read['bases']) == 60
        events = set(read['damage_positions'] + read['error_positions'])
        for i, b in enumerate(read['bases']):
            if b != reference[start+i]: assert start+i in events
        assert all(start <= i < start+60 for i in events)
        assert all(i-start < 3 or i-start >= 57 for i in read['damage_positions'])
