"""Sealed, signed files that carry sync packages between team members.

File layout::

    b"JQPK1" | signer public key (32) | Ed25519 signature (64) | sealed body

``sealed body`` is the gzip-compressed JSON package encrypted with the team
key (AES-256-GCM). The signature covers the sealed body, so a file altered in
transit is rejected before anything is decrypted. The first time a member
name is seen its public key is pinned; a later file from the same name signed
by another key is refused.

The ``Keystore`` holds the team key, the member's signing key and the pinned
keys. It is saved sealed with a passphrase only the member knows.
"""

import gzip
import json
import os

from . import crypto

MAGIC = b'JQPK1'
INVITE_MAGIC = b'JQIV1'


class PackageError(Exception):
    pass


class Keystore:
    def __init__(self, project, member, team_key, signing_raw, trusted=None):
        self.project = project          # shared project uid
        self.member = member
        self.team_key = team_key
        self.signing_raw = signing_raw
        self.trusted = dict(trusted or {})  # member -> public key (base64)
        self.trusted[member] = crypto.b64(crypto.public_bytes(self.signing))

    @property
    def signing(self):
        return crypto.load_private(self.signing_raw)

    @classmethod
    def create(cls, project, member):
        return cls(project, member, crypto.new_team_key(),
                   crypto.private_bytes(crypto.new_signing_key()))

    def to_json(self):
        return json.dumps({
            'project': self.project, 'member': self.member,
            'team_key': crypto.b64(self.team_key),
            'signing': crypto.b64(self.signing_raw),
            'trusted': self.trusted,
        }, sort_keys=True).encode('utf-8')

    @classmethod
    def from_json(cls, raw):
        d = json.loads(raw.decode('utf-8'))
        return cls(d['project'], d['member'], crypto.unb64(d['team_key']),
                   crypto.unb64(d['signing']), d['trusted'])

    def save(self, path, passphrase):
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        tmp = path + '.part'
        with open(tmp, 'wb') as fp:
            fp.write(crypto.seal(self.to_json(), passphrase))
            fp.flush()
            os.fsync(fp.fileno())
        os.replace(tmp, path)

    @classmethod
    def load(cls, path, passphrase):
        with open(path, 'rb') as fp:
            return cls.from_json(crypto.open_blob(fp.read(), passphrase))


def make_invitation(ks, invite_passphrase):
    """A file for a new member. Send it by one channel and tell the
    passphrase by another."""
    body = json.dumps({
        'project': ks.project, 'team_key': crypto.b64(ks.team_key),
        'trusted': ks.trusted,
    }, sort_keys=True).encode('utf-8')
    return INVITE_MAGIC + crypto.seal(body, invite_passphrase)


def accept_invitation(blob, invite_passphrase, member):
    if blob[:5] != INVITE_MAGIC:
        raise PackageError("This is not a team invitation")
    try:
        d = json.loads(crypto.open_blob(blob[5:], invite_passphrase))
    except crypto.DecryptError as e:
        raise PackageError(str(e)) from None
    if member in d['trusted']:
        raise PackageError("That name is already used in the team")
    return Keystore(d['project'], member, crypto.unb64(d['team_key']),
                    crypto.private_bytes(crypto.new_signing_key()),
                    d['trusted'])


def pack(package, ks):
    if package.get('project') != ks.project:
        raise PackageError("The package belongs to another project")
    raw = gzip.compress(json.dumps(package, ensure_ascii=False,
                                   separators=(',', ':')).encode('utf-8'), 6)
    body = crypto.seal_with_key(raw, ks.team_key, aad=ks.project.encode())
    pub = crypto.public_bytes(ks.signing)
    return MAGIC + pub + crypto.sign(ks.signing, body) + body


def unpack(blob, ks):
    """Return ``(package, signer_name)``; may pin a new member's key."""
    if blob[:5] != MAGIC or len(blob) < 5 + 32 + 64 + 28:
        raise PackageError("This is not a JoaQDA team package")
    pub = blob[5:37]
    sig = blob[37:101]
    body = blob[101:]
    if not crypto.verify(pub, sig, body):
        raise PackageError("The signature does not match: the file was "
                           "altered or is not from this team")
    try:
        raw = crypto.open_with_key(body, ks.team_key,
                                   aad=ks.project.encode())
    except crypto.DecryptError:
        raise PackageError("This package was made for another team") \
            from None
    package = json.loads(gzip.decompress(raw).decode('utf-8'))
    member = package.get('member', '')
    pinned = ks.trusted.get(member)
    if pinned is None:
        ks.trusted[member] = crypto.b64(pub)
    elif pinned != crypto.b64(pub):
        raise PackageError("The key of %r changed: refusing the package"
                           % member)
    return package, member
