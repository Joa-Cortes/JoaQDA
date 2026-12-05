"""Authenticated encryption and signatures for backups and sync packages.

Format of a sealed blob::

    b"JQE1" | salt(16) | nonce(12) | AES-256-GCM(ciphertext + tag)

The key is derived from a passphrase with scrypt. A wrong passphrase or any
modification of the blob makes ``open_blob`` raise ``DecryptError``.
Signatures use Ed25519. Nothing here talks to the network.
"""

import base64
import os

from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey, Ed25519PublicKey,
)
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt

MAGIC = b'JQE1'
SALT_LEN = 16
NONCE_LEN = 12
# ~64 MiB, about 100 ms: slow enough to hinder guessing, fine for a desktop.
SCRYPT_N = 2 ** 16


class DecryptError(Exception):
    """Wrong passphrase, or the data was altered or is not encrypted."""


def derive_key(passphrase, salt, n=SCRYPT_N):
    if not isinstance(passphrase, str) or not passphrase:
        raise ValueError("Empty passphrase")
    return Scrypt(salt=salt, length=32, n=n, r=8, p=1).derive(
        passphrase.encode('utf-8')
    )


def seal(data, passphrase, aad=b''):
    salt = os.urandom(SALT_LEN)
    nonce = os.urandom(NONCE_LEN)
    key = derive_key(passphrase, salt)
    return MAGIC + salt + nonce + AESGCM(key).encrypt(nonce, data, aad)


def open_blob(blob, passphrase, aad=b''):
    if len(blob) < len(MAGIC) + SALT_LEN + NONCE_LEN + 16 \
            or blob[:4] != MAGIC:
        raise DecryptError("Not an encrypted JoaQDA file")
    salt = blob[4:4 + SALT_LEN]
    nonce = blob[4 + SALT_LEN:4 + SALT_LEN + NONCE_LEN]
    body = blob[4 + SALT_LEN + NONCE_LEN:]
    key = derive_key(passphrase, salt)
    try:
        return AESGCM(key).decrypt(nonce, body, aad)
    except InvalidTag:
        raise DecryptError("Wrong passphrase or damaged file") from None


def seal_with_key(data, key, aad=b''):
    """Encrypt with a raw 32-byte key (used for the team key)."""
    nonce = os.urandom(NONCE_LEN)
    return nonce + AESGCM(key).encrypt(nonce, data, aad)


def open_with_key(blob, key, aad=b''):
    if len(blob) < NONCE_LEN + 16:
        raise DecryptError("Damaged data")
    try:
        return AESGCM(key).decrypt(blob[:NONCE_LEN], blob[NONCE_LEN:], aad)
    except InvalidTag:
        raise DecryptError("Wrong team key or damaged data") from None


def new_team_key():
    return os.urandom(32)


def b64(data):
    return base64.urlsafe_b64encode(data).decode('ascii')


def unb64(text):
    return base64.urlsafe_b64decode(text.encode('ascii'))


def new_signing_key():
    return Ed25519PrivateKey.generate()


def private_bytes(key):
    return key.private_bytes(
        serialization.Encoding.Raw, serialization.PrivateFormat.Raw,
        serialization.NoEncryption(),
    )


def public_bytes(key):
    return key.public_key().public_bytes(
        serialization.Encoding.Raw, serialization.PublicFormat.Raw,
    )


def load_private(raw):
    return Ed25519PrivateKey.from_private_bytes(raw)


def sign(key, data):
    return key.sign(data)


def verify(public_raw, signature, data):
    try:
        Ed25519PublicKey.from_public_bytes(public_raw).verify(signature, data)
        return True
    except (InvalidSignature, ValueError):
        return False
