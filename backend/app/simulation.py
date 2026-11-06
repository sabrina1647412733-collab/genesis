"""Seeded teaching simulation, known-origin pileup, never real ancient DNA."""
from collections import Counter
import random

def reconstruct(reference, seed, coverage, fragment_length, error_rate, damage_rate):
    rng = random.Random(seed)
    length = len(reference)
    fragment_length = min(fragment_length, length)
    n = max(1, round(coverage * length / fragment_length))
    votes = [Counter() for _ in reference]
    read_depth = [0 for _ in reference]
    damage_count = error_count = 0
    fragments = []  # Bounded trace of actual reads, no extra random draws.
    for read_index in range(n):
        start = rng.randrange(length-fragment_length+1)
        traced = read_index < 24
        bases, damage_positions, error_positions = [], [], []
        for j in range(fragment_length):
            position = start+j
            read_depth[position] += 1
            base = reference[position]
            # Simplified terminal substitution only; not a calibrated ancient-DNA model.
            if ((j < 3 and base == 'C') or (j >= fragment_length-3 and base == 'G')) and rng.random() < damage_rate:
                base = 'T' if base == 'C' else 'A'
                damage_count += 1
                if traced: damage_positions.append(position)
            if rng.random() < error_rate:
                base = rng.choice([x for x in 'ACGT' if x != base])
                error_count += 1
                if traced: error_positions.append(position)
            if traced: bases.append(base)
            if base in 'ACGT':
                votes[position][base] += 1
        if traced:
            fragments.append({'start': start, 'bases': ''.join(bases),
                              'damage_positions': damage_positions, 'error_positions': error_positions})
    consensus = ''.join(max(v, key=v.get) if v and list(v.values()).count(max(v.values())) == 1 else 'N' for v in votes)
    covered = sum(bool(v) for v in votes)
    callable_sites = sum(c in 'ACGT' for c in consensus)
    correct = sum(a == b and a in 'ACGT' for a, b in zip(reference, consensus))
    evaluated = sum(a in 'ACGT' and b in 'ACGT' for a,b in zip(reference,consensus))
    return {'classification': 'SIMULATION', 'algorithm': 'known-origin positional pileup majority consensus v2',
            'limitations': '教学简化模型；片段位置使用模拟真值，未执行未知位置读段映射，不能视为真实古 DNA 重建',
            'seed': seed, 'consensus': consensus,
            'fragments': fragments, 'trace_policy': 'first 24 simulated reads; zero-based reference coordinates; actual events, not all reads',
            'metrics': {'fragment_count': n, 'reference_length': length,
            'covered_sites': covered, 'coverage_fraction': covered/length, 'callable_sites': callable_sites,
            'evaluated_sites': evaluated, 'reference_unknown_sites': reference.count('N'),
            'read_covered_sites': sum(n>0 for n in read_depth), 'read_coverage_fraction': sum(n>0 for n in read_depth)/length,
            'accuracy_on_called_sites': correct/evaluated if evaluated else None,
            'correct_fraction_all_sites': correct/length, 'damage_events': damage_count, 'error_events': error_count}}
