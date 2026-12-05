import unittest

from joaqda import project_extras as pe


class TestProjectExtras(unittest.TestCase):
    def test_validate_drops_unknown_keys_and_rejects_bad_types(self):
        out = pe.validate({'favorites': [1, 2], 'junk': 'x'})
        self.assertEqual(out['favorites'], [1, 2])
        self.assertNotIn('junk', out)
        for bad in ({'favorites': 'x'}, {'memoMeta': {'1': {'kind': 'zzz'}}},
                    {'aliases': {'1': 3}}):
            with self.assertRaises((ValueError, TypeError, AttributeError)):
                pe.validate(bad)

    def test_remap_translates_ids_and_drops_missing(self):
        data = pe.blank()
        data['favorites'] = [1, 9]
        data['docsets'] = [{'id': 1, 'name': 'S', 'docs': [5, 6]}]
        data['memoMeta'] = {
            '3': {'kind': 'docset', 'setId': 1},
            '7': {'kind': 'inDocument', 'docId': 99, 'anchor': [0, 3]},
        }
        data['projectMemo'] = 3
        out = pe.remap(data, {5: 50}, {1: 10}, {3: 30, 7: 70})
        self.assertEqual(out['favorites'], [10])
        self.assertEqual(out['docsets'][0]['docs'], [50])
        self.assertEqual(list(out['memoMeta']), ['30'])
        self.assertEqual(out['projectMemo'], 30)

    def test_anonymize(self):
        data = pe.blank()
        data['logbook'] = [{'id': 1, 'user': 'ana', 'title': '', 'text': 'x'}]
        data['external'] = [{'id': 1, 'name': 'n', 'location': '/home/ana/v'}]
        out = pe.anonymize(data)
        self.assertEqual(out['logbook'][0]['user'], 'Usuario')
        self.assertEqual(out['external'][0]['location'], '')

    def test_logbook_old_entries_get_defaults(self):
        # Entradas guardadas antes de existir kind/pinned/updated siguen siendo válidas.
        out = pe.validate({'logbook': [
            {'id': 1, 'date': '2026-01-02T10:00:00Z', 'user': 'ana', 'title': 't', 'text': 'x'}]})
        e = out['logbook'][0]
        self.assertEqual(e['kind'], '')
        self.assertIs(e['pinned'], False)
        self.assertEqual(e['updated'], '2026-01-02T10:00:00Z')

    def test_logbook_new_fields_roundtrip(self):
        entry = {'id': 2, 'date': 'a', 'updated': 'b', 'user': 'u', 'title': '',
                 'text': '# hola', 'kind': 'decision', 'pinned': True,
                 'uid': 'abc'}
        out = pe.validate({'logbook': [entry]})
        self.assertEqual(out['logbook'][0], entry)
        self.assertEqual(pe.remap(out, {}, {}, {})['logbook'][0], entry)

    def test_logbook_rejects_unknown_kind(self):
        with self.assertRaises(ValueError):
            pe.validate({'logbook': [{'id': 1, 'kind': '<script>'}]})

    def test_logbook_pinned_must_be_boolean(self):
        out = pe.validate({'logbook': [{'id': 1, 'pinned': 'yes'}]})
        self.assertIs(out['logbook'][0]['pinned'], False)


    def test_variables_validate_and_remap(self):
        data = pe.blank()
        data['variables']['doc'] = {
            'defs': [{'id': 1, 'name': 'Genero', 'type': 'list', 'options': ['F', 'M']}],
            'values': {'5': {'1': 'F', '9': 'x'}, '6': {'1': ''}},
        }
        data['variables']['code'] = {'defs': [{'id': 2, 'name': 'Peso', 'type': 'number'}],
                                     'values': {'1': {'2': '3'}}}
        clean = pe.validate(data)
        self.assertEqual(clean['variables']['doc']['values'], {'5': {'1': 'F'}})
        out = pe.remap(clean, {5: 50}, {1: 10}, {})
        self.assertEqual(out['variables']['doc']['values'], {'50': {'1': 'F'}})
        self.assertEqual(out['variables']['code']['values'], {'10': {'2': '3'}})
        with self.assertRaises(ValueError):
            pe.validate({'variables': {'doc': {'defs': [{'id': 1, 'type': 'zzz'}]}}})


if __name__ == '__main__':
    unittest.main()
