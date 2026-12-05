import os
import tempfile
import unittest

from joaqda.team import crypto, package_io as pio

PKG = {'format': 1, 'project': 'P1', 'member': 'Ana', 'entities': [
    {'uid': 'u1', 'kind': 'tag', 'data': {'path': 'Emoción'}}]}


class PackageIOTest(unittest.TestCase):
    def setUp(self):
        self.ana = pio.Keystore.create('P1', 'Ana')
        inv = pio.make_invitation(self.ana, 'clave-invitacion')
        self.beto = pio.accept_invitation(inv, 'clave-invitacion', 'Beto')

    def test_roundtrip_between_members(self):
        blob = pio.pack(PKG, self.ana)
        self.assertNotIn('Emoción'.encode(), blob)
        pkg, who = pio.unpack(blob, self.beto)
        self.assertEqual((pkg, who), (PKG, 'Ana'))

    def test_tampering_is_rejected(self):
        blob = bytearray(pio.pack(PKG, self.ana))
        blob[-3] ^= 1
        with self.assertRaises(pio.PackageError):
            pio.unpack(bytes(blob), self.beto)

    def test_other_team_cannot_read(self):
        outsider = pio.Keystore.create('P1', 'Eva')
        with self.assertRaises(pio.PackageError):
            pio.unpack(pio.pack(PKG, self.ana), outsider)

    def test_changed_key_for_known_member_is_refused(self):
        impostor = pio.Keystore('P1', 'Ana', self.ana.team_key,
                                crypto.private_bytes(
                                    crypto.new_signing_key()))
        with self.assertRaises(pio.PackageError):
            pio.unpack(pio.pack(PKG, impostor), self.beto)

    def test_new_member_key_is_pinned_on_first_use(self):
        pkg = dict(PKG, member='Beto')
        _, who = pio.unpack(pio.pack(pkg, self.beto), self.ana)
        self.assertEqual(who, 'Beto')
        self.assertEqual(self.ana.trusted['Beto'],
                         self.beto.trusted['Beto'])

    def test_wrong_invitation_passphrase_and_duplicate_name(self):
        inv = pio.make_invitation(self.ana, 'x')
        with self.assertRaises(pio.PackageError):
            pio.accept_invitation(inv, 'mala', 'Carla')
        with self.assertRaises(pio.PackageError):
            pio.accept_invitation(inv, 'x', 'Ana')
        with self.assertRaises(pio.PackageError):
            pio.accept_invitation(b'otra cosa', 'x', 'Carla')

    def test_package_of_other_project_refused_on_pack(self):
        with self.assertRaises(pio.PackageError):
            pio.pack(dict(PKG, project='P2'), self.ana)

    def test_keystore_save_load(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'sub', 'k.keys')
            self.ana.save(path, 'mi-clave')
            back = pio.Keystore.load(path, 'mi-clave')
            self.assertEqual(back.team_key, self.ana.team_key)
            self.assertEqual(back.trusted, self.ana.trusted)
            with self.assertRaises(crypto.DecryptError):
                pio.Keystore.load(path, 'otra')


if __name__ == '__main__':
    unittest.main()
