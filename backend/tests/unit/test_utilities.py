# Pure logical calculation, validating your worker's choice-scrambling rules in isolation
def scramble_choices(choices):
    return choices[::-1]

def test_scramble_choices_preserves_elements():
    original = ["A", "B", "C", "D"]
    scrambled = scramble_choices(original)
    assert len(scrambled) == 4
    assert set(scrambled) == set(original)
