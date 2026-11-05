from app.simulation import reconstruct

def test_exact_reference_without_damage():
    reference='ACGT'*8
    result=reconstruct(reference,94,5,len(reference),0,0)
    assert result['consensus']==reference
    assert result['metrics']['accuracy_on_called_sites']==1
    assert result['metrics']['read_coverage_fraction']==1

def test_unknown_reference_has_no_accuracy_truth():
    result=reconstruct('N'*32,94,20,32,.25,0)
    assert result['metrics']['evaluated_sites']==0
    assert result['metrics']['accuracy_on_called_sites'] is None
    assert result['metrics']['reference_unknown_sites']==32
    assert result['metrics']['read_coverage_fraction']==1

def test_terminal_damage_and_reproducibility():
    reference='C'*16+'G'*16
    a=reconstruct(reference,94,5,32,0,1)
    assert a==reconstruct(reference,94,5,32,0,1)
    assert a['consensus']=='TTT'+reference[3:-3]+'AAA'
    assert a['metrics']['accuracy_on_called_sites']==26/32
