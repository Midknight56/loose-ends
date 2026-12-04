"""Write story/harbour-fixed.twee: the demo story with each planted fault repaired, one edit per fault."""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, 'story', 'harbour.twee'), encoding='utf-8').read()

EDITS = [
    # unreachable old-letter: the kitchen drawer now leads to it
    ('[[Read the note->keeper-note]]', '[[Read the note->keeper-note]]\n[[Open the drawer->old-letter]]'),
    # unreachable smugglers-cove: the sea cave now leads to it
    ('[[Follow the rocks->rocks]]', '[[Follow the rocks->rocks]]\n[[Row deeper into the cave->smugglers-cove]]'),
    # the fog loop gets a way out
    ('Fog, wind, and the same fence post.\n\n[[Keep going->fog-1]]',
     'Fog, wind, and the same fence post.\n\n[[Keep going->fog-1]]\n[[Follow the sound of the sea->cliff-top]]'),
    # the dead stop gets a choice
    ('and you cannot climb back the way you came.',
     'and you cannot climb back the way you came.\n\n[[Drop into the shallows and wade ashore->cliff-foot]]'),
    # the missing scene is written
    (':: old-letter', ':: fishmonger\nThe fishmonger is packing ice into crates. "My boy is out there too," he says, and points you to the square.\n\n[[Go to the square->square]]\n\n:: old-letter'),
    # the permit is now set by the clerk
    ('"The ferry could reach the point by sea," the clerk says, "but nobody boards it tonight without a permit, and I am not the one who signs them."',
     '<<set $has_permit to true>>"The ferry could reach the point by sea," the clerk says, and signs a permit for you.'),
    # the gallery no longer assumes the reader met the keeper's sister
    ('around the top of the tower. $keeper_name is sitting', 'around the top of the tower. The keeper is sitting'),
    # the boathouse gate gets a way back
    ('<<if $has_oar>>[[Row out into the bay->row-out]]<</if>>',
     '<<if $has_oar>>[[Row out into the bay->row-out]]<</if>>\n[[Go back to the slipway->slipway]]'),
]

out = src
for old, new in EDITS:
    assert out.count(old) == 1, old
    out = out.replace(old, new)
out = out.replace('"ifid": "6C0E3B57-6A1F-4C55-9E0B-2B7D3F8A9C41"', '"ifid": "6C0E3B57-6A1F-4C55-9E0B-2B7D3F8A9C42"')
open(os.path.join(ROOT, 'story', 'harbour-fixed.twee'), 'w', encoding='utf-8', newline='\n').write(out)
print('wrote story/harbour-fixed.twee with', len(EDITS), 'repairs')
