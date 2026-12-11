#!/usr/bin/env python3
"""Fail-closed policy for staging immutable MeTABolic Android release assets."""
import argparse
import hashlib
import json
import pathlib
import re
import subprocess

PACKAGE = 'com.somniel.metabolic.android'
BASE = 'https://github.com/marcusdhaynes/MeTABolic/releases/download/'
APK = 'MeTABolic-Android.apk'
MAX_SIZE = 100 * 1024 * 1024


def number(value):
    return type(value) is int and 0 < value <= 2100000000


def digest(value):
    return isinstance(value, str) and re.fullmatch('[0-9a-f]{64}', value)


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def manifest(code, sha, size):
    require(number(code) and digest(sha) and type(size) is int and 0 < size < MAX_SIZE,
            'Invalid version, digest, or APK size')
    tag = f'android-{code}'
    return dict(packageName=PACKAGE, versionCode=code, tag=tag,
                sha256=sha, size=size, apkUrl=f'{BASE}{tag}/{APK}')


def verify_apk(badging, signatures, expected, code):
    require(digest(expected), 'Missing or invalid owner certificate SHA-256')
    package = re.findall(r"^package: name='([^']+)' versionCode='([0-9]+)'", badging, re.M)
    target = re.findall(r"^targetSdkVersion:'([0-9]+)'$", badging, re.M)
    signers = set(match.lower() for match in re.findall(r'^(?:V[0-9]+(?:\.[0-9]+)* )?Signer(?: #[1-9][0-9]*)?:? certificate SHA-256 digest: ([a-fA-F0-9]{64})
    require(package == [(PACKAGE, str(code))], 'Mismatched package or versionCode')
    require(len(target) == 1 and int(target[0]) >= 35, 'Unexpected target Android API')
    require(not re.search(r'^application-debuggable', badging, re.M), 'Debuggable APK is not releasable')
    require(signers == {expected}, 'Missing, multiple, or mismatched APK signers')


def newer(code, prior, release_tags):
    highest = max((int(t[8:]) for t in release_tags if re.fullmatch(r'android-[0-9]+', t)), default=0)
    if prior is not None:
        require(isinstance(prior, dict) and
                set(('versionCode', 'sha256', 'size', 'tag', 'packageName')) <= prior.keys(),
                'Invalid active channel')
        expected = manifest(prior['versionCode'], prior['sha256'], prior['size'])
        require(all(prior.get(k) == expected[k] for k in expected if k != 'apkUrl') and
                prior.get('apkUrl', expected['apkUrl']) == expected['apkUrl'], 'Invalid active channel')
        highest = max(highest, prior['versionCode'])
    require(number(code) and code > highest, 'Release must be newer than the channel and every release tag')


def verified_asset(path, code, expected, build_tools):
    require(path.is_file() and path.name == APK, 'Missing or wrongly named APK asset')
    size = path.stat().st_size
    require(0 < size < MAX_SIZE, 'APK asset empty or oversized')
    def run(tool, *args):
        return subprocess.check_output([str(build_tools / tool), *args], text=True)
    verify_apk(run('aapt', 'dump', 'badging', str(path)),
               run('apksigner', 'verify', '--verbose', '--print-certs', str(path)), expected, code)
    with path.open('rb') as source:
        sha = hashlib.file_digest(source, 'sha256').hexdigest()
    return manifest(code, sha, size)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apk', type=pathlib.Path, required=True)
    parser.add_argument('--build-tools', type=pathlib.Path, required=True)
    parser.add_argument('--version', type=int, required=True)
    parser.add_argument('--cert', required=True)
    parser.add_argument('--tags', type=pathlib.Path, required=True)
    parser.add_argument('--active', type=pathlib.Path)
    parser.add_argument('--output', type=pathlib.Path, required=True)
    args = parser.parse_args()
    try:
        newer(args.version, json.loads(args.active.read_text()) if args.active else None,
              args.tags.read_text().splitlines())
        result = verified_asset(args.apk, args.version, args.cert, args.build_tools)
        args.output.write_text(json.dumps(result, indent=2) + '\n')
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f'Staging refused: {exc}\n')


if __name__ == '__main__':
    main()
, signatures, re.M))
    require(any(line in signatures for line in ('Verified using v2 scheme (APK Signature Scheme v2): true', 'Verified using v3 scheme (APK Signature Scheme v3): true')), 'APK needs modern signature verification')
    require(package == [(PACKAGE, str(code))], 'Mismatched package or versionCode')
    require(len(target) == 1 and int(target[0]) >= 35, 'Unexpected target Android API')
    require(not re.search(r'^application-debuggable', badging, re.M), 'Debuggable APK is not releasable')
    require(signers == [expected], 'Missing, multiple, or mismatched APK signers')


def newer(code, prior, release_tags):
    highest = max((int(t[8:]) for t in release_tags if re.fullmatch(r'android-[0-9]+', t)), default=0)
    if prior is not None:
        require(isinstance(prior, dict) and
                set(('versionCode', 'sha256', 'size', 'tag', 'packageName')) <= prior.keys(),
                'Invalid active channel')
        expected = manifest(prior['versionCode'], prior['sha256'], prior['size'])
        require(all(prior.get(k) == expected[k] for k in expected if k != 'apkUrl') and
                prior.get('apkUrl', expected['apkUrl']) == expected['apkUrl'], 'Invalid active channel')
        highest = max(highest, prior['versionCode'])
    require(number(code) and code > highest, 'Release must be newer than the channel and every release tag')


def verified_asset(path, code, expected, build_tools):
    require(path.is_file() and path.name == APK, 'Missing or wrongly named APK asset')
    size = path.stat().st_size
    require(0 < size < MAX_SIZE, 'APK asset empty or oversized')
    def run(tool, *args):
        return subprocess.check_output([str(build_tools / tool), *args], text=True)
    verify_apk(run('aapt', 'dump', 'badging', str(path)),
               run('apksigner', 'verify', '--verbose', '--print-certs', str(path)), expected, code)
    with path.open('rb') as source:
        sha = hashlib.file_digest(source, 'sha256').hexdigest()
    return manifest(code, sha, size)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apk', type=pathlib.Path, required=True)
    parser.add_argument('--build-tools', type=pathlib.Path, required=True)
    parser.add_argument('--version', type=int, required=True)
    parser.add_argument('--cert', required=True)
    parser.add_argument('--tags', type=pathlib.Path, required=True)
    parser.add_argument('--active', type=pathlib.Path)
    parser.add_argument('--output', type=pathlib.Path, required=True)
    args = parser.parse_args()
    try:
        newer(args.version, json.loads(args.active.read_text()) if args.active else None,
              args.tags.read_text().splitlines())
        result = verified_asset(args.apk, args.version, args.cert, args.build_tools)
        args.output.write_text(json.dumps(result, indent=2) + '\n')
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f'Staging refused: {exc}\n')


if __name__ == '__main__':
    main()
